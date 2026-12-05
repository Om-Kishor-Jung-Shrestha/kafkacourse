import { Injectable } from '@nestjs/common';
import { FileAccessService } from './file-access.service';

/**
 * The ONLY place that turns a FileAsset into a browser URL. Every provider is addressed the same way —
 * /api/files/:assetId — so the frontend never sees storage credentials, bucket URLs or filesystem paths:
 *   public asset (avatar, thumbnail, promo video)  → stable URL, no token
 *   private asset (lesson video, resource, certificate) → signed, expiring token (minted only for entitled users)
 */
@Injectable()
export class FileUrlService {
  constructor(private readonly access: FileAccessService) {}

  urlFor(asset: { id: string; isPublic: boolean }, opts: { ttlSeconds?: number; download?: boolean } = {}): string {
    const q = new URLSearchParams();
    if (!asset.isPublic) q.set('t', this.access.sign(asset.id, opts.ttlSeconds ?? 3600));
    if (opts.download) q.set('download', '1');
    const qs = q.toString();
    return `/api/files/${asset.id}${qs ? `?${qs}` : ''}`;
  }

  /** Metadata + URLs for API responses. */
  describe(asset: { id: string; isPublic: boolean; originalName: string; mimeType: string; sizeBytes: bigint | number; category: string }, ttlSeconds?: number) {
    return {
      assetId: asset.id,
      name: asset.originalName,
      mimeType: asset.mimeType,
      sizeBytes: Number(asset.sizeBytes),
      category: asset.category,
      previewUrl: this.urlFor(asset, { ttlSeconds }),
      downloadUrl: this.urlFor(asset, { ttlSeconds, download: true }),
    };
  }
}
