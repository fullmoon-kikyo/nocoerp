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
import { databaseManagerToken } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import {
  unitInputSchema,
  unitEditSchema,
  unitSchema,
} from '../../shared/material-units.js';
import { MaterialMasterDataService } from '../material-master-data/service.js';
import { MaterialUnitService } from '../material-master-data/units-service.js';

const id = z.object({ id: z.string().uuid() });
const header = z.object({ 'idempotency-key': z.string().min(1) });
const describe = (operationId: string, list = false, created = false) =>
  describeRoute({
    operationId,
    summary: operationId,
    tags: ['Material units'],
    responses: {
      [created ? 201 : 200]: list
        ? listResponse(unitSchema)
        : dataResponse(unitSchema),
      ...apiErrorResponses,
      409: { description: 'Duplicate code or stale record version.' },
    },
  });
type Env = AuthEnv & AuthorizationEnv;
export default defineApiRoutes((app: Application) => {
  const connection = app.container.resolve(databaseManagerToken).connection();
  const auth = app.container.resolve(authenticationToken);
  const authorization = app.container.resolve(authorizationToken);
  const service = new MaterialUnitService(
    new MaterialMasterDataService(connection, authorization),
  );
  const router = new Hono<Env>();
  router.use(
    '*',
    auth.required(),
    authorization.middleware(),
    bodyLimit({ maxSize: 32 * 1024 }),
  );
  async function write(
    c: Context<Env>,
    operation: string,
    input: unknown,
    targetId: string,
    action: 'create' | 'edit',
    execute: Parameters<typeof executeIdempotentMutation>[0]['execute'],
  ) {
    const result = await executeIdempotentMutation({
      connection,
      key: c.req.header('idempotency-key')!,
      principal: `${app.appName}:${c.get('auth')!.user.id}`,
      operation,
      input,
      authorize: async () => {
        await service.repository(c.get('authz'), action);
      },
      authorizeReplay: async () => {
        await service.one(c.get('authz'), targetId, action);
      },
      execute,
    });
    if (result.replayed) c.header('Idempotency-Replayed', 'true');
    return c.json({ data: result.data }, action === 'create' ? 201 : 200);
  }
  router.get(
    '/',
    describe('listMaterialUnits', true),
    apiValidator(
      'query',
      z.object({
        q: z.string().trim().max(200).default(''),
        enabled: z.enum(['true', 'false']).optional(),
        page: z.coerce.number().int().min(1).default(1),
        pageSize: z.coerce.number().int().min(1).max(100).default(20),
      }),
    ),
    async (c) =>
      c.json(await service.list(c.get('authz'), c.req.valid('query'))),
  );
  router.get(
    '/:id',
    describe('getMaterialUnit'),
    apiValidator('param', id),
    async (c) =>
      c.json({
        data: await service.one(c.get('authz'), c.req.valid('param').id),
      }),
  );
  router.post(
    '/',
    describe('createMaterialUnit', false, true),
    apiValidator('header', header),
    apiValidator('json', unitInputSchema),
    async (c) => {
      const key = c.req.valid('header')['idempotency-key'];
      const targetId = key.slice(14);
      return write(
        c,
        'material-units/create',
        c.req.valid('json'),
        targetId,
        'create',
        (tx) =>
          service.save(
            c.get('authz'),
            c.req.valid('json'),
            c.get('auth')!.user.id,
            targetId,
            tx,
          ),
      );
    },
  );
  router.patch(
    '/:id',
    describe('editMaterialUnit'),
    apiValidator('param', id),
    apiValidator('header', header),
    apiValidator('json', unitEditSchema),
    async (c) => {
      const { expectedVersion, ...input } = c.req.valid('json');
      return write(
        c,
        `material-units/${c.req.valid('param').id}/edit`,
        c.req.valid('json'),
        c.req.valid('param').id,
        'edit',
        (tx) =>
          service.save(
            c.get('authz'),
            input,
            c.get('auth')!.user.id,
            c.req.valid('param').id,
            tx,
            expectedVersion,
          ),
      );
    },
  );
  return new Hono().route('/materialUnits', router);
});
