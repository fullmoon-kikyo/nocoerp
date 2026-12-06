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
  defineApiRoutes,
  describeRoute,
  executeIdempotentMutation,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import {
  MaterialMasterDataService,
  rethrowMaterialConflict,
} from '../material-master-data/service.js';
import { MaterialCsvService } from '../material-master-data/material-csv.js';
import { materialCollection } from '../material-master-data/resources.js';

export default defineApiRoutes((app: Application) => {
  const connection = app.container.resolve(databaseManagerToken).connection();
  const authorization = app.container.resolve(authorizationToken);
  const auth = app.container.resolve(authenticationToken);
  const base = new MaterialMasterDataService(connection, authorization);
  const csv = new MaterialCsvService(base);
  const router = new Hono<AuthEnv & AuthorizationEnv>();
  router.use(
    '*',
    auth.required(),
    authorization.middleware(),
    bodyLimit({ maxSize: 1024 * 1024 }),
  );
  router.get(
    '/export',
    describeRoute({
      operationId: 'exportMaterials',
      summary: 'Export authorized materials as CSV',
      tags: ['Materials'],
      responses: {
        200: {
          description: 'UTF-8 CSV',
          content: { 'text/csv': { schema: { type: 'string' } } },
        },
        ...apiErrorResponses,
      },
    }),
    apiValidator(
      'query',
      z.object({
        q: z.string().trim().max(200).default(''),
        categoryId: z.string().uuid().optional(),
        enabled: z.enum(['true', 'false']).optional(),
        sort: z.enum(['code', 'name', 'updatedAt']).optional(),
        order: z.enum(['asc', 'desc']).optional(),
      }),
    ),
    async (c) =>
      c.body(
        await csv.export(c.get('authz'), {
          ...c.req.valid('query'),
          page: 1,
          pageSize: 20,
        }),
        200,
        {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="materials.csv"',
        },
      ),
  );
  router.post(
    '/import',
    describeRoute({
      operationId: 'importMaterials',
      summary: 'Atomically import new materials from CSV',
      tags: ['Materials'],
      responses: {
        200: dataResponse(
          z.object({ ids: z.array(z.string()), count: z.number() }),
        ),
        ...apiErrorResponses,
      },
    }),
    apiValidator('header', z.object({ 'idempotency-key': z.string().min(1) })),
    apiValidator(
      'json',
      z.strictObject({
        csv: z
          .string()
          .min(1)
          .max(512 * 1024)
          .refine((text) => Buffer.byteLength(text, 'utf8') <= 512 * 1024),
      }),
    ),
    async (c) => {
      const result = await executeIdempotentMutation<{
        ids: string[];
        count: number;
      }>({
        connection,
        key: c.req.valid('header')['idempotency-key'],
        principal: `${app.appName}:${c.get('auth')!.user.id}`,
        operation: 'materials/import',
        input: c.req.valid('json'),
        authorize: async () => {
          await base.repository(materialCollection, c.get('authz'), 'import');
        },
        authorizeReplay: (result) =>
          csv.authorizeReplay(c.get('authz'), result.ids),
        execute: (tx) =>
          csv.import(
            c.get('authz'),
            c.req.valid('json').csv,
            c.get('auth')!.user.id,
            tx,
          ),
      }).catch(rethrowMaterialConflict);
      if (result.replayed) c.header('Idempotency-Replayed', 'true');
      return c.json({ data: result.data });
    },
  );
  return new Hono().route('/materialEntry', router);
});
