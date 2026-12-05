import { BadRequestException, Injectable } from '@nestjs/common';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../../config/env';
import { isImageMime, isVideoMime } from './file-rules';
import { StorageAdapter, UploadResult, UploadSource } from './storage-adapter.interface';

// §14.3 — used when the active strategy is cloudinary and CLOUDINARY_* env vars are set.
// Cloudinary is a MEDIA service: it stores images and video only. Documents (PDF, PowerPoint,
// Word…) need the Local or S3 strategy — uploads are rejected here with a clear message.
@Injectable()
export class CloudinaryStorageService implements StorageAdapter {
  readonly acceptsAnyFile = false;

  constructor() {
    cloudinary.config({
      cloud_name: env.cloudinaryCloudName,
      api_key: env.cloudinaryApiKey,
      api_secret: env.cloudinaryApiSecret,
    });
  }

  uploadFile(buffer: Buffer, _originalName: string, folder: string): Promise<UploadResult> {
    return new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { resource_type: 'image', folder: `multihub/${folder}` },
        (error, result) => {
          if (error || !result) return reject(error ?? new Error('Cloudinary upload failed'));
          resolve({ url: result.secure_url, publicId: result.public_id, storage: 'CLOUDINARY_FILE' });
        },
      );
      stream.end(buffer);
    });
  }

  async uploadFromPath(src: UploadSource, folder: string): Promise<UploadResult> {
    const video = isVideoMime(src.mimeType);
    if (!video && !isImageMime(src.mimeType)) {
      throw new BadRequestException('Cloudinary storage only accepts images and video. Ask an administrator to switch storage to Local or S3 to upload documents.');
    }
    // upload_large streams from disk in chunks — required for big videos.
    const result: any = await new Promise((resolve, reject) => {
      cloudinary.uploader.upload_large(
        src.path,
        { resource_type: video ? 'video' : 'image', folder: `multihub/${folder}`, chunk_size: 20 * 1024 * 1024 },
        (error, res) => (error || !res ? reject(error ?? new Error('Cloudinary upload failed')) : resolve(res)),
      );
    });
    return { url: result.secure_url, publicId: result.public_id, storage: 'CLOUDINARY_FILE' };
  }

  async deleteFile(publicId: string, mimeType?: string): Promise<void> {
    await cloudinary.uploader.destroy(publicId, { resource_type: mimeType && isVideoMime(mimeType) ? 'video' : 'image' });
  }
}
