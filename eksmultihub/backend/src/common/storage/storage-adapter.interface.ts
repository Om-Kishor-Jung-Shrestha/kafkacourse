export type StorageKind = 'LOCAL_FILE' | 'CLOUDINARY_FILE' | 'S3_FILE';

export interface UploadResult {
  url: string;
  publicId: string;
  storage: StorageKind;
}

/** A file already on disk (multer diskStorage) — lets large videos stream instead of being held in memory. */
export interface UploadSource {
  path: string;
  originalName: string;
  mimeType: string;
  size: number;
}

export interface StorageAdapter {
  /** Local, S3: any file. Cloudinary: images and video only. */
  readonly acceptsAnyFile: boolean;
  uploadFile(buffer: Buffer, originalName: string, folder: string): Promise<UploadResult>;
  uploadFromPath(src: UploadSource, folder: string): Promise<UploadResult>;
  deleteFile(publicId: string, mimeType?: string): Promise<void>;
}
