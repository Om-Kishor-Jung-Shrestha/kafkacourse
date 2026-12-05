import { Controller, ForbiddenException, Get, NotFoundException, Param, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import * as fs from 'fs';
import * as path from 'path';
import { PrismaService } from '../prisma/prisma.service';
import { FileAccessService } from './file-access.service';
import { S3StorageService } from './s3-storage.service';
import { contentDisposition, isImageMime, isVideoMime, mustDownload } from './file-rules';
import { env } from '../../config/env';

/**
 * The single, authorised way to read a stored file (replaces serving the upload directory directly).
 *
 *   GET /api/files/:assetId[?t=<signed token>][&download=1]
 *
 *  - The path/object key always comes from the FileAsset row, never from the URL ⇒ no path traversal.
 *  - Public assets (avatars, thumbnails, promo videos) need no token; everything else needs a valid, unexpired token
 *    minted by the API for an entitled user. Wrong/expired/missing token ⇒ 403.
 *  - local: streamed from disk with HTTP Range support (video seeking). s3: 302 to a short-lived presigned URL.
 *    cloudinary: 302 to the CDN URL (f_auto,q_auto optimisation for inline viewing; fl_attachment for downloads).
 *  - HTML/SVG/JS/XML are always attachments, nosniff is always set, and the downloaded name comes from the database.
 */
@Controller('api/files')
export class FilesController {
  constructor(private prisma: PrismaService, private access: FileAccessService, private s3: S3StorageService) {}

  @Get(':id')
  async serve(@Param('id') id: string, @Query('t') token: string | undefined, @Query('download') download: string | undefined, @Res() res: Response) {
    const asset = await this.prisma.fileAsset.findUnique({ where: { id } });
    if (!asset || asset.status !== 'ACTIVE') throw new NotFoundException('File not found');
    if (!asset.isPublic && !this.access.verify(id, token)) throw new ForbiddenException('This link is invalid or has expired');

    const asAttachment = download !== undefined || mustDownload(asset.originalName);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', asset.isPublic ? 'public, max-age=3600' : 'private, no-store');
    res.setHeader('Content-Disposition', contentDisposition(asAttachment ? 'attachment' : 'inline', asset.originalName));

    if (asset.provider === 'S3_FILE') {
      const url = await this.s3.presignedGetUrl(asset.fileKey, { filename: asset.originalName, mimeType: asset.mimeType, download: asAttachment, expiresInSeconds: 600 });
      res.setHeader('Cache-Control', 'no-store');
      return res.redirect(302, url);
    }
    if (asset.provider === 'CLOUDINARY_FILE') {
      let url = asset.url;
      if (asAttachment) url = url.replace('/upload/', '/upload/fl_attachment/');
      else if (isImageMime(asset.mimeType) || isVideoMime(asset.mimeType)) url = url.replace('/upload/', '/upload/f_auto,q_auto/');
      return res.redirect(302, url);
    }

    // LOCAL_FILE
    const root = path.resolve(env.localUploadPath);
    const abs = path.resolve(root, asset.fileKey);
    if (!abs.startsWith(root + path.sep) || !fs.existsSync(abs)) throw new NotFoundException('File not found');
    res.setHeader('Content-Type', asset.mimeType);
    return new Promise<void>((resolve) => {
      res.sendFile(abs, { dotfiles: 'deny', acceptRanges: true, lastModified: true }, (err) => {
        if (err && !res.headersSent) res.status(404).json({ message: 'File not found' });
        resolve();
      });
    });
  }
}
