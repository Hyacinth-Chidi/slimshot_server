import { Body, Controller, HttpCode, Ip, Post } from '@nestjs/common';

import { IdentityHashService } from '../../core/identity/identity-hash.service';
import { RateLimiter } from '../../core/rate-limit/rate-limiter';
import { AppUpdatesService } from './app-updates.service';
import { CheckAppUpdateDto } from './dto/app-update.dto';

/** An install asks this once an opening. Many share one address behind a mobile network, so the limit is wide. */
const CHECKS_PER_MINUTE = 240;

@Controller('api/app/v1/app-update')
export class AppUpdatesController {
  constructor(
    private readonly updates: AppUpdatesService,
    private readonly limiter: RateLimiter,
    private readonly hashes: IdentityHashService,
  ) {}

  /** No sign-in: every install has to hear of it. Contract: docs/app-update-api.md. */
  @Post()
  @HttpCode(200)
  async check(@Body() dto: CheckAppUpdateDto, @Ip() ip: string) {
    await this.limiter.hit(`app-update:${this.hashes.hash('ip', ip)}`, CHECKS_PER_MINUTE, 60);
    return { success: true as const, data: await this.updates.check(dto) };
  }
}
