import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { configureHttp } from '../../app.setup';
import { RateLimiter } from '../../core/rate-limit/rate-limiter';
import { AccountDeletionService } from './account-deletion.service';
import { ClaimService } from './claim.service';
import { MeController } from './me.controller';
import { MeService } from './me.service';
import { UserAuthGuard } from './user-auth.guard';
import { UsernameService } from './username.service';

describe('gifts seen over HTTP', () => {
  let app: INestApplication;
  let url: string;
  const me = { giftsSeen: jest.fn(async () => ({ seen: 1 })) };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [MeController],
      providers: [
        { provide: MeService, useValue: me },
        ...[UsernameService, ClaimService, RateLimiter, AccountDeletionService].map((provide) => ({ provide, useValue: {} })),
      ],
    })
      .overrideGuard(UserAuthGuard)
      .useValue({
        canActivate(ctx: { switchToHttp: () => { getRequest: () => { appUser?: unknown; user?: unknown } } }) {
          const req = ctx.switchToHttp().getRequest();
          req.appUser = req.user = { id: 'u1' };
          return true;
        },
      })
      .compile();
    app = moduleRef.createNestApplication();
    configureHttp(app);
    await app.listen(0, '127.0.0.1');
    url = `${await app.getUrl()}/api/app/v1/me/gifts/seen`;
  });

  afterAll(() => app.close());

  const seen = (body: unknown) =>
    fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  it('marks them for the signed-in user', async () => {
    const res = await seen({ ids: ['g1'] });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: { seen: 1 } });
    expect(me.giftsSeen).toHaveBeenCalledWith('u1', ['g1']);
  });

  it.each([[{}], [{ ids: [] }], [{ ids: 'g1' }], [{ ids: [5] }]])('422s %j', async (body) => {
    expect((await seen(body)).status).toBe(422);
  });
});
