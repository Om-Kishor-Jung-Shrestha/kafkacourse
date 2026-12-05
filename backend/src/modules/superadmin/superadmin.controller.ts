import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { UpdateStorageConfigDto, UpdateCommissionDto } from './dto/superadmin.request.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

// RULE-12: storage strategy is a Redis-cached DB singleton, default = local.
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SUPERADMIN')
@Controller('api/superadmin')
export class SuperAdminController {
  constructor(private prisma: PrismaService, private storage: StorageService) {}

  @Get('storage')
  async getStorage() {
    return this.prisma.storageConfig.upsert({
      where: { id: 'singleton' },
      update: {},
      create: { id: 'singleton', strategy: 'local', commissionPercent: 30 },
    });
  }

  // Kept for compatibility; delegates to the validated, event-emitting StorageService (see /api/admin/storage).
  @Patch('storage')
  async updateStorage(@CurrentUser() user: any, @Body() dto: UpdateStorageConfigDto) {
    await this.storage.setProvider(dto.strategy as any, user.id);
    return this.getStorage();
  }

  @Patch('commission')
  async updateCommission(@Body() dto: UpdateCommissionDto) {
    return this.prisma.storageConfig.update({
      where: { id: 'singleton' },
      data: { commissionPercent: dto.commissionPercent },
    });
  }
}
