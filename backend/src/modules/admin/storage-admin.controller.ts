import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { IsIn } from 'class-validator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';

class SetProviderDto {
  @IsIn(['local', 's3', 'cloudinary']) provider: 'local' | 's3' | 'cloudinary';
}

/**
 * Storage settings for Admins and Super Admins (SUPERADMIN passes every RolesGuard check).
 * Shows which providers are configured (names of missing env vars only — never secrets), what each accepts,
 * and usage per provider/category. Switching affects NEW uploads only; existing files keep working from the provider they live on.
 */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('api/admin/storage')
export class StorageAdminController {
  constructor(private storage: StorageService, private prisma: PrismaService) {}

  @Get()
  async status() {
    const [status, usage] = await Promise.all([
      this.storage.providerStatus(),
      this.prisma.fileAsset.groupBy({ by: ['provider', 'category'], where: { status: 'ACTIVE' }, _count: { _all: true }, _sum: { sizeBytes: true } }),
    ]);
    return {
      ...status,
      usage: usage.map((u) => ({ provider: u.provider, category: u.category, files: u._count._all, bytes: Number(u._sum.sizeBytes ?? 0) })),
    };
  }

  @Patch()
  setProvider(@CurrentUser() user: any, @Body() dto: SetProviderDto) {
    return this.storage.setProvider(dto.provider, user.id);
  }
}
