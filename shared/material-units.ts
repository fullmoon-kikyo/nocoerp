import { z } from 'zod';
export const unitDetailsSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  symbol: z.string().trim().min(1).max(32),
  description: z.string().trim().max(2000),
  enabled: z.boolean(),
});
export const unitInputSchema = unitDetailsSchema.extend({
  code: z.string().trim().min(1).max(32),
});
export const unitEditSchema = unitDetailsSchema.extend({
  expectedVersion: z.number().int().min(1),
});
export const unitSchema = unitInputSchema.extend({
  id: z.string().uuid(),
  version: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
  createdById: z.string(),
  updatedById: z.string(),
});
export const unitOptionSchema = unitSchema.pick({
  id: true,
  code: true,
  name: true,
  symbol: true,
  enabled: true,
});
export type MaterialUnit = z.infer<typeof unitSchema>;
export type UnitInput = z.infer<typeof unitInputSchema>;
export type UnitOption = z.infer<typeof unitOptionSchema>;
