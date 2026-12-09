import { depositUsd } from '@maison/domain';
import { requireSimulationFinance } from './simulation';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, RequestStatus, TopupStatus } from '@prisma/client';
import { TopupSchema, TopupConfirmSchema } from '@maison/contracts';
import { DbService } from '../common/shared.module';
import { parse } from '../common/validation';
import { addEvent } from '../common/outbox';
import { settleEscrow } from './ledger';
@Injectable()
export class MoneyService {
  constructor(private readonly db: DbService) {}
  async wallet(userId: string) {
    await this.db.wallet.upsert({ where: { userId }, create: { userId }, update: {} });
    return this.db.wallet.findUnique({ where: { userId }, include: { transactions: { orderBy: { createdAt: 'desc' }, take: 30 } } });
  }
  topupsMine(userId: string) { return this.db.topupRequest.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 50 }); }
  topupsAll() { return this.db.topupRequest.findMany({ include: { user: { select: { email: true, displayName: true } } }, orderBy: { createdAt: 'desc' }, take: 100 }); }
  async requestTopup(userId: string, body: unknown) {
    requireSimulationFinance();
    const data = parse(TopupSchema, body);
    return this.db.$transaction(async tx => {
      const topup = await tx.topupRequest.create({ data: { userId, amountUsd: new Prisma.Decimal(data.amountUsd), note: data.note } });
      await addEvent(tx, 'wallet.topup_requested', topup.id, [userId], { amountUsd: data.amountUsd });
      return topup;
    });
  }
  async confirmTopup(id: string, adminId: string, body: unknown) {
    requireSimulationFinance();
    const { externalReference } = parse(TopupConfirmSchema, body);
    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "TopupRequest" WHERE "id" = ${id} FOR UPDATE`;
      const topup = await tx.topupRequest.findUnique({ where: { id } });
      if (!topup) throw new NotFoundException();
      if (topup.status !== TopupStatus.PENDING) throw new ConflictException('Top-up was already reviewed');
      const duplicate = await tx.topupRequest.findFirst({ where: { externalReference } });
      if (duplicate) throw new ConflictException('External payment reference already used');
      const wallet = await tx.wallet.upsert({ where: { userId: topup.userId }, create: { userId: topup.userId }, update: {} });
      await tx.$queryRaw`SELECT "id" FROM "Wallet" WHERE "id" = ${wallet.id} FOR UPDATE`;
      const fresh = await tx.wallet.findUniqueOrThrow({ where: { id: wallet.id } });
      const balance = fresh.availableUsd.add(topup.amountUsd);
      await tx.wallet.update({ where: { id: wallet.id }, data: { availableUsd: balance } });
      await tx.walletTransaction.create({ data: { walletId: wallet.id, type: 'TOP_UP_CONFIRMED', amountUsd: topup.amountUsd, availableAfter: balance, escrowAfter: fresh.escrowUsd, idempotencyKey: `topup:${id}`, referenceId: externalReference } });
      await tx.topupRequest.update({ where: { id }, data: { status: TopupStatus.CONFIRMED, externalReference, reviewedById: adminId, reviewedAt: new Date() } });
      await addEvent(tx, 'wallet.topup_confirmed', id, [topup.userId], { amountUsd: topup.amountUsd.toString() });
      return { status: 'CONFIRMED', availableUsd: balance.toString() };
    });
  }
  async rejectTopup(id: string, adminId: string) {
    return this.db.$transaction(async tx => {
      const updated = await tx.topupRequest.updateMany({ where: { id, status: TopupStatus.PENDING }, data: { status: TopupStatus.REJECTED, reviewedById: adminId, reviewedAt: new Date() } });
      if (updated.count !== 1) throw new ConflictException('Top-up already reviewed or not found');
      const t = await tx.topupRequest.findUniqueOrThrow({ where: { id } });
      await addEvent(tx, 'wallet.topup_rejected', id, [t.userId]);
      return { status: TopupStatus.REJECTED };
    });
  }
  async hold(customerId: string, requestId: string) {
    requireSimulationFinance();
    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "Request" WHERE "id" = ${requestId} FOR UPDATE`;
      const r = await tx.request.findUnique({ where: { id: requestId } });
      if (!r || r.customerId !== customerId) throw new NotFoundException();
      if (r.status !== RequestStatus.AWAITING_DEPOSIT || !r.acceptedQuoteId) throw new ConflictException('Quote must be accepted first');
      if (await tx.escrowHold.findUnique({ where: { requestId } })) throw new ConflictException('Deposit is already held');
      const quote = await tx.quote.findUniqueOrThrow({ where: { id: r.acceptedQuoteId } });
      const amount = new Prisma.Decimal(depositUsd(quote.priceUsd.toString(), quote.depositPercent));
      const wallet = await tx.wallet.findUnique({ where: { userId: customerId } });
      if (!wallet) throw new BadRequestException('Wallet not initialized');
      await tx.$queryRaw`SELECT "id" FROM "Wallet" WHERE "id" = ${wallet.id} FOR UPDATE`;
      const fresh = await tx.wallet.findUniqueOrThrow({ where: { id: wallet.id } });
      if (fresh.availableUsd.lt(amount)) throw new BadRequestException({ message: 'رصيد غير كافٍ', requiredUsd: amount.toString(), availableUsd: fresh.availableUsd.toString() });
      const availableAfter = fresh.availableUsd.sub(amount);
      const escrowAfter = fresh.escrowUsd.add(amount);
      await tx.wallet.update({ where: { id: wallet.id }, data: { availableUsd: availableAfter, escrowUsd: escrowAfter } });
      const escrow = await tx.escrowHold.create({ data: { requestId, customerId, providerId: quote.providerId, amountUsd: amount } });
      await tx.walletTransaction.create({ data: { walletId: wallet.id, type: 'ESCROW_HOLD', amountUsd: amount, availableAfter, escrowAfter, idempotencyKey: `escrow:${escrow.id}:hold`, referenceId: requestId } });
      await tx.request.update({ where: { id: requestId }, data: { status: RequestStatus.IN_PROGRESS } });
      await addEvent(tx, 'escrow.held', requestId, [customerId, quote.providerId], { amountUsd: amount.toString() });
      return { requestId, amountUsd: amount.toString(), status: 'HELD' };
    });
  }
  async release(requestId: string) {
    requireSimulationFinance();
    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "Request" WHERE "id" = ${requestId} FOR UPDATE`;
      const r = await tx.request.findUnique({ where: { id: requestId }, include: { escrow: true, dispute: true } });
      if (!r || !r.escrow) throw new NotFoundException();
      if (r.status !== RequestStatus.DELIVERED || r.dispute?.status === 'OPEN') throw new ConflictException('Delivery must be complete without an open dispute');
      await settleEscrow(tx, r.escrow.id, 'RELEASED');
      await addEvent(tx, 'escrow.released', requestId, [r.customerId, r.escrow.providerId], { amountUsd: r.escrow.amountUsd.toString() });
      return { status: 'RELEASED' };
    });
  }
  async oversight() {
    const [escrows, totals] = await Promise.all([
      this.db.escrowHold.findMany({ include: { request: { select: { title: true, status: true } } }, orderBy: { createdAt: 'desc' }, take: 100 }),
      this.db.wallet.aggregate({ _sum: { availableUsd: true, escrowUsd: true } })
    ]);
    return { escrows, totals: totals._sum };
  }
}
