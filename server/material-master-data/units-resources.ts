import { defineCompositeResource } from '@nocobase/authorization/core';
import {
  defineDatabasePermission,
  recordAccess,
} from '@nocobase/app-plugin-authorization/server';
export const unitCollection = 'md_units';
const title = (key: string) => ({ key: `units.${key}`, ns: 'nocoerp-app' });
export const unitFields = [
  'id',
  'code',
  'name',
  'symbol',
  'description',
  'enabled',
  'version',
  'createdAt',
  'updatedAt',
  'createdById',
  'updatedById',
];
const units = defineDatabasePermission((p) =>
  p.collection(unitCollection).title(title('title')).read(unitFields),
);
// Read-only reference metadata is part of an existing material operation, never unit-management access.
// Explicit defaults preserve existing material role configuration; administrators can narrow this scope.
export const materialUnitLookup = defineDatabasePermission((p) =>
  p
    .collection(unitCollection)
    .title(title('title'))
    .read(['id', 'code', 'name', 'symbol', 'enabled'])
    .default(recordAccess.allRecords),
);
export const unitResource = defineCompositeResource('masterData.units', (r) =>
  r
    .title(title('title'))
    .action('view', (a) => a.title(title('view')).grant('units', units))
    .action('create', (a) =>
      a
        .title(title('create'))
        .grant(
          'units',
          units.create([
            'id',
            'code',
            'name',
            'symbol',
            'description',
            'enabled',
            'createdAt',
            'updatedAt',
            'createdById',
            'updatedById',
          ]),
        ),
    )
    .action('edit', (a) =>
      a
        .title(title('edit'))
        .grant(
          'units',
          units.update([
            'name',
            'symbol',
            'description',
            'enabled',
            'updatedAt',
            'updatedById',
          ]),
        ),
    ),
);
