import { Injectable, Logger } from '@nestjs/common';

import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { hashDeviceToken } from '../devices/device-token';
import type { CheckAppUpdateDto } from './dto/app-update.dto';

export const UPDATE_MODES = ['off', 'optional', 'required'] as const;
export type UpdateMode = (typeof UPDATE_MODES)[number];

/** What the update screen says; whether it is newer than what an install runs is the install's to tell. */
export interface AppUpdateView {
  mode: UpdateMode;
  version: string;
  build: number;
  notes: string[];
}

export interface AppUpdateOverview extends AppUpdateView {
  updatedAt: Date | null;
  /** Installs seen in the last 30 days: on that build or newer, on an older one, and those that never said. */
  installs: { current: number; older: number; unknown: number };
}

const PLATFORM = 'android';
const SEEN_WITHIN_MS = 30 * 86_400_000;
const NOTHING: AppUpdateView = { mode: 'off', version: '', build: 0, notes: [] };

/** The app's update screen: whether there is one, whether it can be passed, and who has updated. */
@Injectable()
export class AppUpdatesService {
  private readonly logger = new Logger(AppUpdatesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async check(input: CheckAppUpdateDto): Promise<AppUpdateView> {
    if (input.deviceToken) await this.note(input.deviceToken, input);
    return (await this.row())?.view ?? NOTHING;
  }

  async overview(now = new Date()): Promise<AppUpdateOverview> {
    const row = await this.row();
    const view = row?.view ?? NOTHING;
    const seen = { platform: PLATFORM, lastSeenAt: { gte: new Date(now.getTime() - SEEN_WITHIN_MS) } };
    const count = (appBuild: { gte?: number; lt?: number } | null) => this.prisma.device.count({ where: { ...seen, appBuild } });
    const [current, older, unknown] = await Promise.all([
      row ? count({ gte: view.build }) : 0,
      row ? count({ lt: view.build }) : 0,
      count(null),
    ]);
    return { ...view, updatedAt: row?.updatedAt ?? null, installs: { current, older, unknown } };
  }

  async save(next: AppUpdateView, adminId: string): Promise<void> {
    const before = (await this.row())?.view;
    const data = { mode: next.mode, version: next.version, build: next.build, notes: next.notes };
    await this.prisma.appUpdate.upsert({
      where: { id: PLATFORM },
      create: { id: PLATFORM, ...data, updatedById: adminId },
      update: { ...data, updatedById: adminId },
    });
    await this.audit.record({
      actorId: adminId,
      actorType: 'admin',
      action: 'app_update.saved',
      entityType: 'AppUpdate',
      entityId: PLATFORM,
      ...(before ? { before: { ...before } } : {}),
      after: data,
    });
  }

  private async row(): Promise<{ view: AppUpdateView; updatedAt: Date } | null> {
    const row = await this.prisma.appUpdate.findUnique({ where: { id: PLATFORM } });
    if (!row) return null;
    // The CHECK in the migration holds the column to the three modes.
    return { view: { mode: row.mode as UpdateMode, version: row.version, build: row.build, notes: row.notes }, updatedAt: row.updatedAt };
  }

  /** The count is worth less than the answer: a failure here is only logged. */
  private async note(token: string, { version, build }: CheckAppUpdateDto): Promise<void> {
    try {
      await this.prisma.device.updateMany({
        where: { tokenHash: hashDeviceToken(token) },
        data: { appVersion: version, appBuild: build, lastSeenAt: new Date() },
      });
    } catch (err) {
      this.logger.warn(`An install's version was not noted: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
