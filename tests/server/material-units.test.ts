import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { createStandaloneServer } from '../../server/standalone.js';
import { blankMaterial } from '../../shared/material-master-data.js';
import { toCsv } from '../../server/material-master-data/category-csv.js';
import { materialCsvColumns } from '../../server/material-master-data/material-csv.js';
const test = createAppTest({
  createServer: createStandaloneServer,
  connections: ['main'],
  config: {
    logging: { enabled: false },
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'isolated-unit-management-test-secret' },
  },
});
const mutation = (
  body: unknown,
  method = 'POST',
  key = `${Date.now()}.${randomUUID()}`,
): RequestInit => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': key,
  },
  body: JSON.stringify(body),
});
const unitInput = {
  code: 'BOX',
  name: 'Box',
  symbol: 'box',
  description: 'Packaging',
  enabled: true,
};

test('unit CRUD has a documented contract, unique immutable codes, safe retries, version checks and filtered pagination', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const document = await (await admin.fetch('/swagger')).json();
  expect(
    document.paths['/api/materialUnits'].post.responses['201'],
  ).toBeDefined();
  expect(document.paths['/api/materialMaster/units'].get).toBeDefined();
  const key = `${Date.now()}.${randomUUID()}`;
  const first = await admin.fetch(
    '/materialUnits',
    mutation(unitInput, 'POST', key),
  );
  expect(first.status).toBe(201);
  const row = (await first.json()).data;
  const replay = await admin.fetch(
    '/materialUnits',
    mutation(unitInput, 'POST', key),
  );
  expect(replay.status).toBe(201);
  expect(replay.headers.get('Idempotency-Replayed')).toBe('true');
  expect((await replay.json()).data.id).toBe(row.id);
  expect(
    (await admin.fetch('/materialUnits', mutation(unitInput))).status,
  ).toBe(409);
  const race = await Promise.all([
    admin.fetch('/materialUnits', mutation({ ...unitInput, code: 'RACE' })),
    admin.fetch('/materialUnits', mutation({ ...unitInput, code: 'RACE' })),
  ]);
  expect(race.map((response) => response.status).sort()).toEqual([201, 409]);
  const { code: _code, ...details } = unitInput;
  expect(
    (
      await admin.fetch(
        `/materialUnits/${row.id}`,
        mutation({ ...details, name: 'Carton', expectedVersion: 1 }, 'PATCH'),
      )
    ).status,
  ).toBe(200);
  expect(
    (
      await admin.fetch(
        `/materialUnits/${row.id}`,
        mutation({ ...details, name: 'Stale', expectedVersion: 1 }, 'PATCH'),
      )
    ).status,
  ).toBe(409);
  expect(
    (
      await admin.fetch(
        `/materialUnits/${row.id}`,
        mutation(
          { ...unitInput, code: 'CHANGED', expectedVersion: 2 },
          'PATCH',
        ),
      )
    ).status,
  ).toBe(400);
  expect(
    (await (await admin.fetch('/materialUnits?q=Carton&pageSize=10')).json())
      .data,
  ).toMatchObject([{ code: 'BOX', name: 'Carton', version: 2 }]);
  expect(
    (await (await admin.fetch('/materialUnits?enabled=false')).json()).meta
      .total,
  ).toBe(0);
});

test('material assignments and atomic CSV imports reject unknown/disabled units while existing references remain editable', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const unit = (
    await (
      await admin.fetch(
        '/materialUnits',
        mutation({ ...unitInput, code: 'BATCH' }),
      )
    ).json()
  ).data;
  const category = (
    await (
      await admin.fetch(
        '/materialMaster/categories',
        mutation({ code: 'RAW', name: 'Raw', parentId: null }),
      )
    ).json()
  ).data;
  const input = {
    ...blankMaterial,
    code: 'OLD',
    name: 'Existing material',
    unit: 'BATCH',
    categoryId: category.id,
  };
  const materialResponse = await admin.fetch(
    '/materialMaster/materials',
    mutation(input),
  );
  expect(materialResponse.status).toBe(201);
  const material = (await materialResponse.json()).data;
  const { code: _code, ...details } = unitInput;
  expect(
    (
      await admin.fetch(
        `/materialUnits/${unit.id}`,
        mutation({ ...details, enabled: false, expectedVersion: 1 }, 'PATCH'),
      )
    ).status,
  ).toBe(200);
  const disabled = await admin.fetch(
    '/materialMaster/materials',
    mutation({ ...input, code: 'NEW' }),
  );
  expect(disabled.status).toBe(400);
  expect((await disabled.json()).error.reason).toBe('UNIT_DISABLED');
  expect(
    (
      await admin.fetch(
        '/materialMaster/materials',
        mutation({ ...input, code: 'UNKNOWN', unit: 'UNKNOWN' }),
      )
    ).status,
  ).toBe(404);
  expect(
    (
      await admin.fetch(
        `/materialMaster/materials/${material.id}`,
        mutation(
          { ...input, name: 'Still editable', expectedVersion: 1 },
          'PATCH',
        ),
      )
    ).status,
  ).toBe(200);
  const options = await (
    await admin.fetch('/materialMaster/units?operation=create')
  ).json();
  expect(
    options.data.find((row: { code: string }) => row.code === 'BATCH').enabled,
  ).toBe(false);
  const csv = toCsv(materialCsvColumns, [
    { ...input, code: 'IMPORT-GOOD', unit: 'kg', categoryCode: 'RAW' },
    { ...input, code: 'IMPORT-BAD', categoryCode: 'RAW' },
  ]);
  expect(
    (await admin.fetch('/materialEntry/import', mutation({ csv }))).status,
  ).toBe(400);
  const list = await (await admin.fetch('/materialMaster/materials')).json();
  expect(list.meta.total).toBe(1);
  expect(
    (
      await admin.fetch(
        `/materialUnits/${unit.id}`,
        mutation({ ...details, enabled: true, expectedVersion: 2 }, 'PATCH'),
      )
    ).status,
  ).toBe(200);
  expect(
    (
      await admin.fetch(
        '/materialMaster/materials',
        mutation({ ...input, code: 'REENABLED' }),
      )
    ).status,
  ).toBe(201);
});

test('unit roles are opt-in, viewers cannot write, material users only see reference metadata, and explicit unit scopes constrain assignments', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  expect((await testApp.request('/materialUnits')).status).toBe(401);
  const credentials = {
    username: 'unitviewer',
    name: 'Unit viewer',
    email: 'unitviewer@example.test',
    password: 'Isolated-unit-viewer-123!',
  };
  const created = await admin.fetch('/users', mutation(credentials));
  expect(created.status).toBe(201);
  const user = (await created.json()).data;
  const ordinary = await signIn(testApp, credentials);
  expect((await ordinary.fetch('/materialUnits')).status).toBe(403);
  expect((await ordinary.fetch('/materialMaster/units')).status).toBe(403);
  const assign = async (roles: string[]) => {
    expect(
      (
        await admin.fetch(
          `/users/${user.id}/roleScopes/app`,
          mutation({ value: ['member', ...roles] }, 'PUT'),
        )
      ).status,
    ).toBe(200);
  };
  await assign(['unit-viewer']);
  expect((await ordinary.fetch('/materialUnits')).status).toBe(200);
  expect(
    (await ordinary.fetch('/materialUnits', mutation(unitInput))).status,
  ).toBe(403);
  const kg = (
    await (await ordinary.fetch('/materialUnits?q=kg')).json()
  ).data.find((row: { code: string }) => row.code === 'kg');
  expect(
    (
      await ordinary.fetch(
        `/materialUnits/${kg.id}`,
        mutation(
          {
            name: 'Forbidden',
            symbol: 'kg',
            description: '',
            enabled: false,
            expectedVersion: kg.version,
          },
          'PATCH',
        ),
      )
    ).status,
  ).toBe(403);
  await assign(['unit-manager']);
  const managed = await ordinary.fetch(
    '/materialUnits',
    mutation({ ...unitInput, code: 'TRAY' }),
  );
  expect(managed.status).toBe(201);
  const managedUnit = (await managed.json()).data;
  expect(
    (
      await ordinary.fetch(
        `/materialUnits/${managedUnit.id}`,
        mutation(
          {
            name: 'Tray',
            symbol: 'tray',
            description: '',
            enabled: false,
            expectedVersion: managedUnit.version,
          },
          'PATCH',
        ),
      )
    ).status,
  ).toBe(200);
  await assign(['material-manager']);
  const lookup = await ordinary.fetch('/materialMaster/units?operation=create');
  expect(lookup.status).toBe(200);
  const lookupData = (await lookup.json()).data;
  expect(lookupData.length).toBeGreaterThan(0);
  expect(lookupData[0]).not.toHaveProperty('createdById');
  expect((await ordinary.fetch('/materialUnits')).status).toBe(403);
  expect(
    (await ordinary.fetch('/materialUnits', mutation(unitInput))).status,
  ).toBe(403);
  const category = (
    await (
      await admin.fetch(
        '/materialMaster/categories',
        mutation({ code: 'SCOPED', name: 'Scoped', parentId: null }),
      )
    ).json()
  ).data;
  const role = {
    key: 'material-unit-scope',
    grants: [
      {
        resource: { type: 'composite', id: 'masterData.materials' },
        actions: [
          {
            action: 'create',
            policy: {
              type: 'composite',
              scopes: {
                materials: 'allRecords',
                categories: 'allRecords',
                units: { type: 'records', ids: [kg.id] },
              },
            },
          },
        ],
      },
    ],
  };
  expect(
    (await admin.fetch('/authorization/permissionSets', mutation(role))).status,
  ).toBe(201);
  await assign([role.key]);
  expect(
    (
      await (
        await ordinary.fetch('/materialMaster/units?operation=create')
      ).json()
    ).data.map((row: { code: string }) => row.code),
  ).toEqual(['kg']);
  const material = {
    ...blankMaterial,
    code: 'SCOPED',
    name: 'Scoped material',
    categoryId: category.id,
    unit: 'mm',
  };
  expect(
    (await ordinary.fetch('/materialMaster/materials', mutation(material)))
      .status,
  ).toBe(404);
  expect(
    (
      await ordinary.fetch(
        '/materialMaster/materials',
        mutation({ ...material, unit: 'kg' }),
      )
    ).status,
  ).toBe(201);
  await assign([]);
  expect(
    (await ordinary.fetch('/materialMaster/units?operation=create')).status,
  ).toBe(403);
});
