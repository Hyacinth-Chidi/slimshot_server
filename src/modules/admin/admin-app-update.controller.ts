import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';

import { CurrentUser } from '../../core/auth/current-user.decorator';
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { PermissionsGuard } from '../../core/auth/permissions.guard';
import { RequirePermission } from '../../core/auth/permissions';
import { AppUpdatesService } from '../app-updates/app-updates.service';
import { AccessTokenClaims } from '../auth/token.service';
import { SaveAppUpdateDto } from './dto/app-update-admin.dto';

/** System › App update, for the owner alone: a required update shuts everyone else out of the app. */
@Controller('api/admin/v1/app-update')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AdminAppUpdateController {
  constructor(private readonly updates: AppUpdatesService) {}

  @Get()
  @RequirePermission('updates.manage')
  async overview() {
    return { success: true as const, data: await this.updates.overview() };
  }

  @Put()
  @RequirePermission('updates.manage')
  async save(@Body() dto: SaveAppUpdateDto, @CurrentUser() user: AccessTokenClaims) {
    await this.updates.save({ mode: dto.mode, version: dto.version, build: dto.build, notes: dto.notes }, user.sub);
    return { success: true as const, data: await this.updates.overview() };
  }
}
