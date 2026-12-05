import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { EventBusService } from './event-bus.service';
import { evaluateEventHealth, httpStatusFor, type SidecarState } from './event-health';

/**
 * Liveness of the event-driven plumbing (Dapr sidecar · Dapr SDK subscription server · transactional outbox).
 * Public and read-only: it exposes counts and topic names only. `docker compose` / Kubernetes / uptime checks can use it;
 * 503 means events are NOT flowing.
 */
@Controller('api/health')
export class EventHealthController {
  constructor(private readonly bus: EventBusService, private readonly prisma: PrismaService) {}

  @Get('events')
  async events(@Res({ passthrough: true }) res: Response) {
    const bus = this.bus.status();
    const sidecar: SidecarState = !bus.daprEnabled ? 'disabled' : (await this.bus.sidecarHealthy()) ? 'up' : 'down';

    const open = { published: false, deadLetteredAt: null };
    const [pending, deadLettered, oldest] = await Promise.all([
      this.prisma.outboxEvent.count({ where: open }),
      this.prisma.outboxEvent.count({ where: { deadLetteredAt: { not: null } } }),
      this.prisma.outboxEvent.findFirst({ where: open, orderBy: { timestamp: 'asc' }, select: { timestamp: true } }),
    ]);
    const oldestPendingSeconds = oldest ? (Date.now() - oldest.timestamp.getTime()) / 1000 : null;

    const { status, reasons } = evaluateEventHealth({ daprEnabled: bus.daprEnabled, serverListening: bus.serverListening, sidecar, pending, deadLettered, oldestPendingSeconds });
    res.status(httpStatusFor(status));
    return {
      status,
      reasons,
      dapr: { enabled: bus.daprEnabled, sidecar, sidecarAddress: bus.sidecar, sdkServerListening: bus.serverListening, sdkServerPort: bus.appPort },
      subscriptions: { topics: bus.topics.length, registrations: bus.subscriptions.length, list: bus.subscriptions },
      outbox: { pending, oldestPendingSeconds: oldestPendingSeconds === null ? null : Math.round(oldestPendingSeconds), deadLettered },
    };
  }
}
