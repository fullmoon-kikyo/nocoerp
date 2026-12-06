import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { createStandaloneServer } from '../../server/standalone.js';
const test = createAppTest({
  createServer: createStandaloneServer,
  connections: ['main'],
  config: {
    logging: { enabled: false },
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'isolated-warehouse-management-test-secret' },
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
const node = (code: string, parentId: string | null = null) => ({
  code,
  name: code,
  kind: parentId ? 'location' : 'warehouse',
  parentId,
  address: '',
  description: '',
  enabled: true,
});
const details = (record: Record<string, unknown>, changes = {}) => ({
  name: record.name,
  address: record.address,
  description: record.description,
  enabled: record.enabled,
  expectedVersion: record.version,
  ...changes,
});

test('documents routes and persists a hierarchical warehouse, safe retries, immutable codes, edit conflicts and deletion history', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const schema = await (await admin.fetch('/swagger')).json();
  expect(
    schema.paths['/api/warehouseNodes'].post.responses['201'],
  ).toBeDefined();
  expect(schema.paths['/api/warehouseNodes/{id}/move'].post).toBeDefined();
  const key = `${Date.now()}.${randomUUID()}`;
  const response = await admin.fetch(
    '/warehouseNodes',
    mutation(node('WH-A'), 'POST', key),
  );
  if (response.status !== 201) throw new Error(await response.text());
  expect(response.status).toBe(201);
  const root = (await response.json()).data;
  const replay = await admin.fetch(
    '/warehouseNodes',
    mutation(node('WH-A'), 'POST', key),
  );
  expect(replay.status).toBe(201);
  expect(replay.headers.get('Idempotency-Replayed')).toBe('true');
  expect((await replay.json()).data.id).toBe(root.id);
  const competing = await Promise.all([
    admin.fetch('/warehouseNodes', mutation(node('RACE'))),
    admin.fetch('/warehouseNodes', mutation(node('RACE'))),
  ]);
  expect(competing.map((item) => item.status).sort()).toEqual([201, 409]);
  const childResponse = await admin.fetch(
    '/warehouseNodes',
    mutation(node('A-01', root.id)),
  );
  expect(childResponse.status).toBe(201);
  const child = (await childResponse.json()).data;
  expect(
    (
      await admin.fetch(
        `/warehouseNodes/${root.id}`,
        mutation({ expectedVersion: root.version }, 'DELETE'),
      )
    ).status,
  ).toBe(409);
  const edited = await admin.fetch(
    `/warehouseNodes/${child.id}`,
    mutation(details(child, { name: 'Shelf A' }), 'PATCH'),
  );
  expect(edited.status).toBe(200);
  const changed = (await edited.json()).data;
  expect(changed.version).toBe(2);
  expect(
    (
      await admin.fetch(
        `/warehouseNodes/${child.id}`,
        mutation(details(child), 'PATCH'),
      )
    ).status,
  ).toBe(409);
  expect(
    (
      await admin.fetch(
        `/warehouseNodes/${child.id}`,
        mutation({ ...details(changed), code: 'FORGED' }, 'PATCH'),
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await (await admin.fetch(`/warehouseNodes/${child.id}/history`)).json()
    ).data.map((entry: { kind: string }) => entry.kind),
  ).toContain('updated');
  const deleteKey = `${Date.now()}.${randomUUID()}`;
  expect(
    (
      await admin.fetch(
        `/warehouseNodes/${child.id}`,
        mutation({ expectedVersion: changed.version }, 'DELETE', deleteKey),
      )
    ).status,
  ).toBe(200);
  const deleteReplay = await admin.fetch(
    `/warehouseNodes/${child.id}`,
    mutation({ expectedVersion: changed.version }, 'DELETE', deleteKey),
  );
  expect(deleteReplay.status).toBe(200);
  expect(deleteReplay.headers.get('Idempotency-Replayed')).toBe('true');
  expect((await admin.fetch(`/warehouseNodes/${child.id}`)).status).toBe(404);
  expect(
    (await (await admin.fetch('/warehouseNodes')).json()).data.some(
      (row: { id: string }) => row.id === child.id,
    ),
  ).toBe(false);
  expect(
    (await admin.fetch('/warehouseNodes', mutation(node('A-01', root.id))))
      .status,
  ).toBe(409);
});

test('enforces warehouse roots, cycle checks, enabled ancestry and ordered moves, with atomic rollback', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const create = async (code: string, parentId: string | null = null) => {
    const response = await admin.fetch(
      '/warehouseNodes',
      mutation(node(code, parentId)),
    );
    expect(response.status).toBe(201);
    return (await response.json()).data;
  };
  const root = await create('WH-B');
  const first = await create('B-01', root.id);
  const second = await create('B-02', root.id);
  const grandchild = await create('B-01-01', first.id);
  expect(
    (
      await admin.fetch(
        '/warehouseNodes',
        mutation({ ...node('BAD-ROOT'), kind: 'location' }),
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await admin.fetch(
        '/warehouseNodes',
        mutation({ ...node('BAD-WH', root.id), kind: 'warehouse' }),
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await admin.fetch(
        `/warehouseNodes/${root.id}`,
        mutation(details(root, { enabled: false }), 'PATCH'),
      )
    ).status,
  ).toBe(409);
  expect(
    (
      await admin.fetch(
        `/warehouseNodes/${first.id}/move`,
        mutation({
          parentId: grandchild.id,
          index: 0,
          expectedVersion: first.version,
        }),
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await admin.fetch(
        `/warehouseNodes/${root.id}/move`,
        mutation({
          parentId: second.id,
          index: 0,
          expectedVersion: root.version,
        }),
      )
    ).status,
  ).toBe(400);
  const moved = await admin.fetch(
    `/warehouseNodes/${second.id}/move`,
    mutation({ parentId: root.id, index: 0, expectedVersion: second.version }),
  );
  expect(moved.status).toBe(200);
  const current = (await (await admin.fetch('/warehouseNodes')).json()).data;
  expect(
    current
      .filter((row: { parentId: string }) => row.parentId === root.id)
      .map((row: { code: string }) => row.code),
  ).toEqual(['B-02', 'B-01']);
  expect(
    (
      await admin.fetch(
        `/warehouseNodes/${second.id}/move`,
        mutation({
          parentId: root.id,
          index: 1,
          expectedVersion: second.version,
        }),
      )
    ).status,
  ).toBe(409);
  for (const row of [grandchild, first, second, root]) {
    const latest = (
      await (await admin.fetch(`/warehouseNodes/${row.id}`)).json()
    ).data;
    expect(
      (
        await admin.fetch(
          `/warehouseNodes/${row.id}`,
          mutation(details(latest, { enabled: false }), 'PATCH'),
        )
      ).status,
    ).toBe(200);
  }
  const currentGrandchild = (
    await (await admin.fetch(`/warehouseNodes/${grandchild.id}`)).json()
  ).data;
  expect(
    (
      await admin.fetch(
        `/warehouseNodes/${grandchild.id}`,
        mutation(details(currentGrandchild, { enabled: true }), 'PATCH'),
      )
    ).status,
  ).toBe(400);
  expect(
    (await admin.fetch('/warehouseNodes', mutation(node('B-BLOCKED', root.id))))
      .status,
  ).toBe(400);
});

test('ordinary roles are opt-in, page-only grants authorize no API, scoped moves cannot affect hidden parents, siblings or descendants', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  expect((await testApp.request('/warehouseNodes')).status).toBe(401);
  const credentials = {
    username: 'warehouseoperator',
    name: 'Warehouse operator',
    email: 'warehouseoperator@example.test',
    password: 'Isolated-warehouse-operator-123!',
  };
  const created = await admin.fetch('/users', mutation(credentials));
  expect(created.status).toBe(201);
  const user = (await created.json()).data;
  const ordinary = await signIn(testApp, credentials);
  expect((await ordinary.fetch('/warehouseNodes')).status).toBe(403);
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
  await assign(['warehouse-viewer']);
  expect((await ordinary.fetch('/warehouseNodes')).status).toBe(200);
  expect(
    (await ordinary.fetch('/warehouseNodes', mutation(node('NO-WRITE'))))
      .status,
  ).toBe(403);
  await assign(['warehouse-manager']);
  const rootResponse = await ordinary.fetch(
    '/warehouseNodes',
    mutation(node('SCOPE-WH')),
  );
  expect(rootResponse.status).toBe(201);
  const root = (await rootResponse.json()).data;
  const first = (
    await (
      await ordinary.fetch(
        '/warehouseNodes',
        mutation(node('SCOPE-1', root.id)),
      )
    ).json()
  ).data;
  const other = (
    await (
      await ordinary.fetch(
        '/warehouseNodes',
        mutation(node('SCOPE-2', root.id)),
      )
    ).json()
  ).data;
  const hiddenChild = (
    await (
      await ordinary.fetch(
        '/warehouseNodes',
        mutation(node('SCOPE-HIDDEN', first.id)),
      )
    ).json()
  ).data;
  const role = {
    key: 'warehouse-scoped',
    grants: [
      {
        resource: { type: 'page', id: 'materials.warehouses' },
        actions: [{ action: 'access' }],
      },
      {
        resource: { type: 'composite', id: 'masterData.warehouses' },
        actions: ['view', 'move', 'delete'].map((action) => ({
          action,
          policy: {
            type: 'composite',
            scopes: { nodes: { type: 'records', ids: [root.id, first.id] } },
          },
        })),
      },
    ],
  };
  expect(
    (await admin.fetch('/authorization/permissionSets', mutation(role))).status,
  ).toBe(201);
  await assign([role.key]);
  expect((await ordinary.fetch(`/warehouseNodes/${other.id}`)).status).toBe(
    404,
  );
  expect(
    (await ordinary.fetch(`/warehouseNodes/${hiddenChild.id}/history`)).status,
  ).toBe(404);
  const badMove = await ordinary.fetch(
    `/warehouseNodes/${first.id}/move`,
    mutation({ parentId: root.id, index: 1, expectedVersion: first.version }),
  );
  expect([403, 404]).toContain(badMove.status);
  expect(
    (
      await ordinary.fetch(
        `/warehouseNodes/${first.id}`,
        mutation({ expectedVersion: first.version }, 'DELETE'),
      )
    ).status,
  ).toBe(409);
  const retained = (
    await (await admin.fetch(`/warehouseNodes/${first.id}`)).json()
  ).data;
  expect(retained.version).toBe(first.version);
  expect(retained.sortOrder).toBe(first.sortOrder);
  // Once the hidden descendant is removed, a reorder still cannot update a hidden sibling.
  expect(
    (
      await admin.fetch(
        `/warehouseNodes/${hiddenChild.id}`,
        mutation({ expectedVersion: hiddenChild.version }, 'DELETE'),
      )
    ).status,
  ).toBe(200);
  const siblingMove = await ordinary.fetch(
    `/warehouseNodes/${first.id}/move`,
    mutation({ parentId: root.id, index: 1, expectedVersion: first.version }),
  );
  expect(siblingMove.status).toBe(403);
  expect(
    (await (await admin.fetch(`/warehouseNodes/${other.id}`)).json()).data
      .version,
  ).toBe(other.version);
  const removalKey = `${Date.now()}.${randomUUID()}`;
  expect(
    (
      await ordinary.fetch(
        `/warehouseNodes/${first.id}`,
        mutation({ expectedVersion: first.version }, 'DELETE', removalKey),
      )
    ).status,
  ).toBe(200);
  const pageOnly = { key: 'warehouse-page-only', grants: [role.grants[0]] };
  expect(
    (await admin.fetch('/authorization/permissionSets', mutation(pageOnly)))
      .status,
  ).toBe(201);
  await assign([pageOnly.key]);
  expect((await ordinary.fetch('/warehouseNodes')).status).toBe(403);
  // A receipt must not restore delete access after the granting role is revoked.
  expect(
    (
      await ordinary.fetch(
        `/warehouseNodes/${first.id}`,
        mutation({ expectedVersion: first.version }, 'DELETE', removalKey),
      )
    ).status,
  ).toBe(403);
});
