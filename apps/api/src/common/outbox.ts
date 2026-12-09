import { Prisma } from '@prisma/client';
export function addEvent(tx: Prisma.TransactionClient, topic: string, aggregateId: string, recipients: string[], details: Record<string, unknown> = {}) {
  return tx.outboxEvent.create({ data: { topic, aggregateId, payload: { recipients: Array.from(new Set(recipients)), details } as Prisma.InputJsonValue } });
}
