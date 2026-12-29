import { Injectable } from '@nestjs/common';

import { AccountStatus } from '../../generated/prisma/enums';
import { PrismaService } from '../../prisma/prisma.service';
import { adsUsedToday } from '../credits/ad-allowance';
import { CreditSettingsService } from '../credits/credit-settings.service';

export interface MeView {
  id: string;
  email: string | null;
  username: string | null;
  referralCode: string | null;
  creditBalance: number;
  accountStatus: AccountStatus;
  needsClaim: boolean;
  signInMethods: { google: boolean; email: boolean };
  ads: { rewardCredits: number; dailyCap: number; remainingToday: number };
  /** Gifts of credits not shown yet, oldest first; the credits are in the balance already. */
  gifts: GiftView[];
}

export interface GiftView {
  id: string;
  amount: number;
  message: string;
  createdAt: Date;
}

/** More than anyone is sent between two openings. */
const MAX_GIFTS = 20;

@Injectable()
export class MeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: CreditSettingsService,
  ) {}

  async view(userId: string, now = new Date()): Promise<MeView> {
    const [user, settings, adsToday, gifts] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          username: true,
          referralCode: true,
          creditBalance: true,
          accountStatus: true,
          claimedAt: true,
          googleSub: true,
        },
      }),
      this.settings.get(),
      adsUsedToday(this.prisma, userId, now),
      this.prisma.creditGift.findMany({
        where: { userId, seenAt: null },
        orderBy: { createdAt: 'asc' },
        take: MAX_GIFTS,
        select: { id: true, amount: true, message: true, createdAt: true },
      }),
    ]);
    return {
      id: user.id,
      email: user.email,
      username: user.username,
      referralCode: user.referralCode,
      creditBalance: user.creditBalance,
      accountStatus: user.accountStatus,
      needsClaim: user.claimedAt === null,
      signInMethods: { google: user.googleSub !== null, email: user.email !== null },
      ads: {
        rewardCredits: settings.adRewardCredits,
        dailyCap: settings.adDailyCap,
        remainingToday: Math.max(0, settings.adDailyCap - adsToday),
      },
      gifts,
    };
  }

  /** The app showed these: they are never sent to it again. Someone else's, and ones already seen, are left alone. */
  async giftsSeen(userId: string, ids: string[], now = new Date()): Promise<{ seen: number }> {
    const { count } = await this.prisma.creditGift.updateMany({
      where: { id: { in: ids }, userId, seenAt: null },
      data: { seenAt: now },
    });
    return { seen: count };
  }
}
