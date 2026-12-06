import { defineSeed } from '@nocobase/db';
import { encodeAuthorizationTitle } from '@nocobase/authorization/core';

export default defineSeed({
  name: '202612050002_material_units',
  async run({ query }) {
    const defaults = [['件', '件'], ['套', '套'], ['kg', '千克'], ['g', '克'], ['m', '米'], ['mm', '毫米'], ['piece', '件']];
    for (const [index, [code, name]] of defaults.entries()) {
      if (await query.selectFrom('md_units').select('id').where('code', '=', code).executeTakeFirst()) continue;
      const now = new Date();
      await query.insertInto('md_units').values({ id: `30000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`, code, name, symbol: code === 'piece' ? '件' : code, description: '', enabled: true, version: 1, createdAt: now, updatedAt: now, createdById: 'system', updatedById: 'system' }).execute();
    }
    for (const manager of [true, false]) {
      const key = manager ? 'unit-manager' : 'unit-viewer';
      if (await query.selectFrom('authorizationPermissionSets').select('id').where('key', '=', key).executeTakeFirst()) continue;
      const now = new Date();
      const grants = [
        { resource: { type: 'page', id: 'materials.units' }, actions: [{ action: 'access' }] },
        { resource: { type: 'composite', id: 'masterData.units' }, actions: (manager ? ['view', 'create', 'edit'] : ['view']).map((action) => ({ action, policy: { type: 'composite', scopes: { units: 'allRecords' } } })) },
      ];
      await query.insertInto('authorizationPermissionSets').values({ id: key, key, title: encodeAuthorizationTitle({ key: manager ? 'units.managerRole' : 'units.viewerRole', ns: 'nocoerp-app' }), grants: JSON.stringify(grants), createdAt: now, updatedAt: now }).execute();
    }
  },
});
