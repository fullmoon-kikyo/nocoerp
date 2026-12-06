import { randomUUID } from 'node:crypto';
import {
  expect,
  test as base,
  type BrowserContext,
  type Page,
} from '@playwright/test';
import { createTestApp, type TestApp } from '@nocobase/app-testing/server';
import { signIn } from '@nocobase/app-plugin-authentication/testing';
import { createStandaloneServer } from '../../server/standalone.js';

const applicationUrl = process.env.APP_URL;
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
base.use({
  ...(executablePath ? { launchOptions: { executablePath } } : {}),
});

type AcceptanceApp = {
  server: TestApp;
  credentials: { username: string; password: string };
  connect(context: BrowserContext): Promise<void>;
};

const test = base.extend<{ acceptance: AcceptanceApp }>({
  acceptance: async ({ context }, provide) => {
    await context.clearCookies();
    const origin = new URL(applicationUrl!).origin;
    const appPath = new URL(applicationUrl!).pathname.replace(/\/$/, '');
    const credentials = {
      username: 'acceptanceadmin',
      password: `Acceptance-${randomUUID()}!`,
    };
    const server = await createTestApp({
      createServer: createStandaloneServer,
      connections: ['main'],
      server: {
        env: { APP_PUBLIC_ORIGIN: origin, BETTER_AUTH_TRUSTED_ORIGINS: origin },
      },
      config: {
        logging: { enabled: false },
        app: { publicOrigin: origin },
        auth: { secret: 'isolated-browser-account-administration-test-secret' },
        users: {
          initialAdmin: {
            ...credentials,
            email: 'acceptance-admin@example.test',
          },
        },
      },
    });
    try {
      await provide({
        server,
        credentials,
        async connect(context) {
          // Exercise the running frontend against real isolated plugins, sessions and database.
          // Management API requests stay in the isolated application's database.
          await context.route(`${origin}${appPath}/api/**`, async (route) => {
            const request = route.request();
            const url = new URL(request.url());
            const suffix = url.pathname.slice(appPath.length);
            const response = await server.fetch(
              new Request(
                `${origin}${server.publicBasePath.replace(/\/$/, '')}${suffix}${url.search}`,
                {
                  method: request.method(),
                  headers: await request.allHeaders(),
                  ...(request.postData() !== null
                    ? { body: request.postData()! }
                    : {}),
                },
              ),
            );
            const headers = Object.fromEntries(response.headers);
            const cookies = response.headers.getSetCookie();
            if (cookies.length) headers['set-cookie'] = cookies.join('\n');
            await route.fulfill({
              status: response.status,
              headers,
              body: Buffer.from(await response.arrayBuffer()),
            });
          });
        },
      });
    } finally {
      await server.close();
    }
  },
});

test.use({ actionTimeout: 15000 });
test.skip(!applicationUrl, 'Set APP_URL to the running application entry.');

async function logIn(page: Page, credentials: AcceptanceApp['credentials']) {
  await page.goto(`${applicationUrl!.replace(/\/$/, '')}/login`);
  await page.locator('input[name="identifier"]').fill(credentials.username);
  await page.locator('input[type="password"]').fill(credentials.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL((url) => !url.pathname.endsWith('/login'));
  await expect(page.getByRole('main')).toBeVisible();
}

const mutation = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    origin: new URL(applicationUrl!).origin,
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});

async function chooseAppearance(page: Page, option: string, touch = false) {
  const activate = async (locator: ReturnType<Page['getByRole']>) => {
    if (touch) await locator.tap();
    else await locator.click();
  };
  await activate(
    page.getByRole('button', { name: 'Open account menu', exact: true }),
  );
  await activate(page.getByRole('menuitem', { name: 'Theme', exact: true }));
  await activate(
    page.getByRole('menuitemradio', { name: option, exact: true }),
  );
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
}

const appBase = () => applicationUrl!.replace(/\/$/, '');
const workspace = () => `${appBase()}/materials/warehouses`;
const screenshots = 'storage/ui-workflow/warehouses/screenshots';
async function fillNode(page: Page, code: string, name: string) {
  await page.getByRole('textbox', { name: 'Code *', exact: true }).fill(code);
  await page.getByRole('textbox', { name: 'Name *', exact: true }).fill(name);
}
async function selectedMore(
  page: Page,
  name: string,
  action: string,
  touch = false,
) {
  const panel = page.getByRole('region', { name, exact: true });
  const button = panel
    .getByRole('button', { name: `Actions for ${name}`, exact: true })
    .first();
  if (touch) await button.tap();
  else await button.click();
  const item = page.getByRole('menuitem', { name: action, exact: true });
  if (touch) await item.tap();
  else await item.click();
}
async function createRoot(
  acceptance: AcceptanceApp,
  code: string,
  name: string,
  parentId: string | null = null,
) {
  const admin = await signIn(acceptance.server, acceptance.credentials);
  const response = await admin.fetch(
    '/warehouseNodes',
    mutation({
      code,
      name,
      kind: parentId ? 'location' : 'warehouse',
      parentId,
      address: '',
      description: '',
      enabled: true,
    }),
  );
  expect(response.status).toBe(201);
  return (await response.json()).data;
}

test('desktop TM-01: create, edit, move, protect parents, preserve history and archive leaves', async ({
  page,
  context,
  acceptance,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await acceptance.connect(context);
  await logIn(page, acceptance.credentials);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.screenshot({ path: `${screenshots}/baseline.png` });
  await page.goto(workspace());
  await expect(
    page.getByText('No warehouses yet. Create a warehouse to get started.', {
      exact: true,
    }),
  ).toBeVisible();
  await page.screenshot({ path: `${screenshots}/empty-desktop.png` });
  await page
    .getByRole('button', { name: 'New warehouse', exact: true })
    .click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    page.getByText('Complete this required field.', { exact: true }),
  ).toHaveCount(2);
  await fillNode(page, 'WH-A', 'Main warehouse');
  await page
    .getByRole('textbox', { name: 'Warehouse address', exact: true })
    .fill('Workshop west entrance');
  await page.screenshot({ path: `${screenshots}/create-desktop.png` });
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('[data-slot=route-overlay-content]')).toHaveCount(
    0,
  );
  await expect(
    page.getByRole('heading', { name: 'Main warehouse', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'New location', exact: true }).click();
  await fillNode(page, 'A-01', 'Shelf A');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Shelf A', exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Shelf A', exact: true }),
  ).toBeVisible();
  await selectedMore(page, 'Shelf A', 'Edit');
  await expect(
    page.getByRole('textbox', { name: 'Code *', exact: true }),
  ).toBeDisabled();
  await page
    .getByRole('textbox', { name: 'Name *', exact: true })
    .fill('Shelf A updated');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Shelf A updated', exact: true }),
  ).toBeVisible();
  const second = await createRoot(acceptance, 'WH-B', 'Secondary warehouse');
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Secondary warehouse', exact: true }),
  ).toBeVisible();
  await selectedMore(page, 'Shelf A updated', 'Move / reorder');
  await page.getByRole('combobox', { name: 'Parent', exact: true }).click();
  await page
    .getByRole('option', { name: 'Secondary warehouse', exact: true })
    .click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('[data-slot=route-overlay-content]')).toHaveCount(
    0,
  );
  await expect(
    page
      .getByRole('region', { name: 'Shelf A updated', exact: true })
      .getByText('Secondary warehouse / Shelf A updated', { exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Secondary warehouse', exact: true })
    .first()
    .click();
  await selectedMore(page, 'Secondary warehouse', 'Delete');
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Delete', exact: true })
    .click();
  await expect(
    page.getByText(
      'This node still has child locations. Move or remove them first.',
      { exact: true },
    ),
  ).toBeVisible();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Cancel', exact: true })
    .click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await selectedMore(page, 'Secondary warehouse', 'Edit');
  await page.getByRole('checkbox', { name: 'Enabled', exact: true }).uncheck();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    page.getByText(
      'Disable enabled child locations before disabling this node.',
      { exact: true },
    ),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Confirm', exact: true })
    .click();
  await expect(page.locator('[data-slot=route-overlay-content]')).toHaveCount(
    0,
  );
  await page
    .getByRole('button', { name: 'Shelf A updated', exact: true })
    .click();
  await page.getByRole('tab', { name: 'History', exact: true }).click();
  await expect(page.getByText('Moved', { exact: true })).toBeVisible();
  await page.screenshot({ path: `${screenshots}/workspace-desktop.png` });
  await page
    .getByRole('button', { name: 'Search code or name', exact: true })
    .click();
  await page
    .getByRole('searchbox', { name: 'Search code or name', exact: true })
    .pressSequentially('A-01');
  await expect(
    page.getByRole('button', { name: 'Main warehouse', exact: true }),
  ).toHaveCount(0);
  await expect(
    page
      .getByRole('button', { name: 'Secondary warehouse', exact: true })
      .first(),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await page
    .getByRole('button', { name: 'Clear filters', exact: true })
    .click();
  await chooseAppearance(page, 'Dark');
  await page.screenshot({ path: `${screenshots}/workspace-dark.png` });
  await chooseAppearance(page, 'Spacious');
  await page.screenshot({ path: `${screenshots}/workspace-spacious.png` });
  await chooseAppearance(page, 'Light');
  await chooseAppearance(page, 'Compact');
  await page
    .getByRole('button', { name: 'Open account menu', exact: true })
    .click();
  await page.getByRole('menuitem', { name: /^Language/ }).click();
  await page.getByRole('menuitemradio', { name: /中文/ }).click();
  await expect(
    page.getByRole('heading', { name: /仓库／库位管理/ }),
  ).toBeVisible();
  await page.screenshot({ path: `${screenshots}/workspace-zh-cn.png` });
  const admin = await signIn(acceptance.server, acceptance.credentials);
  const list = (await (await admin.fetch('/warehouseNodes')).json()).data;
  expect(
    list.find((row: { code: string }) => row.code === 'A-01').parentId,
  ).toBe(second.id);
  expect(errors).toEqual([]);
});

for (const width of [375, 390])
  test(`phone ${width}: path selection, single-column forms, movement and deletion`, async ({
    browser,
    acceptance,
  }) => {
    const root = await createRoot(acceptance, 'PHONE-WH', 'Phone warehouse');
    const context = await browser.newContext({
      viewport: { width, height: 667 },
      isMobile: true,
      hasTouch: true,
    });
    try {
      await acceptance.connect(context);
      const page = await context.newPage();
      await logIn(page, acceptance.credentials);
      await page.goto(`${workspace()}?selected=${root.id}`);
      await page
        .getByRole('button', { name: 'New location', exact: true })
        .tap();
      await fillNode(page, `PHONE-${width}`, `Phone bin ${width}`);
      await page
        .getByRole('textbox', { name: 'Description', exact: true })
        .fill('手机库位说明');
      await page.getByRole('button', { name: 'Cancel', exact: true }).tap();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Cancel', exact: true })
        .tap();
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
      await page.screenshot({
        path: `${screenshots}/create-phone-${width}.png`,
      });
      const save = page.getByRole('button', { name: 'Save', exact: true });
      const box = await save.boundingBox();
      expect(box!.y + box!.height).toBeLessThanOrEqual(667);
      await save.tap();
      await expect(
        page.locator('[data-slot=route-overlay-content]'),
      ).toHaveCount(0);
      await expect(
        page.getByRole('heading', { name: `Phone bin ${width}`, exact: true }),
      ).toBeVisible();
      await page.screenshot({
        path: `${screenshots}/workspace-phone-${width}.png`,
      });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await selectedMore(page, `Phone bin ${width}`, 'Move / reorder', true);
      await expect(
        page.getByRole('combobox', {
          name: 'Position among siblings',
          exact: true,
        }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Save', exact: true }).tap();
      await expect(
        page.locator('[data-slot=route-overlay-content]'),
      ).toHaveCount(0);
      await selectedMore(page, `Phone bin ${width}`, 'Delete', true);
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Delete', exact: true })
        .tap();
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
      await expect(
        page.getByRole('heading', { name: 'Phone warehouse', exact: true }),
      ).toBeVisible();
      await page
        .getByRole('combobox', {
          name: 'Selected warehouse / location path',
          exact: true,
        })
        .tap();
      await expect(
        page.getByRole('option', { name: new RegExp(`Phone bin ${width}`) }),
      ).toHaveCount(0);
      await page.keyboard.press('Escape');
    } finally {
      await context.close();
    }
  });

test('ordinary viewer sees the workspace but cannot mutate nodes or open management controls', async ({
  page,
  context,
  acceptance,
}) => {
  const root = await createRoot(acceptance, 'READONLY', 'Readonly warehouse');
  const admin = await signIn(acceptance.server, acceptance.credentials);
  const credentials = {
    username: 'warehouseviewer',
    name: 'Warehouse viewer',
    email: 'warehouseviewer@example.test',
    password: `Isolated-warehouse-viewer-${randomUUID()}!`,
    roleScopes: { app: ['member', 'warehouse-viewer'] },
  };
  expect((await admin.fetch('/users', mutation(credentials))).status).toBe(201);
  await acceptance.connect(context);
  await logIn(page, credentials);
  await page.goto(workspace());
  await expect(
    page.getByRole('heading', { name: 'Readonly warehouse', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'New warehouse', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', {
      name: 'Actions for Readonly warehouse',
      exact: true,
    }),
  ).toHaveCount(0);
  await page.goto(`${workspace()}/${root.id}/edit`);
  await expect(
    page.getByRole('textbox', { name: 'Name *', exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole('button', { name: 'Save', exact: true }),
  ).toHaveCount(0);
});
