import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { StorageAdminController } from './storage-admin.controller';

@Module({
  controllers: [AdminController, StorageAdminController],
})
export class AdminModule {}
