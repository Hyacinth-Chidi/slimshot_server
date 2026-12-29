import { MeService } from './me.service';

const gift = { id: 'g1', amount: 500, message: 'Congratulations!', createdAt: new Date('2026-10-02T00:00:00Z') };

describe('MeService.view', () => {
  it('describes the account, sign-in methods and ads left today', async () => {
    const prisma = {
      user: {
        findUniqueOrThrow: jest.fn(async () => ({
          id: 'u1',
          email: 'ann@example.com',
          username: null,
          referralCode: 'AB3DEF7K',
          creditBalance: 40,
          accountStatus: 'active',
          claimedAt: null,
          googleSub: 'g-1',
        })),
      },
      creditTransaction: { count: jest.fn(async () => 3) },
      creditGift: { findMany: jest.fn(async (_args: unknown) => [gift]) },
    };
    const settings = { get: jest.fn(async () => ({ adRewardCredits: 5, adDailyCap: 10 })) };
    const me = new MeService(prisma as never, settings as never);

    await expect(me.view('u1', new Date('2026-10-03T12:00:00Z'))).resolves.toEqual({
      id: 'u1',
      email: 'ann@example.com',
      username: null,
      referralCode: 'AB3DEF7K',
      creditBalance: 40,
      accountStatus: 'active',
      needsClaim: true,
      signInMethods: { google: true, email: true },
      ads: { rewardCredits: 5, dailyCap: 10, remainingToday: 7 },
      gifts: [gift],
    });
    expect(prisma.creditGift.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'u1', seenAt: null }, orderBy: { createdAt: 'asc' }, take: 20 }),
    );
  });
});

describe('MeService.giftsSeen', () => {
  it('marks only this user\'s, and only once', async () => {
    const prisma = { creditGift: { updateMany: jest.fn(async (_args: unknown) => ({ count: 1 })) } };
    const now = new Date('2026-12-29T00:00:00Z');
    await expect(new MeService(prisma as never, {} as never).giftsSeen('u1', ['g1', 'g2'], now)).resolves.toEqual({ seen: 1 });
    expect(prisma.creditGift.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['g1', 'g2'] }, userId: 'u1', seenAt: null },
      data: { seenAt: now },
    });
  });
});
