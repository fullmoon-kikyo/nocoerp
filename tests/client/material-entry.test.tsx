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
import MaterialEntry from '../../client/pages/materials/entry/index.js';
import MaterialCreate from '../../client/pages/materials/entry/create-form.js';
import enUS from '../../client/locales/en-US.js';
import { blankMaterial } from '../../shared/material-master-data.js';

const categoryId = '00000000-0000-4000-8000-000000000001';
let actions = ['view', 'create', 'edit', 'import', 'export'];
let failCreate = false;
let listStatus = 200;
const calls = vi.fn(({ path, method }: ApiCall) => {
  if (path === 'authorization/permissions')
    return {
      data: {
        unrestricted: false,
        permissions: [
          {
            resource: { type: 'composite', id: 'masterData.materials' },
            actions,
          },
        ],
      },
    };
  if (path === 'materialMaster/units')
    return {
      data: [
        {
          id: '00000000-0000-4000-8000-000000000003',
          code: 'kg',
          name: '千克',
          symbol: 'kg',
          enabled: true,
        },
      ],
    };
  if (path === 'materialMaster/categories')
    return { data: [{ id: categoryId, code: 'RAW', name: 'Raw materials' }] };
  if (
    method === 'GET' &&
    path === 'materialMaster/materials' &&
    listStatus !== 200
  )
    return Response.json(
      { error: { message: 'Unavailable' } },
      { status: listStatus },
    );
  if (method === 'GET' && path === 'materialMaster/materials')
    return {
      data: [
        {
          ...blankMaterial,
          id: '00000000-0000-4000-8000-000000000002',
          code: 'MAT-001',
          name: 'Steel',
          unit: 'kg',
          categoryId,
          updatedAt: '2026-12-05T00:00:00Z',
          version: 1,
        },
      ],
      meta: { total: 1 },
    };
  if (method === 'POST' && path === 'materialMaster/materials')
    return failCreate
      ? Response.json(
          { error: { message: 'Duplicate', reason: 'MATERIAL_CODE_EXISTS' } },
          { status: 409 },
        )
      : { data: { id: 'saved' } };
  return new Response(null, { status: 404 });
});
beforeEach(() => {
  actions = ['view', 'create', 'edit', 'import', 'export'];
  failCreate = false;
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
async function renderAt(route = '/materials/entry') {
  return renderSettingsClient(
    <Routes>
      <Route path='/materials/entry' element={<MaterialEntry />}>
        <Route path='create' element={<MaterialCreate />} />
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
it('renders real field mappings, filters through the URL, and shows authorized creation and import/export actions', async () => {
  const user = userEvent.setup();
  await renderAt();
  expect(
    await screen.findByRole('link', { name: 'Steel', exact: true }),
  ).toHaveAttribute(
    'href',
    '/materials/entry/00000000-0000-4000-8000-000000000002/edit',
  );
  expect(
    await screen.findByRole('button', { name: 'Create material', exact: true }),
  ).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Export materials' }),
  ).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Filter', exact: true }));
  await user.type(
    screen.getByRole('searchbox', { name: enUS.materials.search }),
    'H13',
  );
  await waitFor(() =>
    expect(calls.mock.calls.some(([call]) => call.query?.q === 'H13')).toBe(
      true,
    ),
  );
});
it('keeps viewer UI read-only, with no creation, import or export entry', async () => {
  actions = ['view'];
  await renderAt();
  await screen.findByRole('link', { name: 'Steel', exact: true });
  await waitFor(() =>
    expect(
      calls.mock.calls.some(
        ([call]) => call.path === 'authorization/permissions',
      ),
    ).toBe(true),
  );
  expect(
    screen.queryByRole('button', { name: 'Create material', exact: true }),
  ).toBeNull();
  expect(screen.queryByRole('button', { name: 'Export materials' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Import materials' })).toBeNull();
});
it('disables incomplete creation, submits through the real form, and retains a duplicate-code draft for correction', async () => {
  failCreate = true;
  const user = userEvent.setup();
  await renderAt('/materials/entry/create');
  const create = await screen.findByRole('button', {
    name: 'Create',
    exact: true,
  });
  expect(create).toBeDisabled();
  await user.type(
    await screen.findByRole('textbox', { name: /Material code/ }),
    'MAT-001',
  );
  await user.type(
    screen.getByRole('textbox', { name: /Material name/ }),
    'New steel',
  );
  await user.click(screen.getByRole('combobox', { name: /Material category/ }));
  await user.click(
    await screen.findByRole('option', { name: 'RAW · Raw materials' }),
  );
  await user.click(screen.getByRole('combobox', { name: /Unit of measure/ }));
  await user.click(await screen.findByRole('option', { name: 'kg · 千克' }));
  await user.click(create);
  expect(
    (await screen.findAllByText(enUS.materials.duplicate))[0],
  ).toBeVisible();
  expect(screen.getByRole('textbox', { name: /Material name/ })).toHaveValue(
    'New steel',
  );
  expect(
    screen.getByRole('textbox', { name: /Material code/ }),
  ).toHaveAttribute('aria-invalid', 'true');
});

it('recovers a failed list through Retry and does not offer retry for a forbidden response', async () => {
  const user = userEvent.setup();
  listStatus = 500;
  await renderAt();
  expect(await screen.findByText('Unable to load list')).toBeVisible();
  listStatus = 200;
  await user.click(screen.getByRole('button', { name: 'Retry', exact: true }));
  expect(
    await screen.findByRole('link', { name: 'Steel', exact: true }),
  ).toBeVisible();
});
it('explains a forbidden list without exposing stale rows or a Retry action', async () => {
  listStatus = 403;
  await renderAt();
  expect(
    await screen.findByText('Access denied', { exact: true }),
  ).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Steel', exact: true })).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Retry', exact: true }),
  ).toBeNull();
});
