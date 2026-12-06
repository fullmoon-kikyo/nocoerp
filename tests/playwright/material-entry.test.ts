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

const entryUrl = () => `${applicationUrl!.replace(/\/$/, '')}/materials/entry`;
const screenshotDir = 'storage/ui-workflow/material-entry/screenshots';

async function fillMaterial(page: Page, code: string, name: string) {
  await page
    .getByRole('textbox', { name: 'Material code', exact: false })
    .fill(code);
  await page
    .getByRole('textbox', { name: 'Material name', exact: false })
    .fill(name);
  await page
    .getByRole('combobox', { name: 'Material category', exact: false })
    .click();
  await page.getByRole('option', { name: 'RAW · Raw materials' }).click();
  await page.getByRole('combobox', { name: /Unit of measure/ }).click();
  await page.getByRole('option', { name: 'kg · 千克', exact: true }).click();
}

test('desktop: faithful list/dialog geometry with real create, duplicate, edit, filtering and CSV import/export', async ({
  page,
  context,
  acceptance,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await acceptance.connect(context);
  await createCategory(acceptance, 'RAW', 'Raw materials');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await logIn(page, acceptance.credentials);
  await page.screenshot({ path: `${screenshotDir}/baseline.png` });
  await page.goto(entryUrl());
  await expect(
    page.getByRole('heading', { name: 'Material entry' }),
  ).toBeVisible();
  await expect(page.getByText('No data yet', { exact: true })).toBeVisible();
  await page.screenshot({ path: `${screenshotDir}/empty-desktop.png` });
  await page
    .getByRole('button', { name: 'Create material', exact: true })
    .click();
  const dialog = page.locator('[data-slot=route-overlay-content]');
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole('button', { name: 'Create', exact: true }),
  ).toBeDisabled();
  expect((await dialog.boundingBox())!.width).toBe(672);
  await fillMaterial(page, 'MAT-001', 'Mould steel');
  await page
    .getByRole('textbox', { name: 'Specification', exact: true })
    .pressSequentially('H13 100×200');
  await page.screenshot({ path: `${screenshotDir}/create-desktop.png` });
  await dialog.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'Mould steel', exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('link', { name: 'Mould steel', exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Create material', exact: true })
    .click();
  await fillMaterial(page, 'MAT-001', 'Duplicate');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(
    page.getByText('This code already exists. Use another code.').first(),
  ).toBeVisible();
  await page
    .getByRole('textbox', { name: 'Material code', exact: false })
    .fill('MAT-002');
  await page
    .getByRole('textbox', { name: 'Material name', exact: false })
    .fill('Aluminum');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.locator('[data-slot=route-overlay-content]')).toHaveCount(
    0,
  );
  await page.getByRole('link', { name: 'Mould steel', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Material name', exact: false })
    .fill('Updated steel');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    page.getByRole('link', { name: 'Updated steel', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Filter', exact: true }).click();
  await page
    .getByRole('searchbox', {
      name: 'Search code, name, specification or drawing number',
    })
    .pressSequentially('Updated');
  await expect(
    page.getByRole('link', { name: 'Aluminum', exact: true }),
  ).toHaveCount(0);
  await page.keyboard.press('Escape');
  const download = page.waitForEvent('download');
  await page
    .getByRole('button', { name: 'Export materials', exact: true })
    .click();
  expect((await download).suggestedFilename()).toBe('materials.csv');
  await page.screenshot({ path: `${screenshotDir}/filtered-desktop.png` });
  await page.goto(entryUrl());
  await page
    .getByRole('button', { name: 'Import materials', exact: true })
    .click();
  await page.getByLabel('CSV file').setInputFiles({
    name: 'materials.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'code,name,categoryCode,unit,specification,drawingNumber,materialGrade,enabled,remarks\nMAT-003,Imported copper,RAW,kg,,,,true,CSV import\n',
    ),
  });
  await page
    .locator('[data-slot=route-overlay-content]')
    .getByRole('button', { name: 'Import materials', exact: true })
    .click();
  await expect(page.locator('[data-slot=route-overlay-content]')).toHaveCount(
    0,
  );
  await expect(
    page.getByRole('link', { name: 'Imported copper', exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: `${screenshotDir}/list-desktop.png` });
  await chooseAppearance(page, 'Dark');
  await page.screenshot({ path: `${screenshotDir}/list-dark.png` });
  await chooseAppearance(page, 'Spacious');
  await page.screenshot({ path: `${screenshotDir}/list-spacious.png` });
  await page
    .getByRole('button', { name: 'Create material', exact: true })
    .click();
  await expect(
    page.getByRole('textbox', { name: /Material code/ }),
  ).toBeVisible();
  await expect
    .poll(async () =>
      Math.round(
        (await page.locator('[data-slot=route-overlay-content]').boundingBox())!
          .width,
      ),
    )
    .toBe(672);
  await page.screenshot({ path: `${screenshotDir}/create-dark-spacious.png` });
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
  await expect(page.getByRole('heading', { name: /^物料录入/ })).toBeVisible();
  await page.screenshot({ path: `${screenshotDir}/list-zh-cn.png` });
  await page.getByRole('button', { name: '创建物料', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: '创建物料', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('textbox', { name: /物料编码/ })).toBeVisible();
  await expect
    .poll(async () =>
      Math.round(
        (await page.locator('[data-slot=route-overlay-content]').boundingBox())!
          .width,
      ),
    )
    .toBe(672);
  await page.screenshot({ path: `${screenshotDir}/create-zh-cn.png` });
  expect(errors).toEqual([]);
});

for (const width of [375, 390])
  test(`phone ${width}: cards, guarded single-column creation and reachable footer`, async ({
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
      await createCategory(acceptance, 'RAW', 'Raw materials');
      const page = await context.newPage();
      await logIn(page, acceptance.credentials);
      await page.goto(entryUrl());
      await page
        .getByRole('button', { name: 'Create material', exact: true })
        .tap();
      await expect(
        page.locator('[data-slot=route-overlay-content]'),
      ).toBeVisible();
      await fillMaterial(page, `PHONE-${width}`, `Phone steel ${width}`);
      await page
        .getByRole('textbox', { name: 'Remarks', exact: true })
        .fill('Phone remarks');
      await page.getByRole('button', { name: 'Cancel', exact: true }).tap();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Cancel', exact: true })
        .tap();
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
      await page.screenshot({
        path: `${screenshotDir}/create-phone-${width}.png`,
      });
      const footer = await page
        .getByRole('button', { name: 'Create', exact: true })
        .boundingBox();
      expect(footer!.y + footer!.height).toBeLessThanOrEqual(667);
      await page.getByRole('button', { name: 'Create', exact: true }).tap();
      await expect(
        page.locator('[data-slot=route-overlay-content]'),
      ).toHaveCount(0);
      await expect(page.locator('[data-slot=data-table-card]')).toHaveCount(1);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: `${screenshotDir}/list-phone-${width}.png`,
      });
      await chooseAppearance(page, 'Dark', true);
      await page.screenshot({
        path: `${screenshotDir}/list-phone-${width}-dark.png`,
      });
    } finally {
      await context.close();
    }
  });

test('ordinary viewer can read entry but cannot access write controls or invoke management APIs', async ({
  page,
  context,
  acceptance,
}) => {
  await createCategory(acceptance, 'RAW', 'Raw materials');
  const admin = await signIn(acceptance.server, acceptance.credentials);
  const category = (
    await (await admin.fetch('/materialMaster/categories')).json()
  ).data[0];
  expect(
    (
      await admin.fetch(
        '/materialMaster/materials',
        mutation({
          code: 'READONLY',
          name: 'Readonly steel',
          categoryId: category.id,
          unit: 'kg',
          specification: '',
          drawingNumber: '',
          materialGrade: '',
          remarks: '',
          enabled: true,
        }),
      )
    ).status,
  ).toBe(201);
  const credentials = {
    username: 'browserviewer',
    name: 'Browser viewer',
    email: 'browserviewer@example.test',
    password: `Isolated-viewer-${randomUUID()}!`,
    roleScopes: { app: ['member', 'material-entry-viewer'] },
  };
  expect((await admin.fetch('/users', mutation(credentials))).status).toBe(201);
  await acceptance.connect(context);
  await logIn(page, credentials);
  await page.goto(entryUrl());
  await expect(
    page.getByRole('link', { name: 'Readonly steel', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Create material', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Import materials', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Export materials', exact: true }),
  ).toHaveCount(0);
  const statuses = await page.evaluate(async () => [
    (await fetch('/main/api/materialEntry/export')).status,
    (
      await fetch('/main/api/materialEntry/import', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': `${Date.now()}.00000000-0000-4000-8000-000000000001`,
        },
        body: JSON.stringify({ csv: 'denied' }),
      })
    ).status,
  ]);
  expect(statuses).toEqual([403, 403]);
  await page.getByRole('link', { name: 'Readonly steel', exact: true }).click();
  await expect(
    page.getByRole('textbox', { name: /Material name/ }),
  ).toBeDisabled();
  await expect(
    page.getByRole('button', { name: 'Save', exact: true }),
  ).toHaveCount(0);
});
