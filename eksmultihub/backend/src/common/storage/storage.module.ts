import { Global, Module } from '@nestjs/common';
import { StorageService } from './storage.service';
import { LocalStorageService } from './local-storage.service';
import { CloudinaryStorageService } from './cloudinary-storage.service';
import { S3StorageService } from './s3-storage.service';
import { FileUrlService } from './file-url.service';
import { FileAccessService } from './file-access.service';
import { FileCleanupConsumer } from './file-cleanup.consumer';
import { StorageConfigConsumer } from './storage-config.consumer';
import { FilesController } from './files.controller';

@Global()
@Module({
  controllers: [FilesController],
  providers: [StorageService, LocalStorageService, CloudinaryStorageService, S3StorageService, FileUrlService, FileAccessService, FileCleanupConsumer, StorageConfigConsumer],
  exports: [StorageService, FileUrlService, FileAccessService],
})
export class StorageModule {}
