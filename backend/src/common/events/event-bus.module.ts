import { Global, Module } from '@nestjs/common';
import { EventBusService } from './event-bus.service';
import { EventHealthController } from './event-health.controller';
import { InboxService } from '../inbox/inbox.service';

@Global()
@Module({
  controllers: [EventHealthController],
  providers: [EventBusService, InboxService],
  exports: [EventBusService, InboxService],
})
export class EventBusModule {}
