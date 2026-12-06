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
    auth: { secret: 'isolated-material-entry-test-secret' },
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

test('documents its contract, sorts and filters existing materials, imports atomically with safe replay and exports filtered CSV', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const swagger = await (await admin.fetch('/swagger')).json();
  expect(swagger.paths['/api/materialEntry/export'].get).toBeDefined();
  expect(swagger.paths['/api/materialEntry/import'].post).toBeDefined();
  const category = (
    await (
      await admin.fetch(
        '/materialMaster/categories',
        mutation({ code: 'RAW', name: 'Raw', parentId: null }),
      )
    ).json()
  ).data;
  const input = (code: string, name = code, enabled = true) => ({
    ...blankMaterial,
    code,
    name,
    categoryId: category.id,
    unit: 'kg',
    enabled,
  });
  for (const data of [input('A', 'Zinc'), input('B', 'Aluminum', false)])
    expect(
      (await admin.fetch('/materialMaster/materials', mutation(data))).status,
    ).toBe(201);
  const sorted = await (
    await admin.fetch('/materialMaster/materials?sort=name&order=asc')
  ).json();
  expect(sorted.data.map((row: { code: string }) => row.code)).toEqual([
    'B',
    'A',
  ]);
  const filtered = await (
    await admin.fetch('/materialMaster/materials?enabled=false')
  ).json();
  expect(filtered.data.map((row: { code: string }) => row.code)).toEqual(['B']);
  const csv = toCsv(materialCsvColumns, [
    { ...input('C', '=formula,"\n中文'), categoryCode: 'RAW' },
  ]);
  const key = `${Date.now()}.${randomUUID()}`;
  const first = await admin.fetch(
    '/materialEntry/import',
    mutation({ csv }, 'POST', key),
  );
  expect(first.status).toBe(200);
  expect((await first.json()).data.count).toBe(1);
  const replay = await admin.fetch(
    '/materialEntry/import',
    mutation({ csv }, 'POST', key),
  );
  expect(replay.status).toBe(200);
  expect(replay.headers.get('Idempotency-Replayed')).toBe('true');
  expect(
    (await admin.fetch('/materialEntry/import', mutation({ csv }))).status,
  ).toBe(409);
  const partial = toCsv(materialCsvColumns, [
    { ...input('D'), categoryCode: 'RAW' },
    { ...input('A'), categoryCode: 'RAW' },
  ]);
  expect(
    (await admin.fetch('/materialEntry/import', mutation({ csv: partial })))
      .status,
  ).toBe(409);
  const list = await (await admin.fetch('/materialMaster/materials')).json();
  expect(list.meta.total).toBe(3);
  expect(list.data.some((row: { code: string }) => row.code === 'D')).toBe(
    false,
  );
  const exported = await admin.fetch(
    '/materialEntry/export?q=Zinc&sort=name&order=asc',
  );
  expect(exported.status).toBe(200);
  expect(exported.headers.get('content-type')).toContain('text/csv');
  expect(await exported.text()).toContain('A,Zinc,RAW');
  const all = await (await admin.fetch('/materialEntry/export')).text();
  expect(all).toContain("'=formula");
  expect(
    (
      await admin.fetch(
        '/materialEntry/import',
        mutation({ csv: 'code,name\nBAD,bad' }),
      )
    ).status,
  ).toBe(400);
});

test('denies unauthenticated and ordinary requests; opt-in viewer cannot create, import or export; scopes constrain exports and category targets', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  expect((await testApp.request('/materialEntry/export')).status).toBe(401);
  expect(
    (await testApp.request('/materialEntry/import', mutation({ csv: 'x' })))
      .status,
  ).toBe(401);
  const credentials = {
    username: 'entryviewer',
    name: 'Entry viewer',
    email: 'entryviewer@example.test',
    password: 'Isolated-entry-viewer-123!',
  };
  const created = await admin.fetch('/users', mutation(credentials));
  expect(created.status).toBe(201);
  const user = (await created.json()).data;
  const ordinary = await signIn(testApp, credentials);
  expect((await ordinary.fetch('/materialEntry/export')).status).toBe(403);
  expect(
    (await ordinary.fetch('/materialEntry/import', mutation({ csv: 'x' })))
      .status,
  ).toBe(403);
  expect(
    (
      await admin.fetch(
        `/users/${user.id}/roleScopes/app`,
        mutation({ value: ['member', 'material-entry-viewer'] }, 'PUT'),
      )
    ).status,
  ).toBe(200);
  expect((await ordinary.fetch('/materialMaster/materials')).status).toBe(200);
  expect((await ordinary.fetch('/materialEntry/export')).status).toBe(403);
  expect(
    (await ordinary.fetch('/materialEntry/import', mutation({ csv: 'x' })))
      .status,
  ).toBe(403);
  expect(
    (
      await ordinary.fetch(
        '/materialMaster/materials',
        mutation({
          ...blankMaterial,
          code: 'NO',
          name: 'Denied',
          categoryId: randomUUID(),
          unit: 'kg',
        }),
      )
    ).status,
  ).toBe(403);
  const categories = [];
  const rows = [];
  for (const code of ['VISIBLE', 'HIDDEN']) {
    const category = (
      await (
        await admin.fetch(
          '/materialMaster/categories',
          mutation({ code, name: code, parentId: null }),
        )
      ).json()
    ).data;
    categories.push(category);
    rows.push(
      (
        await (
          await admin.fetch(
            '/materialMaster/materials',
            mutation({
              ...blankMaterial,
              code,
              name: code,
              unit: 'kg',
              categoryId: category.id,
            }),
          )
        ).json()
      ).data,
    );
  }
  const selected = (id: string) => ({ type: 'records', ids: [id] });
  const role = {
    key: 'entry-scoped',
    grants: [
      {
        resource: { type: 'composite', id: 'masterData.categories' },
        actions: [
          {
            action: 'view',
            policy: {
              type: 'composite',
              scopes: { categories: selected(categories[0].id) },
            },
          },
        ],
      },
      {
        resource: { type: 'composite', id: 'masterData.materials' },
        actions: [
          {
            action: 'export',
            policy: {
              type: 'composite',
              scopes: {
                materials: selected(rows[0].id),
                categories: selected(categories[0].id),
              },
            },
          },
          {
            action: 'import',
            policy: {
              type: 'composite',
              scopes: {
                materials: 'allRecords',
                categories: selected(categories[0].id),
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
  expect(
    (
      await admin.fetch(
        `/users/${user.id}/roleScopes/app`,
        mutation({ value: ['member', role.key] }, 'PUT'),
      )
    ).status,
  ).toBe(200);
  const exported = await ordinary.fetch('/materialEntry/export');
  expect(exported.status).toBe(200);
  const text = await exported.text();
  expect(text).toContain('VISIBLE');
  expect(text).not.toContain('HIDDEN');
  const hidden = toCsv(materialCsvColumns, [
    {
      ...blankMaterial,
      code: 'BAD',
      name: 'Bad target',
      unit: 'kg',
      categoryCode: 'HIDDEN',
    },
  ]);
  expect(
    (await ordinary.fetch('/materialEntry/import', mutation({ csv: hidden })))
      .status,
  ).toBe(400);
  const visible = toCsv(materialCsvColumns, [
    {
      ...blankMaterial,
      code: 'OK',
      name: 'Good target',
      unit: 'kg',
      categoryCode: 'VISIBLE',
    },
  ]);
  expect(
    (await ordinary.fetch('/materialEntry/import', mutation({ csv: visible })))
      .status,
  ).toBe(200);
});
