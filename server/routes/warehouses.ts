import type { Application } from '@nocobase/app-server/application';
import {
  authenticationToken,
  type AuthEnv,
} from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationEnv,
} from '@nocobase/app-plugin-authorization/server';
import {
  apiValidator,
  apiErrorResponses,
  dataResponse,
  listResponse,
  defineApiRoutes,
  describeRoute,
  executeIdempotentMutation,
} from '@nocobase/app-server/router';
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import {
  warehouseInputSchema,
  warehouseEditSchema,
  warehouseMoveSchema,
  warehouseNodeSchema,
  warehouseEventSchema,
} from '../../shared/warehouses.js';
import { WarehouseService, publicWarehouse } from '../warehouses/service.js';
const id = z.object({ id: z.string().uuid() });
const header = z.object({ 'idempotency-key': z.string().min(1) });
const deleted = z.object({ id: z.string().uuid(), deleted: z.boolean() });
const describe = (
  operationId: string,
  schema: z.ZodType,
  list = false,
  created = false,
) =>
  describeRoute({
    operationId,
    summary: operationId,
    tags: ['Warehouses'],
    responses: {
      [created ? 201 : 200]: list ? listResponse(schema) : dataResponse(schema),
      ...apiErrorResponses,
      409: {
        description: 'Duplicate code, child protection, or stale version.',
      },
    },
  });
type Env = AuthEnv & AuthorizationEnv;
export default defineApiRoutes((app: Application) => {
  const connection = app.container.resolve(databaseManagerToken).connection();
  const authorization = app.container.resolve(authorizationToken);
  const auth = app.container.resolve(authenticationToken);
  const service = new WarehouseService(connection, authorization);
  const router = new Hono<Env>();
  router.use(
    '*',
    auth.required(),
    authorization.middleware(),
    bodyLimit({ maxSize: 32 * 1024 }),
  );
  const actor = (c: Context<Env>) => ({
    id: c.get('auth')!.user.id,
    name: c.get('auth')!.user.name ?? '',
  });
  async function write<T>(
    c: Context<Env>,
    key: string,
    action: string,
    targetId: string,
    input: unknown,
    execute: (tx: DatabaseConnection) => Promise<T>,
  ) {
    const result = await executeIdempotentMutation({
      connection,
      key,
      principal: `${app.appName}:${actor(c).id}`,
      operation: `warehouses/${action === 'create' ? 'new' : targetId}/${action}`,
      input,
      authorize: async () => {
        await service.repository(c.get('authz'), action);
      },
      authorizeReplay: async () => {
        await service.one(
          c.get('authz'),
          targetId,
          action,
          connection,
          action === 'delete',
        );
      },
      execute,
    });
    if (result.replayed) c.header('Idempotency-Replayed', 'true');
    return c.json({ data: result.data }, action === 'create' ? 201 : 200);
  }
  router.get(
    '/',
    describe('listWarehouseNodes', warehouseNodeSchema, true),
    async (c) => c.json({ data: await service.list(c.get('authz')) }),
  );
  router.get(
    '/:id',
    describe('getWarehouseNode', warehouseNodeSchema),
    apiValidator('param', id),
    async (c) =>
      c.json({
        data: publicWarehouse(
          await service.one(c.get('authz'), c.req.valid('param').id),
        ),
      }),
  );
  router.get(
    '/:id/history',
    describe('listWarehouseHistory', warehouseEventSchema, true),
    apiValidator('param', id),
    apiValidator(
      'query',
      z.object({
        page: z.coerce.number().int().min(1).default(1),
        pageSize: z.coerce.number().int().min(1).max(100).default(20),
      }),
    ),
    async (c) =>
      c.json(
        await service.history(
          c.get('authz'),
          c.req.valid('param').id,
          c.req.valid('query').page,
          c.req.valid('query').pageSize,
        ),
      ),
  );
  router.post(
    '/',
    describe('createWarehouseNode', warehouseNodeSchema, false, true),
    apiValidator('header', header),
    apiValidator('json', warehouseInputSchema),
    async (c) => {
      const key = c.req.valid('header')['idempotency-key'];
      const targetId = key.slice(14);
      return write(c, key, 'create', targetId, c.req.valid('json'), (tx) =>
        service.create(
          c.get('authz'),
          c.req.valid('json'),
          actor(c),
          targetId,
          tx,
        ),
      );
    },
  );
  router.patch(
    '/:id',
    describe('editWarehouseNode', warehouseNodeSchema),
    apiValidator('param', id),
    apiValidator('header', header),
    apiValidator('json', warehouseEditSchema),
    async (c) =>
      write(
        c,
        c.req.valid('header')['idempotency-key'],
        'edit',
        c.req.valid('param').id,
        c.req.valid('json'),
        (tx) =>
          service.edit(
            c.get('authz'),
            c.req.valid('param').id,
            c.req.valid('json'),
            actor(c),
            tx,
          ),
      ),
  );
  router.post(
    '/:id/move',
    describe('moveWarehouseNode', warehouseNodeSchema),
    apiValidator('param', id),
    apiValidator('header', header),
    apiValidator('json', warehouseMoveSchema),
    async (c) =>
      write(
        c,
        c.req.valid('header')['idempotency-key'],
        'move',
        c.req.valid('param').id,
        c.req.valid('json'),
        (tx) =>
          service.move(
            c.get('authz'),
            c.req.valid('param').id,
            c.req.valid('json'),
            actor(c),
            tx,
          ),
      ),
  );
  router.delete(
    '/:id',
    describe('deleteWarehouseNode', deleted),
    apiValidator('param', id),
    apiValidator('header', header),
    apiValidator(
      'json',
      z.strictObject({ expectedVersion: z.number().int().min(1) }),
    ),
    async (c) =>
      write(
        c,
        c.req.valid('header')['idempotency-key'],
        'delete',
        c.req.valid('param').id,
        c.req.valid('json'),
        (tx) =>
          service.remove(
            c.get('authz'),
            c.req.valid('param').id,
            c.req.valid('json').expectedVersion,
            actor(c),
            tx,
          ),
      ),
  );
  return new Hono().route('/warehouseNodes', router);
});
