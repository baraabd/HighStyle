import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma, EscrowStatus } from '@prisma/client';
// Called inside the caller's PostgreSQL transaction. Lock wallets in stable order.
export async function settleEscrow(tx: Prisma.TransactionClient, escrowId: string, outcome: 'RELEASED' | 'REFUNDED') {
  const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "EscrowHold" WHERE "id" = ${escrowId} FOR UPDATE`;
  if (!locked.length) throw new NotFoundException('Escrow not found');
  const hold = await tx.escrowHold.findUniqueOrThrow({ where: { id: escrowId } });
  if (hold.status !== EscrowStatus.HELD) throw new ConflictException('Escrow already settled');
  const walletIds = await tx.wallet.findMany({ where: { userId: { in: [hold.customerId, hold.providerId] } }, orderBy: { id: 'asc' }, select: { id: true } });
  if (walletIds.length !== 2) throw new ConflictException('Wallet missing');
  for (const wallet of walletIds) await tx.$queryRaw`SELECT "id" FROM "Wallet" WHERE "id" = ${wallet.id} FOR UPDATE`;
  // Re-read after acquiring locks so concurrent credits never get overwritten.
  const wallets = await tx.wallet.findMany({ where: { userId: { in: [hold.customerId, hold.providerId] } } });
  const buyer = wallets.find(w => w.userId === hold.customerId)!;
  const seller = wallets.find(w => w.userId === hold.providerId)!;
  if (buyer.escrowUsd.lt(hold.amountUsd)) throw new ConflictException('Escrow balance mismatch');
  const buyerAvailable = outcome === 'REFUNDED' ? buyer.availableUsd.add(hold.amountUsd) : buyer.availableUsd;
  const buyerEscrow = buyer.escrowUsd.sub(hold.amountUsd);
  await tx.wallet.update({ where: { id: buyer.id }, data: { availableUsd: buyerAvailable, escrowUsd: buyerEscrow } });
  await tx.walletTransaction.create({ data: { walletId: buyer.id, type: outcome === 'REFUNDED' ? 'ESCROW_REFUND' : 'ESCROW_RELEASE', amountUsd: hold.amountUsd, availableAfter: buyerAvailable, escrowAfter: buyerEscrow, idempotencyKey: `escrow:${hold.id}:buyer:${outcome}`, referenceId: hold.requestId } });
  if (outcome === 'RELEASED') {
    const sellerAvailable = seller.availableUsd.add(hold.amountUsd);
    await tx.wallet.update({ where: { id: seller.id }, data: { availableUsd: sellerAvailable } });
    await tx.walletTransaction.create({ data: { walletId: seller.id, type: 'PROVIDER_CREDIT', amountUsd: hold.amountUsd, availableAfter: sellerAvailable, escrowAfter: seller.escrowUsd, idempotencyKey: `escrow:${hold.id}:provider:release`, referenceId: hold.requestId } });
  }
  await tx.escrowHold.update({ where: { id: hold.id }, data: { status: outcome, settledAt: new Date() } });
  return hold;
}
