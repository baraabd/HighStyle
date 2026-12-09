import { sealJSON, openJSON } from '@maison/domain';
import { MeasurementSchema } from '@maison/contracts';
import { Prisma } from '@prisma/client';
export const sealMeasurements=(value:unknown):Prisma.InputJsonValue=>sealJSON(MeasurementSchema.parse(value),process.env.MEASUREMENTS_KEY||'');
export const openMeasurements=(value:unknown)=>MeasurementSchema.parse(openJSON(value,process.env.MEASUREMENTS_KEY||''));
