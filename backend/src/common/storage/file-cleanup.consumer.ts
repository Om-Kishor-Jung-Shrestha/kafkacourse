import { Injectable, OnModuleInit } from '@nestjs/common';
import { EventBusService } from '../events/event-bus.service';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from './storage.service';
import { CONSUMERS } from '../../shared/events';

/**
 * Event-driven file deletion: `file.deletion.requested` → delete from the provider the file lives on → mark the
 * FileAsset DELETED and publish `file.deleted`. If the provider call fails the handler throws, the event is NOT
 * acknowledged and is retried (Inbox + Dapr resiliency, then dlq.file.deletion.requested) — a provider outage
 * can never leave an orphan silently, and never blocks the HTTP request that asked for the deletion.
 */
@Injectable()
export class FileCleanupConsumer implements OnModuleInit {
  constructor(private bus: EventBusService, private prisma: PrismaService, private storage: StorageService) {}

  onModuleInit() {
    this.bus.subscribe('file.deletion.requested', (e) => this.handle(e.payload.assetId as string), { consumer: CONSUMERS.fileCleanup });
  }

  async handle(assetId: string) {
    const asset = await this.prisma.fileAsset.findUnique({ where: { id: assetId } });
    if (!asset || asset.status === 'DELETED') return; // already done (duplicate / replay)
    await this.storage.adapterFor(asset.provider).deleteFile(asset.fileKey, asset.mimeType); // throws on provider failure → retry
    await this.prisma.$transaction([
      this.prisma.fileAsset.update({ where: { id: assetId }, data: { status: 'DELETED', deletedAt: new Date() } }),
      this.prisma.outboxEvent.create({
        data: { aggregateType: 'FileAsset', aggregateId: assetId, eventType: 'FileDeletedEvent', payload: { assetId, provider: asset.provider }, topic: 'file.deleted', component: 'durable' },
      }),
    ]);
  }
}
