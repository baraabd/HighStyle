import { requireSimulationFinance } from '../money/simulation';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DisputeSchema, DisputeResolveSchema } from '@maison/contracts';
import { RequestStatus } from '@prisma/client';
import { DbService } from '../common/shared.module';
import { parse } from '../common/validation';
import { addEvent } from '../common/outbox';
import { settleEscrow } from '../money/ledger';
@Injectable()
export class DisputesService {
  constructor(private readonly db: DbService) {}
  mine(userId: string) { return this.db.dispute.findMany({ where: { customerId: userId }, include: { request: { select: { title: true } } }, orderBy: { createdAt: 'desc' }, take: 100 }); }
  all() { return this.db.dispute.findMany({ include: { customer: { select: { email: true, displayName: true } }, request: { select: { title: true, status: true } } }, orderBy: { createdAt: 'desc' }, take: 100 }); }
  async open(requestId: string, customerId: string, body: unknown) {
    const { reason } = parse(DisputeSchema, body);
    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "Request" WHERE "id" = ${requestId} FOR UPDATE`;
      const r = await tx.request.findUnique({ where: { id: requestId }, include: { escrow: true, dispute: true } });
      if (!r || r.customerId !== customerId) throw new NotFoundException();
      if (r.dispute) throw new ConflictException('Dispute already exists');
      if (!r.escrow || r.escrow.status !== 'HELD' || !([RequestStatus.IN_PROGRESS, RequestStatus.QC_PENDING, RequestStatus.SHIPPED, RequestStatus.DELIVERED] as RequestStatus[]).includes(r.status)) throw new ConflictException('No held deposit to dispute');
      const dispute = await tx.dispute.create({ data: { requestId, customerId, reason } });
      await tx.request.update({ where: { id: requestId }, data: { status: RequestStatus.DISPUTED } });
      await addEvent(tx, 'dispute.opened', requestId, [customerId, r.escrow.providerId], { disputeId: dispute.id });
      return dispute;
    });
  }
  async resolve(id: string, adminId: string, body: unknown) {
    requireSimulationFinance();
    const { decision, resolution } = parse(DisputeResolveSchema, body);
    return this.db.$transaction(async tx => {
      const ref = await tx.dispute.findUnique({ where: { id } });
      if (!ref) throw new NotFoundException();
      await tx.$queryRaw`SELECT "id" FROM "Request" WHERE "id" = ${ref.requestId} FOR UPDATE`;
      const dispute = await tx.dispute.findUniqueOrThrow({ where: { id } });
      if (dispute.status !== 'OPEN') throw new ConflictException('Dispute already resolved');
      const hold = await tx.escrowHold.findUnique({ where: { requestId: dispute.requestId } });
      if (!hold) throw new ConflictException('Missing escrow');
      const outcome = decision === 'REFUND_CUSTOMER' ? 'REFUNDED' : 'RELEASED';
      await settleEscrow(tx, hold.id, outcome);
      await tx.dispute.update({ where: { id }, data: { status: outcome, resolution, resolvedById: adminId, resolvedAt: new Date() } });
      await tx.request.update({ where: { id: dispute.requestId }, data: { status: outcome === 'REFUNDED' ? RequestStatus.CANCELLED : RequestStatus.DELIVERED } });
      await addEvent(tx, 'dispute.resolved', dispute.requestId, [dispute.customerId, hold.providerId], { decision, resolution });
      return { id, status: outcome };
    });
  }
}
