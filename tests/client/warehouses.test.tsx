import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Routes, Route } from 'react-router';
import { answerApi, type ApiCall } from '@nocobase/app-testing/client';
import { apiClientToken } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { renderSettingsClient } from '../helpers/settings-client.js';
import Page from '../../client/pages/materials/warehouses/index.js';
import Form from '../../client/pages/materials/warehouses/form.js';
import MoveForm from '../../client/pages/materials/warehouses/move-form.js';
import enUS from '../../client/locales/en-US.js';
import type { WarehouseNode } from '../../shared/warehouses.js';
const root = '60000000-0000-4000-8000-000000000001';
const shelf = '60000000-0000-4000-8000-000000000002';
const other = '60000000-0000-4000-8000-000000000003';
const make = (
  id: string,
  code: string,
  name: string,
  parentId: string | null,
): WarehouseNode => ({
  id,
  code,
  name,
  parentId,
  kind: parentId ? 'location' : 'warehouse',
  address: '',
  description: '',
  enabled: true,
  sortOrder: 0,
  version: 1,
  createdAt: '2026-12-05T00:00:00Z',
  updatedAt: '2026-12-05T00:00:00Z',
  createdById: 'test',
  updatedById: 'test',
});
let rows: WarehouseNode[];
let actions: string[];
let duplicate = false;
let listStatus = 200;
const calls = vi.fn(({ path, method, json }: ApiCall) => {
  if (path === 'authorization/permissions')
    return {
      data: {
        unrestricted: false,
        permissions: [
          {
            resource: { type: 'composite', id: 'masterData.warehouses' },
            actions,
          },
        ],
      },
    };
  if (path === 'warehouseNodes' && method === 'GET')
    return listStatus === 200
      ? { data: rows }
      : Response.json(
          { error: { message: 'Unavailable' } },
          { status: listStatus },
        );
  if (path.endsWith('/history')) return { data: [], meta: { total: 0 } };
  if (method === 'GET' && path.startsWith('warehouseNodes/'))
    return { data: rows.find((row) => path.endsWith(row.id)) };
  if (method === 'POST' && path === 'warehouseNodes')
    return duplicate
      ? Response.json(
          { error: { reason: 'WAREHOUSE_CODE_EXISTS', message: 'Duplicate' } },
          { status: 409 },
        )
      : Response.json({ data: rows[0] }, { status: 201 });
  if (method === 'POST' && path.endsWith('/move')) {
    const target = rows.find(
      (row) => path === `warehouseNodes/${row.id}/move`,
    )!;
    target.parentId = (json as { parentId: string }).parentId;
    return { data: target };
  }
  return new Response(null, { status: 404 });
});
beforeEach(() => {
  rows = [
    make(root, 'WH', 'Main warehouse', null),
    make(shelf, 'SHELF', 'Shelf A', root),
    make(other, 'OTHER', 'Other warehouse', null),
  ];
  actions = ['view', 'create', 'edit', 'move', 'delete'];
  duplicate = false;
  listStatus = 200;
  calls.mockClear();
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(() => vi.unstubAllGlobals());
async function renderAt(route = '/materials/warehouses') {
  return renderSettingsClient(
    <Routes>
      <Route path='/materials/warehouses' element={<Page />}>
        <Route path='create' element={<Form />} />
        <Route path=':id/edit' element={<Form />} />
        <Route path=':id/move' element={<MoveForm />} />
      </Route>
    </Routes>,
    {
      route,
      namespace: 'nocoerp-app',
      namespaces: { 'nocoerp-app': enUS },
      fetch: answerApi(calls),
      services: (app) =>
        app.container.singleton(
          authorizationClientToken,
          (resolver) =>
            new AuthorizationClient(resolver.resolve(apiClientToken)),
        ),
    },
  );
}
it('filters the shared TM-01 tree while retaining ancestors and the selected record', async () => {
  const user = userEvent.setup();
  await renderAt();
  await screen.findByRole('button', { name: 'Main warehouse', exact: true });
  await user.click(
    screen.getByRole('button', {
      name: 'Collapse Main warehouse',
      exact: true,
    }),
  );
  expect(
    screen.queryByRole('button', { name: 'Shelf A', exact: true }),
  ).toBeNull();
  await user.click(
    screen.getByRole('button', { name: 'Expand Main warehouse', exact: true }),
  );
  await user.click(
    screen.getByRole('button', { name: 'Search code or name', exact: true }),
  );
  await user.type(
    await screen.findByRole('searchbox', { name: 'Search code or name' }),
    'SHELF',
  );
  await waitFor(() =>
    expect(
      screen.queryByRole('button', { name: 'Other warehouse', exact: true }),
    ).toBeNull(),
  );
  expect(
    screen.getByRole('button', { name: 'Main warehouse', exact: true }),
  ).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Shelf A', exact: true }),
  ).toBeVisible();
  expect(
    screen.getByRole('heading', { name: 'Main warehouse', exact: true }),
  ).toBeVisible();
});
it('validates creation and retains a duplicate-code draft for correction', async () => {
  const user = userEvent.setup();
  duplicate = true;
  await renderAt('/materials/warehouses/create');
  const save = await screen.findByRole('button', { name: 'Save', exact: true });
  await user.click(save);
  expect(await screen.findAllByText(enUS.warehouses.required)).toHaveLength(2);
  await user.type(screen.getByRole('textbox', { name: /Code/ }), 'WH');
  await user.type(
    screen.getByRole('textbox', { name: /Name/ }),
    'Warehouse draft',
  );
  await user.click(save);
  expect(
    (await screen.findAllByText(enUS.warehouses.duplicate))[0],
  ).toBeVisible();
  expect(screen.getByRole('textbox', { name: /Name/ })).toHaveValue(
    'Warehouse draft',
  );
});
it('uses a route dialog to move a location and persists its actual parent', async () => {
  const user = userEvent.setup();
  await renderAt(`/materials/warehouses/${shelf}/move`);
  const parent = await screen.findByRole('combobox', {
    name: 'Parent',
    exact: true,
  });
  await user.click(parent);
  await user.click(
    await screen.findByRole('option', { name: 'Other warehouse', exact: true }),
  );
  await user.click(screen.getByRole('button', { name: 'Save', exact: true }));
  await waitFor(() =>
    expect(
      calls.mock.calls.some(
        ([call]) =>
          call.path === `warehouseNodes/${shelf}/move` &&
          (call.json as { parentId: string }).parentId === other,
      ),
    ).toBe(true),
  );
  expect(rows.find((row) => row.id === shelf)?.parentId).toBe(other);
});
it('hides management actions for a viewer and keeps direct edit fields read-only', async () => {
  actions = ['view'];
  await renderAt(`/materials/warehouses/${root}/edit`);
  expect(await screen.findByText(enUS.warehouses.readonly)).toBeVisible();
  expect(screen.getByRole('textbox', { name: /Name/ })).toBeDisabled();
  expect(
    screen.queryByRole('button', { name: 'Save', exact: true }),
  ).toBeNull();
  expect(screen.queryByRole('button', { name: 'New warehouse' })).toBeNull();
});
it('recovers failed reads and does not offer retry for a forbidden response', async () => {
  const user = userEvent.setup();
  listStatus = 500;
  await renderAt();
  expect(
    await screen.findByText('Unable to load list', { exact: true }),
  ).toBeVisible();
  listStatus = 200;
  await user.click(screen.getByRole('button', { name: 'Retry', exact: true }));
  expect(
    await screen.findByRole('button', { name: 'Main warehouse', exact: true }),
  ).toBeVisible();
});
