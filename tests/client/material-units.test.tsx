import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Routes, Route } from 'react-router';
import { answerApi, type ApiCall } from '@nocobase/app-testing/client';
import { apiClientToken } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { renderSettingsClient } from '../helpers/settings-client.js';
import UnitPage from '../../client/pages/materials/units/index.js';
import UnitForm from '../../client/pages/materials/units/form.js';
import enUS from '../../client/locales/en-US.js';
const row = {
  id: '50000000-0000-4000-8000-000000000001',
  code: 'kg',
  name: 'Kilogram',
  symbol: 'kg',
  description: 'Mass',
  enabled: true,
  version: 1,
  createdAt: '',
  updatedAt: '',
  createdById: '',
  updatedById: '',
};
let readonly = false;
let duplicate = false;
const calls = vi.fn(({ method, path }: ApiCall) => {
  if (path === 'authorization/permissions')
    return {
      data: {
        unrestricted: false,
        permissions: [
          {
            resource: { type: 'composite', id: 'masterData.units' },
            actions: readonly ? ['view'] : ['view', 'create', 'edit'],
          },
        ],
      },
    };
  if (method === 'GET' && path === 'materialUnits')
    return { data: [row], meta: { total: 1 } };
  if (method === 'GET' && path === `materialUnits/${row.id}`)
    return { data: row };
  if (method === 'POST' && path === 'materialUnits')
    return duplicate
      ? Response.json(
          { error: { message: 'Duplicate', reason: 'UNIT_CODE_EXISTS' } },
          { status: 409 },
        )
      : Response.json({ data: row }, { status: 201 });
  return new Response(null, { status: 404 });
});
beforeEach(() => {
  readonly = false;
  duplicate = false;
  calls.mockClear();
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(() => vi.unstubAllGlobals());
async function renderAt(route = '/materials/units') {
  return renderSettingsClient(
    <Routes>
      <Route path='/materials/units' element={<UnitPage />}>
        <Route path='create' element={<UnitForm />} />
        <Route path=':id/edit' element={<UnitForm />} />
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
it('validates required inputs and retains the draft after a duplicate code error', async () => {
  duplicate = true;
  const user = userEvent.setup();
  await renderAt('/materials/units/create');
  const save = await screen.findByRole('button', { name: 'Save', exact: true });
  await user.click(save);
  expect(await screen.findAllByText(enUS.units.required)).toHaveLength(3);
  expect(
    calls.mock.calls.filter(([call]) => call.method === 'POST'),
  ).toHaveLength(0);
  await user.type(screen.getByRole('textbox', { name: /Unit code/ }), 'kg');
  await user.type(
    screen.getByRole('textbox', { name: /Unit name/ }),
    'Kilogram',
  );
  await user.type(screen.getByRole('textbox', { name: /Symbol/ }), 'kg');
  await user.click(save);
  expect((await screen.findAllByText(enUS.units.duplicate))[0]).toBeVisible();
  expect(screen.getByRole('textbox', { name: /Unit name/ })).toHaveValue(
    'Kilogram',
  );
});
it('keeps codes immutable when editing and shows the disable policy', async () => {
  await renderAt(`/materials/units/${row.id}/edit`);
  expect(
    await screen.findByRole('textbox', { name: /Unit code/ }),
  ).toBeDisabled();
  expect(screen.getByRole('textbox', { name: /Unit code/ })).toHaveValue('kg');
  expect(
    screen.getByText(
      new RegExp(enUS.units.disableHint.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
    ),
  ).toBeVisible();
});
it('hides creation from viewers and makes direct edit forms read-only', async () => {
  readonly = true;
  const user = userEvent.setup();
  await renderAt();
  const link = await screen.findByRole('link', { name: 'kg', exact: true });
  expect(screen.queryByRole('button', { name: 'New unit' })).toBeNull();
  await user.click(link);
  expect(await screen.findByText(enUS.units.readonly)).toBeVisible();
  expect(screen.getByRole('textbox', { name: /Unit name/ })).toBeDisabled();
  expect(
    screen.queryByRole('button', { name: 'Save', exact: true }),
  ).toBeNull();
});
