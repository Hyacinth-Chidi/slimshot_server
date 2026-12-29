import { AppUpdatesService } from './app-updates.service';

const row = {
  id: 'android',
  mode: 'optional',
  version: '3.0.0',
  build: 13,
  notes: ['Auto edit', 'New captions'],
  updatedById: null,
  updatedAt: new Date('2026-12-29T10:00:00Z'),
};

function build(found: typeof row | null = row) {
  const prisma = {
    appUpdate: {
      findUnique: jest.fn(async (_a: unknown) => found),
      upsert: jest.fn(async ({ create, update }: { create: object; update: object }) => ({ ...row, ...create, ...update })),
    },
    device: {
      updateMany: jest.fn(async (_a: unknown) => ({ count: 1 })),
      count: jest.fn(async ({ where }: { where: { appBuild?: { gte?: number; lt?: number } | null } }) => {
        if (where.appBuild === null) return 5;
        return where.appBuild?.gte !== undefined ? 27 : 68;
      }),
    },
  };
  const audit = { record: jest.fn(async (_e: unknown) => undefined) };
  return { svc: new AppUpdatesService(prisma as never, audit as never), prisma, audit };
}

describe('AppUpdatesService', () => {
  describe('what an install is told', () => {
    it('is the row as the owner left it, without who changed it', async () => {
      await expect(build().svc.check({ platform: 'android', version: '2.2.1', build: 12 })).resolves.toEqual({
        mode: 'optional',
        version: '3.0.0',
        build: 13,
        notes: ['Auto edit', 'New captions'],
      });
    });

    it('is nothing to do while there is no row', async () => {
      await expect(build(null).svc.check({ platform: 'android', version: '2.2.1', build: 12 })).resolves.toEqual({
        mode: 'off',
        version: '',
        build: 0,
        notes: [],
      });
    });

    it('notes the version the install runs, by the hash of its token', async () => {
      const { svc, prisma } = build();
      await svc.check({ platform: 'android', version: '3.0.0', build: 13, deviceToken: 'secret-token' });
      const call = prisma.device.updateMany.mock.calls[0][0] as { where: { tokenHash: string }; data: object };
      expect(call.where.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(call.data).toEqual({ appVersion: '3.0.0', appBuild: 13, lastSeenAt: expect.any(Date) });
    });

    it('answers all the same when that cannot be noted, and looks for no install without a token', async () => {
      const { svc, prisma } = build();
      prisma.device.updateMany.mockRejectedValueOnce(new Error('busy'));
      await expect(svc.check({ platform: 'android', version: '3.0.0', build: 13, deviceToken: 't' })).resolves.toMatchObject({ build: 13 });
      await svc.check({ platform: 'android', version: '3.0.0', build: 13 });
      expect(prisma.device.updateMany).toHaveBeenCalledTimes(1);
    });
  });

  describe('the dashboard', () => {
    const now = new Date('2026-12-29T12:00:00Z');

    it('sees the row, and who has what among installs seen in the last 30 days', async () => {
      const { svc, prisma } = build();
      await expect(svc.overview(now)).resolves.toEqual({
        mode: 'optional',
        version: '3.0.0',
        build: 13,
        notes: ['Auto edit', 'New captions'],
        updatedAt: row.updatedAt,
        installs: { current: 27, older: 68, unknown: 5 },
      });
      for (const [args] of prisma.device.count.mock.calls) {
        expect(args).toMatchObject({ where: { platform: 'android', lastSeenAt: { gte: new Date('2026-11-29T12:00:00Z') } } });
      }
    });

    it('counts nobody as current before a version is named', async () => {
      const { svc } = build(null);
      await expect(svc.overview(now)).resolves.toMatchObject({ mode: 'off', updatedAt: null, installs: { current: 0, older: 0 } });
    });

    it('saves it whole and audits what changed', async () => {
      const { svc, prisma, audit } = build();
      const next = { mode: 'required' as const, version: '3.0.1', build: 14, notes: ['Fixes'] };
      await svc.save(next, 'admin-1');
      expect(prisma.appUpdate.upsert).toHaveBeenCalledWith({
        where: { id: 'android' },
        create: { id: 'android', ...next, updatedById: 'admin-1' },
        update: { ...next, updatedById: 'admin-1' },
      });
      expect(audit.record).toHaveBeenCalledWith({
        actorId: 'admin-1',
        actorType: 'admin',
        action: 'app_update.saved',
        entityType: 'AppUpdate',
        entityId: 'android',
        before: { mode: 'optional', version: '3.0.0', build: 13, notes: ['Auto edit', 'New captions'] },
        after: next,
      });
    });
  });
});
