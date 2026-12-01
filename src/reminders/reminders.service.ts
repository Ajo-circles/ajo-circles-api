import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';

import { ENV, primaryWebOrigin, type Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { MailerService } from './mailer.service';

const KIND_DUE_SOON = 'due_soon';
const UNIT = 10_000_000n;

export function formatAmount(baseUnits: string): string {
  const value = BigInt(baseUnits);
  const whole = value / UNIT;
  const frac = (value % UNIT).toString().padStart(7, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : whole.toString();
}

export function formatDuration(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'}`;
  const hours = Math.round(minutes / 60);
  return `${hours} hour${hours === 1 ? '' : 's'}`;
}

/**
 * Emails members who have not yet paid the current round when its deadline
 * is within `REMINDER_LEAD_HOURS`. Each (circle, round, member) is reminded
 * at most once, enforced by a unique row in `ReminderLog`.
 */
@Injectable()
export class RemindersService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(RemindersService.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: MailerService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.env.REMINDERS_ENABLED) return;
    this.timer = setInterval(() => {
      this.runOnce().catch((err: unknown) =>
        this.logger.warn(`Reminder run failed: ${String(err)}`),
      );
    }, this.env.REMINDER_INTERVAL_MS);
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Sends due reminders and returns how many were sent. */
  async runOnce(now = new Date()): Promise<number> {
    const horizon = new Date(now.getTime() + this.env.REMINDER_LEAD_HOURS * 3_600_000);
    const rounds = await this.prisma.round.findMany({
      where: {
        paidOut: false,
        deadline: { gt: now, lte: horizon },
        circle: { status: 'ACTIVE', contractId: this.env.CIRCLE_CONTRACT_ID },
      },
      include: {
        circle: {
          include: {
            members: { where: { exited: false }, select: { address: true } },
            contributions: { select: { roundIndex: true, member: true } },
          },
        },
      },
    });

    let sent = 0;
    for (const round of rounds) {
      const { circle } = round;
      if (round.index !== circle.currentRound) continue;

      const paid = new Set(
        circle.contributions.filter((c) => c.roundIndex === round.index).map((c) => c.member),
      );
      const due = circle.members.map((m) => m.address).filter((a) => !paid.has(a));
      if (due.length === 0) continue;

      const wallets = await this.prisma.wallet.findMany({
        where: { address: { in: due }, remindersEnabled: true, email: { not: null } },
      });
      const metadata = await this.prisma.circleMetadata.findUnique({
        where: { contractId_chainId: { contractId: circle.contractId, chainId: circle.chainId } },
      });
      const circleName = metadata?.name ?? `Circle #${circle.chainId}`;

      for (const wallet of wallets) {
        if (!wallet.email) continue;
        const claimed = await this.prisma.reminderLog.createMany({
          data: [
            {
              circleId: circle.id,
              roundIndex: round.index,
              member: wallet.address,
              kind: KIND_DUE_SOON,
            },
          ],
          skipDuplicates: true,
        });
        if (claimed.count === 0) continue;

        try {
          await this.mailer.send({
            to: wallet.email,
            subject: `${circleName}: your contribution is due in ${formatDuration(
              round.deadline.getTime() - now.getTime(),
            )}`,
            text: [
              `Round ${round.index + 1} of ${circle.maxMembers} in ${circleName} closes at ${round.deadline.toISOString()}.`,
              `Your contribution: ${formatAmount(circle.contributionAmount.toFixed(0))}.`,
              `If you miss it, the amount is taken from your collateral and your reliability score drops.`,
              ``,
              `Contribute now: ${primaryWebOrigin(this.env)}/circles/${circle.chainId}`,
              ``,
              `Turn reminders off on your profile page.`,
            ].join('\n'),
          });
          sent += 1;
        } catch (err) {
          // Release the claim so the next run retries.
          await this.prisma.reminderLog.deleteMany({
            where: {
              circleId: circle.id,
              roundIndex: round.index,
              member: wallet.address,
              kind: KIND_DUE_SOON,
            },
          });
          this.logger.warn(`Could not email ${wallet.address}: ${String(err)}`);
        }
      }
    }
    if (sent > 0) this.logger.log(`Sent ${sent} reminder(s)`);
    return sent;
  }
}
