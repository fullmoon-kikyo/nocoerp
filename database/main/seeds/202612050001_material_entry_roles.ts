import { defineSeed } from '@nocobase/db';
import { encodeAuthorizationTitle } from '@nocobase/authorization/core';

// New opt-in roles. Existing permission sets and assignments are never broadened.
export default defineSeed({
  name: '202612050001_material_entry_roles',
  async run({ query }) {
    for (const manager of [true, false]) {
      const key = manager ? 'material-entry-manager' : 'material-entry-viewer';
      if (await query.selectFrom('authorizationPermissionSets').select('id').where('key', '=', key).executeTakeFirst()) continue;
      const grants = [
        { resource: { type: 'page', id: 'materials.entry' }, actions: [{ action: 'access' }] },
        { resource: { type: 'composite', id: 'masterData.categories' }, actions: [{ action: 'view', policy: { type: 'composite', scopes: { categories: 'allRecords' } } }] },
        { resource: { type: 'composite', id: 'masterData.materials' }, actions: (manager ? ['view', 'create', 'edit', 'import', 'export'] : ['view']).map((action) => ({ action, policy: { type: 'composite', scopes: { materials: 'allRecords', ...(action === 'view' ? {} : { categories: 'allRecords' }) } } })) },
      ];
      const now = new Date();
      await query.insertInto('authorizationPermissionSets').values({ id: key, key, title: encodeAuthorizationTitle({ key: manager ? 'materials.entryManager' : 'materials.entryViewer', ns: 'nocoerp-app' }), grants: JSON.stringify(grants), createdAt: now, updatedAt: now }).execute();
    }
  },
});
