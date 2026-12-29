import { CreditsService } from './credits.service';

type Row = { id: string; type?: string; reference?: string | null; metadata?: unknown };

function build(balance: number, rows: Row[] = [], charges: Row[] = []) {
  const prisma = {
    user: { findUniqueOrThrow: jest.fn(async () => ({ creditBalance: balance })) },
    creditTransaction: {
      // The page first; a refund's charges, when asked for, second.
      findMany: jest.fn(async (args: { where: { type?: string } }) => (args.where.type ? charges : rows)),
    },
  };
  const pricing = { price: jest.fn(async () => ({ credits: 6, rule: { version: 3 } })) };
  return { prisma, pricing, svc: new CreditsService(prisma as never, pricing as never) };
}

describe('CreditsService', () => {
  it.each([
    [94, true],
    [5, false],
  ])('quotes against a balance of %p (enough: %p)', async (balance, enough) => {
    await expect(build(balance).svc.quote('u1', 'auto_captions' as never, 125)).resolves.toEqual({
      credits: 6,
      balance,
      enough,
      pricingVersion: 3,
    });
  });

  it('pages the history newest first with a cursor', async () => {
    const rows = [{ id: 't3', gift: null }, { id: 't2', gift: { id: 'g1' } }, { id: 't1' }];
    const { svc, prisma } = build(0, rows);
    await expect(svc.history('u1', undefined, 2)).resolves.toEqual({
      items: [
        { id: 't3', feature: null, gift: false },
        { id: 't2', feature: null, gift: true },
      ],
      nextCursor: 't2',
    });
    expect(prisma.creditTransaction.findMany).toHaveBeenCalledWith({
      where: { userId: 'u1' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 3,
      select: { id: true, type: true, amount: true, balanceAfter: true, createdAt: true, reference: true, metadata: true, gift: { select: { id: true } } },
    });

    await svc.history('u1', 't2', 2);
    expect(prisma.creditTransaction.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: { id: 't2' }, skip: 1 }),
    );
  });

  it('reports no next page on the last page', async () => {
    await expect(build(0, [{ id: 't1' }]).svc.history('u1', undefined, 2)).resolves.toEqual({
      items: [{ id: 't1', feature: null, gift: false }],
      nextCursor: null,
    });
  });

  // Text to speech's charges read as Auto captions in the app and the
  // dashboard: an entry said only that a feature was paid for, never which.
  describe('the feature an entry was for', () => {
    it('names the feature a charge paid for, from its metadata', async () => {
      const { svc } = build(0, [
        { id: 't2', type: 'feature_charge', reference: 'tts_a', metadata: { feature: 'text_to_speech', characters: 12 } },
        { id: 't1', type: 'feature_charge', reference: 'cap_a', metadata: { feature: 'auto_captions', durationSeconds: 9 } },
      ]);
      const { items } = await svc.history('u1');
      expect(items.map((i) => i.feature)).toEqual(['text_to_speech', 'auto_captions']);
    });

    it("names a refund's feature from the charge it gave back, looked up in the same user's ledger", async () => {
      const { svc, prisma } = build(
        0,
        [
          { id: 't3', type: 'feature_refund', reference: 'tts_a', metadata: { reason: 'job_failed' } },
          { id: 't2', type: 'feature_refund', reference: 'cap_a', metadata: { reason: 'queue_failed' } },
        ],
        [
          { id: 'c1', reference: 'tts_a', metadata: { feature: 'text_to_speech' } },
          { id: 'c2', reference: 'cap_a', metadata: { feature: 'auto_captions' } },
        ],
      );
      const { items } = await svc.history('u1');
      expect(items.map((i) => i.feature)).toEqual(['text_to_speech', 'auto_captions']);
      expect(prisma.creditTransaction.findMany).toHaveBeenLastCalledWith({
        where: { userId: 'u1', type: 'feature_charge', reference: { in: ['tts_a', 'cap_a'] } },
        select: { reference: true, metadata: true },
      });
    });

    it('asks for no charges when no refund is on the page', async () => {
      const { svc, prisma } = build(0, [
        { id: 't1', type: 'feature_charge', reference: 'tts_a', metadata: { feature: 'text_to_speech' } },
      ]);
      await svc.history('u1');
      expect(prisma.creditTransaction.findMany).toHaveBeenCalledTimes(1);
    });

    it('names no feature for any other entry, or for one it cannot place', async () => {
      const { svc } = build(
        0,
        [
          { id: 't4', type: 'rewarded_ad', reference: 'ad_1', metadata: { feature: 'text_to_speech' } },
          { id: 't3', type: 'feature_charge', reference: 'x', metadata: { feature: 'something_new' } },
          { id: 't2', type: 'feature_charge', reference: 'y', metadata: null },
          { id: 't1', type: 'feature_refund', reference: 'gone', metadata: { reason: 'job_failed' } },
        ],
        [],
      );
      const { items } = await svc.history('u1');
      expect(items.map((i) => i.feature)).toEqual([null, null, null, null]);
    });

    it('sends neither the reference nor the metadata', async () => {
      const { svc } = build(0, [
        { id: 't1', type: 'feature_charge', reference: 'tts_a', metadata: { feature: 'text_to_speech', voiceId: 'v1' } },
      ]);
      const { items } = await svc.history('u1');
      expect(items[0]).not.toHaveProperty('reference');
      expect(items[0]).not.toHaveProperty('metadata');
    });
  });
});
