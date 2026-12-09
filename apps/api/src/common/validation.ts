import { BadRequestException } from '@nestjs/common';
import { ZodSchema, ZodError } from 'zod';
export function parse<T>(schema: ZodSchema<T>, data: unknown): T {
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new BadRequestException({ message: 'بيانات غير صالحة', errors: (parsed.error as ZodError).issues.map(i => ({ path: i.path.join('.'), message: i.message })) });
  return parsed.data;
}
export function decimal(value: string | number) { return Number(value).toFixed(2); }
