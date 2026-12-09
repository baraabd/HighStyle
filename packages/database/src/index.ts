import { PrismaClient } from '@prisma/client';
export { PrismaClient, Prisma } from '@prisma/client';
export * from '@prisma/client';
export const prisma = new PrismaClient({ log: ['error', 'warn'] });
