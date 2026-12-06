import { defineCompositeResource } from '@nocobase/authorization/core';
import {
  defineDatabasePermission,
  recordAccess,
} from '@nocobase/app-plugin-authorization/server';
export const warehouseNodes = 'md_warehouse_nodes';
export const warehouseEvents = 'md_warehouse_events';
const title = (key: string) => ({
  key: `warehouses.${key}`,
  ns: 'nocoerp-app',
});
const nodes = defineDatabasePermission((p) =>
  p
    .collection(warehouseNodes)
    .title(title('title'))
    .read([
      'id',
      'code',
      'name',
      'kind',
      'parentId',
      'address',
      'description',
      'enabled',
      'sortOrder',
      'version',
      'createdAt',
      'updatedAt',
      'createdById',
      'updatedById',
      'deletedAt',
    ]),
);
const events = defineDatabasePermission((p) =>
  p
    .collection(warehouseEvents)
    .title(title('history'))
    .read([
      'id',
      'nodeId',
      'kind',
      'actorId',
      'actorName',
      'changes',
      'createdAt',
    ])
    .default(recordAccess.allRecords),
);
export const warehouseResource = defineCompositeResource(
  'masterData.warehouses',
  (r) =>
    r
      .title(title('title'))
      .action('view', (a) =>
        a.title(title('view')).grant('nodes', nodes).grant('history', events),
      )
      .action('create', (a) =>
        a
          .title(title('create'))
          .grant(
            'nodes',
            nodes.create([
              'id',
              'code',
              'name',
              'kind',
              'parentId',
              'address',
              'description',
              'enabled',
              'sortOrder',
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
            'nodes',
            nodes.update([
              'name',
              'address',
              'description',
              'enabled',
              'updatedAt',
              'updatedById',
            ]),
          ),
      )
      .action('move', (a) =>
        a
          .title(title('move'))
          .grant(
            'nodes',
            nodes.update(['parentId', 'sortOrder', 'updatedAt', 'updatedById']),
          ),
      )
      .action('delete', (a) =>
        a
          .title(title('delete'))
          .grant(
            'nodes',
            nodes.update(['deletedAt', 'updatedAt', 'updatedById']),
          ),
      ),
);
