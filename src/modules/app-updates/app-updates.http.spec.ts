import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { configureHttp } from '../../app.setup';
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { PermissionsGuard } from '../../core/auth/permissions.guard';
import { PERMISSION_KEY, roleHas } from '../../core/auth/permissions';
import { IdentityHashService } from '../../core/identity/identity-hash.service';
import { RateLimiter } from '../../core/rate-limit/rate-limiter';
import { AdminAppUpdateController } from '../admin/admin-app-update.controller';
import { AppUpdatesController } from './app-updates.controller';
import { AppUpdatesService } from './app-updates.service';

const pass = {
  canActivate(ctx: { switchToHttp: () => { getRequest: () => { user?: unknown } } }) {
    ctx.switchToHttp().getRequest().user = { sub: 'admin-1', email: 'o@example.com', role: 'owner' };
    return true;
  },
};

describe('app update over HTTP', () => {
  let app: INestApplication;
  let url: string;
  const answer = { mode: 'off', version: '', build: 0, notes: [] };
  const updates = {
    check: jest.fn(async () => answer),
    overview: jest.fn(async () => ({ ...answer, updatedAt: null, installs: { current: 0, older: 0, unknown: 0 } })),
    save: jest.fn(async () => undefined),
  };
  const limiter = { hit: jest.fn(async () => undefined) };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AppUpdatesController, AdminAppUpdateController],
      providers: [
        { provide: AppUpdatesService, useValue: updates },
        { provide: RateLimiter, useValue: limiter },
        { provide: IdentityHashService, useValue: { hash: () => 'h' } },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(pass)
      .overrideGuard(PermissionsGuard)
      .useValue(pass)
      .compile();
    app = moduleRef.createNestApplication();
    configureHttp(app);
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
  });

  afterAll(() => app.close());
  beforeEach(() => jest.clearAllMocks());

  const send = (method: string, path: string, body: unknown) =>
    fetch(url + path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const check = (body: unknown) => send('POST', '/api/app/v1/app-update', body);
  const save = (body: unknown) => send('PUT', '/api/admin/v1/app-update', body);

  it('tells an install, with no sign-in, within a limit for its address', async () => {
    const res = await check({ platform: 'android', version: '3.0.0', build: 13, deviceToken: 't' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: answer });
    expect(updates.check).toHaveBeenCalledWith({ platform: 'android', version: '3.0.0', build: 13, deviceToken: 't' });
    expect(limiter.hit).toHaveBeenCalledWith('app-update:h', 240, 60);
  });

  it.each([[{}], [{ platform: 'windows', version: '3', build: 1 }], [{ platform: 'android', version: '3.0.0', build: -1 }]])(
    '422s a check of %j',
    async (body) => {
      expect((await check(body)).status).toBe(422);
      expect(updates.check).not.toHaveBeenCalled();
    },
  );

  const good = { mode: 'required', version: '3.0.1', build: 14, notes: [' Faster exports ', '', '  '] };

  it('saves from the dashboard, its lines trimmed and the empty ones gone', async () => {
    const res = await save(good);
    expect(res.status).toBe(200);
    expect(updates.save).toHaveBeenCalledWith({ ...good, notes: ['Faster exports'] }, 'admin-1');
  });

  it.each([
    ['a mode of its own', { mode: 'soon' }],
    ['a version that is not three numbers', { version: '3.0' }],
    ['no build', { build: 0 }],
    ['five lines', { notes: ['a', 'b', 'c', 'd', 'e'] }],
    ['a line too long for the screen', { notes: ['x'.repeat(81)] }],
  ])('422s %s', async (_name, change) => {
    expect((await save({ ...good, notes: ['a'], ...change })).status).toBe(422);
    expect(updates.save).not.toHaveBeenCalled();
  });

  it('is the owner’s alone', () => {
    const proto = AdminAppUpdateController.prototype;
    expect(Reflect.getMetadata(PERMISSION_KEY, proto.overview)).toBe('updates.manage');
    expect(Reflect.getMetadata(PERMISSION_KEY, proto.save)).toBe('updates.manage');
    expect(roleHas('owner', 'updates.manage')).toBe(true);
    for (const role of ['admin', 'editor', 'viewer'] as const) expect(roleHas(role, 'updates.manage')).toBe(false);
  });
});
