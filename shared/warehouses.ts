import { z } from 'zod';
export const warehouseDetailsSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  address: z.string().trim().max(300),
  description: z.string().trim().max(2000),
  enabled: z.boolean(),
});
export const warehouseInputSchema = warehouseDetailsSchema.extend({
  code: z.string().trim().min(1).max(64).regex(/^\S+$/),
  kind: z.enum(['warehouse', 'location']),
  parentId: z.string().uuid().nullable(),
});
export const warehouseEditSchema = warehouseDetailsSchema.extend({
  expectedVersion: z.number().int().min(1),
});
export const warehouseMoveSchema = z.strictObject({
  parentId: z.string().uuid().nullable(),
  index: z.number().int().min(0),
  expectedVersion: z.number().int().min(1),
});
export const warehouseNodeSchema = warehouseInputSchema.extend({
  id: z.string().uuid(),
  sortOrder: z.number().int(),
  version: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
  createdById: z.string(),
  updatedById: z.string(),
});
export const warehouseEventSchema = z.object({
  id: z.string().uuid(),
  nodeId: z.string().uuid(),
  kind: z.enum(['created', 'updated', 'moved', 'deleted']),
  actorId: z.string(),
  actorName: z.string(),
  createdAt: z.string(),
  changes: z.record(
    z.string(),
    z.object({ before: z.unknown(), after: z.unknown() }),
  ),
});
export type WarehouseNode = z.infer<typeof warehouseNodeSchema>;
export type WarehouseInput = z.infer<typeof warehouseInputSchema>;
export type WarehouseEvent = z.infer<typeof warehouseEventSchema>;
