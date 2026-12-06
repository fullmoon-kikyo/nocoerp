import { defineSeed } from '@nocobase/db';
import { encodeAuthorizationTitle } from '@nocobase/authorization/core';
export default defineSeed({
  name: '202612050003_warehouse_roles',
  async run({ query }) {
    for (const manager of [true, false]) {
      const key = manager ? 'warehouse-manager' : 'warehouse-viewer';
      if (await query.selectFrom('authorizationPermissionSets').select('id').where('key', '=', key).executeTakeFirst()) continue;
      const grants = [
        { resource: { type: 'page', id: 'materials.warehouses' }, actions: [{ action: 'access' }] },
        { resource: { type: 'composite', id: 'masterData.warehouses' }, actions: (manager ? ['view','create','edit','move','delete'] : ['view']).map((action) => ({ action, policy: { type: 'composite', scopes: { nodes: 'allRecords', ...(action === 'view' ? { history: 'allRecords' } : {}) } } })) },
      ];
      const now = new Date();
      await query.insertInto('authorizationPermissionSets').values({ id: key, key, title: encodeAuthorizationTitle({ key: manager ? 'warehouses.managerRole' : 'warehouses.viewerRole', ns: 'nocoerp-app' }), grants: JSON.stringify(grants), createdAt: now, updatedAt: now }).execute();
    }
  },
});
