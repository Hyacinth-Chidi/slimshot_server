import { Injectable } from '@nestjs/common';

import { CreditFeature, CreditTxType } from '../../generated/prisma/enums';
import { PrismaService } from '../../prisma/prisma.service';
import { PricingService } from './pricing.service';

export interface HistoryItem {
  id: string;
  type: CreditTxType;
  amount: number;
  balanceAfter: number;
  createdAt: Date;
  /**
   * The paid feature a `feature_charge` or `feature_refund` was for; null for
   * every other entry, and for one the ledger cannot place. Without it the
   * app and the dashboard named every charge Auto captions, Text to speech's
   * included.
   */
  feature: CreditFeature | null;
  /** Credits an admin sent as a gift. */
  gift: boolean;
}

const FEATURES = new Set<string>(Object.values(CreditFeature));

/** The feature an entry's metadata names, when it names one this server knows. */
function featureIn(metadata: unknown): CreditFeature | null {
  if (typeof metadata !== 'object' || metadata === null || Array.isArray(metadata)) return null;
  const feature = (metadata as { feature?: unknown }).feature;
  return typeof feature === 'string' && FEATURES.has(feature) ? (feature as CreditFeature) : null;
}

@Injectable()
export class CreditsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
  ) {}

  /** [amount] is seconds for Auto captions, characters for text to speech. */
  async quote(userId: string, feature: CreditFeature, amount: number) {
    const { credits, rule } = await this.pricing.price(feature, amount);
    const { creditBalance } = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { creditBalance: true },
    });
    return { credits, balance: creditBalance, enough: creditBalance >= credits, pricingVersion: rule.version };
  }

  async history(userId: string, cursor?: string, limit = 20): Promise<{ items: HistoryItem[]; nextCursor: string | null }> {
    const rows = await this.prisma.creditTransaction.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: { id: true, type: true, amount: true, balanceAfter: true, createdAt: true, reference: true, metadata: true, gift: { select: { id: true } } },
    });
    const page = rows.slice(0, limit);
    const charged = await this.chargedFeatures(userId, page);
    // The reference and the metadata stay here: they hold job ids, voices and
    // pricing internals, which no client needs to name an entry.
    const items = page.map(({ reference, metadata, gift, ...entry }) => ({
      ...entry,
      gift: gift != null,
      feature:
        entry.type === CreditTxType.feature_charge
          ? featureIn(metadata)
          : entry.type === CreditTxType.feature_refund
            ? (featureIn(metadata) ?? (reference ? (charged.get(reference) ?? null) : null))
            : null,
    }));
    return { items, nextCursor: rows.length > limit ? items[items.length - 1].id : null };
  }

  /**
   * The feature each refund on [page] gave credits back for. A refund records
   * only why it was made; the charge it reverses carries the feature, under
   * the same reference (the job id) in the same user's ledger.
   */
  private async chargedFeatures(
    userId: string,
    page: Array<{ type: CreditTxType; reference: string | null; metadata: unknown }>,
  ): Promise<Map<string, CreditFeature | null>> {
    const references = [
      ...new Set(
        page
          .filter((e) => e.type === CreditTxType.feature_refund && e.reference && !featureIn(e.metadata))
          .map((e) => e.reference as string),
      ),
    ];
    if (references.length === 0) return new Map();
    const charges = await this.prisma.creditTransaction.findMany({
      where: { userId, type: CreditTxType.feature_charge, reference: { in: references } },
      select: { reference: true, metadata: true },
    });
    return new Map(charges.map((c) => [c.reference as string, featureIn(c.metadata)]));
  }
}
