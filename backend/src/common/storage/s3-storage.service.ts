import { Injectable } from '@nestjs/common';
import { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { env } from '../../config/env';
import { contentDisposition, mustDownload } from './file-rules';
import { StorageAdapter, UploadResult, UploadSource } from './storage-adapter.interface';

// §14.4 — used when the active strategy is s3. Accepts ANY file type (videos, PDF, PowerPoint, docs…).
// Course videos/resources are read back through short-lived PRESIGNED GET URLs (see FileUrlService),
// so the bucket can stay private. Thumbnails/avatars use the plain object URL and need public read
// on their prefixes (course-thumbnails/, avatars/).
@Injectable()
export class S3StorageService implements StorageAdapter {
  readonly acceptsAnyFile = true;

  private readonly client = new S3Client({
    region: env.awsS3Region,
    credentials: { accessKeyId: env.awsAccessKeyId, secretAccessKey: env.awsSecretAccessKey },
  });

  private keyFor(originalName: string, folder: string) {
    const now = new Date();
    const ext = path.extname(originalName).toLowerCase().replace(/[^.a-z0-9]/g, '');
    return `${folder}/${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${crypto.randomUUID()}${ext}`;
  }

  private publicUrl(key: string) {
    return `https://${env.awsS3Bucket}.s3.${env.awsS3Region}.amazonaws.com/${key}`;
  }

  async uploadFile(buffer: Buffer, originalName: string, folder: string): Promise<UploadResult> {
    const key = this.keyFor(originalName, folder);
    await this.client.send(new PutObjectCommand({ Bucket: env.awsS3Bucket, Key: key, Body: buffer }));
    return { url: this.publicUrl(key), publicId: key, storage: 'S3_FILE' };
  }

  async uploadFromPath(src: UploadSource, folder: string): Promise<UploadResult> {
    const key = this.keyFor(src.originalName, folder);
    await this.client.send(
      new PutObjectCommand({
        Bucket: env.awsS3Bucket,
        Key: key,
        Body: fs.createReadStream(src.path), // streamed from disk, never fully in memory
        ContentLength: src.size,
        ContentType: src.mimeType,
        ContentDisposition: contentDisposition(mustDownload(src.originalName) ? 'attachment' : 'inline', src.originalName),
      }),
    );
    return { url: this.publicUrl(key), publicId: key, storage: 'S3_FILE' };
  }

  async deleteFile(publicId: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: env.awsS3Bucket, Key: publicId }));
  }

  /** Time-limited read URL; `download` forces a "Save as" with the original file name. */
  presignedGetUrl(key: string, opts: { filename?: string; mimeType?: string; download?: boolean; expiresInSeconds?: number }) {
    const name = opts.filename ?? path.basename(key);
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: env.awsS3Bucket,
        Key: key,
        ResponseContentType: opts.mimeType,
        ResponseContentDisposition: contentDisposition(opts.download || mustDownload(name) ? 'attachment' : 'inline', name),
      }),
      { expiresIn: opts.expiresInSeconds ?? 3600 },
    );
  }
}
