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

async function createCategory(
  acceptance: AcceptanceApp,
  code: string,
  name: string,
  parentId: string | null = null,
) {
  const admin = await signIn(acceptance.server, acceptance.credentials);
  const response = await admin.fetch(
    '/materialMaster/categories',
    mutation({ code, name, parentId, description: `${name} notes` }),
  );
  expect(response.status).toBe(201);
  return (await response.json()).data;
}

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

const baseUrl = () => applicationUrl!.replace(/\/$/, '');
const unitsUrl = () => `${baseUrl()}/materials/units`;
const screenshots = 'storage/ui-workflow/material-units/screenshots';
async function fillUnit(page: Page, code: string, name: string) {
  await page.getByRole('textbox', { name: /Unit code/ }).fill(code);
  await page.getByRole('textbox', { name: /Unit name/ }).fill(name);
  await page.getByRole('textbox', { name: /Symbol/ }).fill(code);
}

test('desktop: maintain units, reject duplicate/changed codes, and select only enabled units on real material forms', async ({
  page,
  context,
  acceptance,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await createCategory(acceptance, 'RAW', 'Raw materials');
  await acceptance.connect(context);
  await logIn(page, acceptance.credentials);
  await page.screenshot({ path: `${screenshots}/baseline.png` });
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(unitsUrl());
  await expect(
    page.getByRole('link', { name: 'kg', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'New unit', exact: true }).click();
  await expect(page.getByRole('textbox', { name: /Unit code/ })).toBeVisible();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    page.getByText('Complete this required field.', { exact: true }),
  ).toHaveCount(3);
  await fillUnit(page, 'BOX', 'Box');
  await page
    .getByRole('textbox', { name: 'Description', exact: true })
    .fill('Packaging unit');
  await page.screenshot({ path: `${screenshots}/create-desktop.png` });
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('[data-slot=route-overlay-content]')).toHaveCount(
    0,
  );
  await expect(
    page.getByRole('link', { name: 'BOX', exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('link', { name: 'BOX', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'New unit', exact: true }).click();
  await fillUnit(page, 'BOX', 'Duplicate');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    page.getByText('This unit code already exists.').first(),
  ).toBeVisible();
  await page.getByRole('textbox', { name: /Unit code/ }).fill('SET');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('[data-slot=route-overlay-content]')).toHaveCount(
    0,
  );
  await page.getByRole('link', { name: 'BOX', exact: true }).click();
  await expect(page.getByRole('textbox', { name: /Unit code/ })).toBeDisabled();
  await page.getByRole('textbox', { name: /Unit name/ }).fill('Carton');
  await page.getByRole('checkbox', { name: 'Enabled', exact: true }).uncheck();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('[data-slot=route-overlay-content]')).toHaveCount(
    0,
  );
  await page
    .getByRole('searchbox', { name: 'Search code, name or symbol' })
    .pressSequentially('Carton');
  await expect(page.getByRole('link', { name: 'kg', exact: true })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole('link', { name: 'BOX', exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: `${screenshots}/filtered-desktop.png` });
  await page.goto(`${baseUrl()}/materials/entry/create`);
  await expect(
    page.getByRole('combobox', { name: /Unit of measure/ }),
  ).toBeVisible();
  await page.getByRole('combobox', { name: /Unit of measure/ }).click();
  await expect(
    page.getByRole('option', { name: 'BOX · Carton', exact: true }),
  ).toHaveCount(0);
  await page.getByRole('option', { name: 'kg · 千克', exact: true }).click();
  await page.getByRole('textbox', { name: /Material code/ }).fill('UNIT-MAT');
  await page.getByRole('textbox', { name: /Material name/ }).fill('Steel');
  await page.getByRole('combobox', { name: /Material category/ }).click();
  await page
    .getByRole('option', { name: 'RAW · Raw materials', exact: true })
    .click();
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.locator('[data-slot=route-overlay-content]')).toHaveCount(
    0,
  );
  await expect(
    page.getByRole('link', { name: 'Steel', exact: true }),
  ).toBeVisible();
  await page.goto(unitsUrl());
  await chooseAppearance(page, 'Dark');
  await page.screenshot({ path: `${screenshots}/list-dark.png` });
  await chooseAppearance(page, 'Spacious');
  await page.getByRole('link', { name: 'kg', exact: true }).click();
  await expect(page.getByRole('textbox', { name: /Unit name/ })).toBeVisible();
  await page.screenshot({ path: `${screenshots}/edit-dark-spacious.png` });
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.locator('[data-slot=route-overlay-content]')).toHaveCount(
    0,
  );
  await chooseAppearance(page, 'Light');
  await chooseAppearance(page, 'Compact');
  await page
    .getByRole('button', { name: 'Open account menu', exact: true })
    .click();
  await page.getByRole('menuitem', { name: /^Language/ }).click();
  await page.getByRole('menuitemradio', { name: /中文/ }).click();
  await expect(
    page.getByRole('heading', { name: '计量单位管理', exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: `${screenshots}/list-zh-cn.png` });
  expect(pageErrors).toEqual([]);
});

for (const width of [375, 390])
  test(`phone ${width}: unit cards, single-column form and unsaved confirmation`, async ({
    browser,
    acceptance,
  }) => {
    const context = await browser.newContext({
      viewport: { width, height: 667 },
      isMobile: true,
      hasTouch: true,
    });
    try {
      await acceptance.connect(context);
      const page = await context.newPage();
      await logIn(page, acceptance.credentials);
      await page.goto(unitsUrl());
      await expect(
        page.locator('[data-slot=data-table-card]').first(),
      ).toBeVisible();
      await page.getByRole('button', { name: 'New unit', exact: true }).tap();
      await fillUnit(page, `PHONE${width}`, `Phone unit ${width}`);
      await page
        .getByRole('textbox', { name: 'Description', exact: true })
        .fill('Phone description');
      await page.getByRole('button', { name: 'Cancel', exact: true }).tap();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Cancel', exact: true })
        .tap();
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
      await page.screenshot({ path: `${screenshots}/form-phone-${width}.png` });
      const save = page.getByRole('button', { name: 'Save', exact: true });
      const box = await save.boundingBox();
      expect(box!.y + box!.height).toBeLessThanOrEqual(667);
      await save.tap();
      await expect(
        page.locator('[data-slot=route-overlay-content]'),
      ).toHaveCount(0);
      await page
        .getByRole('searchbox', { name: 'Search code, name or symbol' })
        .fill(`PHONE${width}`);
      await expect(
        page.getByRole('link', { name: `PHONE${width}`, exact: true }),
      ).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({ path: `${screenshots}/list-phone-${width}.png` });
    } finally {
      await context.close();
    }
  });

test('ordinary unit viewer has read-only management', async ({
  page,
  context,
  acceptance,
}) => {
  const admin = await signIn(acceptance.server, acceptance.credentials);
  const credentials = {
    username: 'unitsreadonly',
    name: 'Units readonly',
    email: 'unitsreadonly@example.test',
    password: `Isolated-unit-reader-${randomUUID()}!`,
    roleScopes: { app: ['member', 'unit-viewer'] },
  };
  expect((await admin.fetch('/users', mutation(credentials))).status).toBe(201);
  await acceptance.connect(context);
  await logIn(page, credentials);
  await page.goto(unitsUrl());
  await expect(
    page.getByRole('link', { name: 'kg', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'New unit', exact: true }),
  ).toHaveCount(0);
  await page.getByRole('link', { name: 'kg', exact: true }).click();
  await expect(page.getByRole('textbox', { name: /Unit name/ })).toBeDisabled();
  await expect(
    page.getByRole('button', { name: 'Save', exact: true }),
  ).toHaveCount(0);
});
