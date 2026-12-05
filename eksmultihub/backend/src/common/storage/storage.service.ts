import { BadRequestException, Injectable } from '@nestjs/common';
import * as fs from 'fs/promises';
import * as path from 'path';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { LocalStorageService } from './local-storage.service';
import { CloudinaryStorageService } from './cloudinary-storage.service';
import { S3StorageService } from './s3-storage.service';
import { FOLDERS, FileCategory, FilePurpose, isMediaMime, resolveMime, validateFile } from './file-rules';
import { StorageAdapter, StorageKind } from './storage-adapter.interface';
import { env } from '../../config/env';

const CACHE_KEY = 'config:storage:strategy';
const CACHE_TTL_SECONDS = 3600;

export type ProviderId = 'local' | 's3' | 'cloudinary';

export interface SaveInput {
  file: { path?: string; buffer?: Buffer; originalName: string; mimeType: string; size: number };
  category: FileCategory;
  purpose: FilePurpose;
  ownerId?: string;
  entityType?: string;
  entityId?: string;
  /** Public assets (avatars, thumbnails, promo videos) are served without a token. */
  isPublic?: boolean;
}

const PROVIDER_OF: Record<StorageKind, ProviderId> = { LOCAL_FILE: 'local', S3_FILE: 's3', CLOUDINARY_FILE: 'cloudinary' };

/**
 * Storage provider abstraction (Strategy pattern, RULE-12) + the file registry.
 *
 *  - The ACTIVE provider is `STORAGE_PROVIDER` (env default) overridden at runtime by admins (DB singleton, Redis-cached).
 *  - Every file is recorded in FileAsset together with the provider it actually lives on, so switching provider
 *    only affects NEW uploads; old files stay readable/deletable through their own provider.
 *  - save() keeps provider and database consistent: if the metadata row can't be written the uploaded object is removed;
 *    deletion is an EVENT (file.deletion.requested) handled with retries by FileCleanupConsumer.
 *  - Cloudinary accepts images and video ONLY — checked before any bytes are sent.
 */
@Injectable()
export class StorageService {
  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private local: LocalStorageService,
    private cloudinary: CloudinaryStorageService,
    private s3: S3StorageService,
  ) {}

  // ───────── provider selection ─────────

  async getActiveStrategyName(): Promise<ProviderId> {
    const cached = await this.redis.get(CACHE_KEY);
    if (cached) return cached as ProviderId;
    const config = await this.prisma.storageConfig.findUnique({ where: { id: 'singleton' } });
    const strategy = (config?.strategy ?? env.storageStrategy) as ProviderId;
    await this.redis.setex(CACHE_KEY, CACHE_TTL_SECONDS, strategy);
    return strategy;
  }

  async getActiveAdapter(): Promise<StorageAdapter> {
    return this.adapterFor(await this.getActiveStrategyName());
  }

  adapterFor(provider: ProviderId | StorageKind | string | null | undefined): StorageAdapter {
    switch (provider) {
      case 'cloudinary':
      case 'CLOUDINARY_FILE':
        return this.cloudinary;
      case 's3':
      case 'S3_FILE':
        return this.s3;
      default:
        return this.local;
    }
  }

  /** Configuration state of every provider — names of missing env vars only, never values. */
  async providerStatus() {
    const active = await this.getActiveStrategyName();
    const missing = (pairs: [string, string][]) => pairs.filter(([, v]) => !v).map(([k]) => k);
    const localWritable = await fs.mkdir(env.localUploadPath, { recursive: true, mode: 0o750 }).then(() => fs.access(env.localUploadPath, 2)).then(() => true, () => false);
    const s3Missing = missing([['AWS_ACCESS_KEY_ID', env.awsAccessKeyId], ['AWS_SECRET_ACCESS_KEY', env.awsSecretAccessKey], ['AWS_S3_REGION', env.awsS3Region], ['AWS_S3_BUCKET', env.awsS3Bucket]]);
    const cldMissing = missing([['CLOUDINARY_CLOUD_NAME', env.cloudinaryCloudName], ['CLOUDINARY_API_KEY', env.cloudinaryApiKey], ['CLOUDINARY_API_SECRET', env.cloudinaryApiSecret]]);
    const providers = [
      { id: 'local' as const, label: 'Local server storage', accepts: 'All file types', allowedCategories: ['IMAGE', 'VIDEO', 'DOCUMENT', 'RESOURCE'], configured: localWritable, missing: localWritable ? [] : [`write access to ${env.localUploadPath}`], detail: env.localUploadPath },
      { id: 's3' as const, label: 'AWS S3', accepts: 'All file types', allowedCategories: ['IMAGE', 'VIDEO', 'DOCUMENT', 'RESOURCE'], configured: s3Missing.length === 0, missing: s3Missing, detail: env.awsS3Bucket ? `${env.awsS3Bucket} (${env.awsS3Region})` : '' },
      { id: 'cloudinary' as const, label: 'Cloudinary', accepts: 'Images and videos only', allowedCategories: ['IMAGE', 'VIDEO'], configured: cldMissing.length === 0, missing: cldMissing, detail: env.cloudinaryCloudName },
    ].map((p) => ({ ...p, active: p.id === active }));
    return { active, providers, envDefault: env.storageStrategy };
  }

  /** Switch the provider for NEW uploads. Refuses a provider that isn't configured. The change is announced as an event. */
  async setProvider(provider: ProviderId, changedBy: string) {
    const status = await this.providerStatus();
    const target = status.providers.find((p) => p.id === provider);
    if (!target) throw new BadRequestException('Unknown storage provider');
    if (!target.configured) throw new BadRequestException(`${target.label} is not configured on this server. Missing: ${target.missing.join(', ')}`);
    const previous = status.active;
    if (previous === provider) return this.providerStatus();
    await this.prisma.$transaction([
      this.prisma.storageConfig.upsert({ where: { id: 'singleton' }, update: { strategy: provider }, create: { id: 'singleton', strategy: provider, commissionPercent: 30 } }),
      this.prisma.outboxEvent.create({
        data: { aggregateType: 'StorageConfig', aggregateId: 'singleton', eventType: 'StorageProviderChangedEvent', payload: { previous, current: provider, changedBy }, topic: 'storage.provider.changed', component: 'durable' },
      }),
    ]);
    return { ...status, active: provider, providers: status.providers.map((p) => ({ ...p, active: p.id === provider })) };
  }

  async invalidateCache(): Promise<void> {
    await this.redis.del(CACHE_KEY);
  }

  // ───────── uploads ─────────

  /** Validate → upload to the active provider → record FileAsset + file.uploaded atomically (compensating delete on failure). */
  async save(input: SaveInput) {
    const { file, category } = input;
    const mimeType = resolveMime(file.originalName, file.mimeType);
    const problem = validateFile(category, file.originalName, mimeType, file.size);
    if (problem) throw new BadRequestException(problem);

    const adapter = await this.getActiveAdapter();
    if (!adapter.acceptsAnyFile && !isMediaMime(mimeType)) {
      throw new BadRequestException('Cloudinary storage only accepts images and videos. Documents (PDF, PowerPoint, Word…) need Local or S3 storage — ask an administrator to switch the storage provider.');
    }

    const folder = FOLDERS[category];
    const uploaded = file.path
      ? await adapter.uploadFromPath({ path: file.path, originalName: file.originalName, mimeType, size: file.size }, folder)
      : await adapter.uploadFile(file.buffer!, file.originalName, folder);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const asset = await tx.fileAsset.create({
          data: {
            ownerId: input.ownerId,
            originalName: file.originalName.slice(0, 255),
            storedName: path.basename(uploaded.publicId).slice(0, 255),
            fileKey: uploaded.publicId,
            mimeType,
            sizeBytes: BigInt(file.size),
            provider: uploaded.storage,
            category,
            purpose: input.purpose,
            url: uploaded.url,
            isPublic: input.isPublic ?? false,
            entityType: input.entityType,
            entityId: input.entityId,
          },
        });
        await tx.outboxEvent.create({
          data: {
            aggregateType: 'FileAsset',
            aggregateId: asset.id,
            eventType: 'FileUploadedEvent',
            payload: { assetId: asset.id, category, purpose: input.purpose, provider: PROVIDER_OF[uploaded.storage], sizeBytes: file.size, ownerId: input.ownerId },
            topic: 'file.uploaded',
            component: 'durable',
          },
        });
        return asset;
      });
    } catch (err) {
      // The object is in storage but has no metadata row: remove it so storage and database stay consistent.
      await adapter.deleteFile(uploaded.publicId, mimeType).catch(() => undefined);
      throw err;
    }
  }

  /**
   * Schedule deletion of a stored file. Marks the asset DELETE_PENDING and records `file.deletion.requested`
   * in the CALLER's transaction when `client` is a tx, so the reference and its cleanup can never diverge.
   * The actual provider call happens in FileCleanupConsumer with retries / dead-lettering.
   */
  async requestDeletion(assetId: string | null | undefined, client: any = this.prisma): Promise<void> {
    if (!assetId) return;
    const a = await client.fileAsset.findUnique({ where: { id: assetId } });
    if (!a || a.status !== 'ACTIVE') return;
    await client.fileAsset.update({ where: { id: assetId }, data: { status: 'DELETE_PENDING' } });
    await client.outboxEvent.create({
      data: {
        aggregateType: 'FileAsset',
        aggregateId: assetId,
        eventType: 'FileDeletionRequestedEvent',
        payload: { assetId, provider: PROVIDER_OF[a.provider as StorageKind] ?? 'local', fileKey: a.fileKey, mimeType: a.mimeType },
        topic: 'file.deletion.requested',
        component: 'durable',
      },
    });
  }
}
