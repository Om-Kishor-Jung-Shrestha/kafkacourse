import { Injectable } from '@nestjs/common';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as crypto from 'crypto';
import { env } from '../../config/env';
import { StorageAdapter, UploadResult, UploadSource } from './storage-adapter.interface';

// RULE-12 default strategy. Files land at <LOCAL_UPLOAD_PATH>/{folder}/{YYYY}/{MM}/{uuid}.{ext}
// (LOCAL_UPLOAD_PATH is /opt/application/uploads on the Linux server / in Docker) and are served
// back out at /uploads/* by the backend (see main.ts) through Kong's /uploads route.
@Injectable()
export class LocalStorageService implements StorageAdapter {
  readonly acceptsAnyFile = true;

  private async target(originalName: string, folder: string) {
    const now = new Date();
    const ext = path.extname(originalName).toLowerCase().replace(/[^.a-z0-9]/g, '');
    const filename = `${crypto.randomUUID()}${ext}`;
    const relativeDir = path.join(folder, String(now.getFullYear()), String(now.getMonth() + 1).padStart(2, '0'));
    const absoluteDir = path.join(env.localUploadPath, relativeDir);
    await fs.mkdir(absoluteDir, { recursive: true, mode: 0o750 });
    const publicId = path.join(relativeDir, filename).replace(/\\/g, '/');
    return { absolute: path.join(absoluteDir, filename), publicId };
  }

  async uploadFile(buffer: Buffer, originalName: string, folder: string): Promise<UploadResult> {
    const t = await this.target(originalName, folder);
    await fs.writeFile(t.absolute, buffer, { mode: 0o640 });
    return { url: `/uploads/${t.publicId}`, publicId: t.publicId, storage: 'LOCAL_FILE' };
  }

  async uploadFromPath(src: UploadSource, folder: string): Promise<UploadResult> {
    const t = await this.target(src.originalName, folder);
    // copyFile (not rename): the temp dir and the upload volume are usually different filesystems.
    await fs.copyFile(src.path, t.absolute);
    await fs.chmod(t.absolute, 0o640); // owner rw, group r, no access for others
    return { url: `/uploads/${t.publicId}`, publicId: t.publicId, storage: 'LOCAL_FILE' };
  }

  async deleteFile(publicId: string): Promise<void> {
    // Guard against ../ in a stored key ever escaping the upload root.
    const abs = path.resolve(env.localUploadPath, publicId);
    if (!abs.startsWith(path.resolve(env.localUploadPath) + path.sep)) return;
    try {
      await fs.unlink(abs);
    } catch {
      // already gone — fine, deletes are best-effort
    }
  }
}
