import { Module } from '@nestjs/common';

import { AccountsModule } from '../accounts/accounts.module';
import { AppUpdatesModule } from '../app-updates/app-updates.module';
import { AssetsModule } from '../assets/assets.module';
import { AuthModule } from '../auth/auth.module';
import { BackupsModule } from '../backups/backups.module';
import { PushModule } from '../push/push.module';
import { CreditSettingsModule } from '../credits/credit-settings.module';
import { CreditsModule } from '../credits/credits.module';
import { IngestModule } from '../ingest/ingest.module';
import { ProvidersModule } from '../providers/providers.module';
import { TaxonomyModule } from '../taxonomy/taxonomy.module';
import { AdminAppUpdateController } from './admin-app-update.controller';
import { AdminAssetsController } from './admin-assets.controller';
import { AdminFontsController } from './admin-fonts.controller';
import { FontsModule } from '../fonts/fonts.module';
import { AdminAuditController } from './admin-audit.controller';
import { AdminBackupsController } from './admin-backups.controller';
import { AdminNotificationsController } from './admin-notifications.controller';
import { AdminCategoriesController } from './admin-categories.controller';
import { AdminCreditSettingsController } from './admin-credit-settings.controller';
import { AdminCreditStatsController } from './admin-credit-stats.controller';
import { AdminCreditsController } from './admin-credits.controller';
import { AdminJobsController } from './admin-jobs.controller';
import { AdminKindsController } from './admin-kinds.controller';
import { AdminPricingRulesController } from './admin-pricing-rules.controller';
import { AdminProvidersController } from './admin-providers.controller';
import { AdminStatsController } from './admin-stats.controller';
import { AdminUserStatsController } from './admin-user-stats.controller';
import { AdminUsersController } from './admin-users.controller';
import { AdminUsersService } from './admin-users.service';
import { AdminVoicesController } from './admin-voices.controller';
import { VoicesModule } from '../voices/voices.module';
import { StatsService } from './stats.service';

@Module({
  imports: [
    FontsModule,
    AssetsModule,
    IngestModule,
    AuthModule,
    TaxonomyModule,
    ProvidersModule,
    CreditsModule,
    CreditSettingsModule,
    AccountsModule,
    BackupsModule,
    PushModule,
    VoicesModule,
    AppUpdatesModule,
  ],
  controllers: [
    AdminAssetsController,
    AdminFontsController,
    AdminKindsController,
    AdminCategoriesController,
    AdminStatsController,
    AdminAuditController,
    AdminJobsController,
    AdminProvidersController,
    AdminCreditSettingsController,
    AdminPricingRulesController,
    AdminCreditsController,
    AdminUsersController,
    AdminCreditStatsController,
    AdminVoicesController,
    AdminUserStatsController,
    AdminBackupsController,
    AdminNotificationsController,
    AdminAppUpdateController,
  ],
  providers: [StatsService, AdminUsersService],
})
export class AdminModule {}
