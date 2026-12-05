import { Injectable, OnModuleInit } from '@nestjs/common';
import * as crypto from 'crypto';
import { EventBusService } from '../events/event-bus.service';
import { PrismaService } from '../prisma/prisma.service';
import { PinoLoggerService } from '../logger/pino-logger.service';
import { StorageService } from './storage.service';
import { CONSUMERS } from '../../shared/events';

/**
 * Reacts to `storage.provider.changed`: drops the cached provider on EVERY backend instance (each instance consumes
 * the event) and leaves an audit trail by notifying all administrators.
 */
@Injectable()
export class StorageConfigConsumer implements OnModuleInit {
  constructor(private bus: EventBusService, private prisma: PrismaService, private storage: StorageService, private logger: PinoLoggerService) {}

  onModuleInit() {
    this.bus.subscribe(
      'storage.provider.changed',
      async (e) => {
        await this.storage.invalidateCache();
        const admins = await this.prisma.user.findMany({ where: { role: { in: ['ADMIN', 'SUPERADMIN'] }, status: 'ACTIVE' }, select: { id: true } });
        const message = `Storage provider changed from ${e.payload.previous} to ${e.payload.current}. New uploads now go to ${e.payload.current}; existing files stay where they are.`;
        for (const a of admins) {
          const id = 'n' + crypto.createHash('sha1').update(`${e.id}|${a.id}`).digest('hex').slice(0, 24);
          await this.prisma.$transaction([
            this.prisma.notification.upsert({ where: { id }, update: {}, create: { id, userId: a.id, type: 'SYSTEM' as any, title: 'Storage provider changed', message, metadata: e.payload as any } }),
            this.prisma.rmNotificationInbox.upsert({ where: { id }, update: {}, create: { id, userId: a.id, type: 'SYSTEM' as any, title: 'Storage provider changed', message, createdAt: new Date() } }),
          ]);
        }
        this.logger.log(`storage provider ${e.payload.previous} → ${e.payload.current} by ${e.payload.changedBy}`, 'StorageConfig');
      },
      { consumer: CONSUMERS.storageConfig },
    );
  }
}
