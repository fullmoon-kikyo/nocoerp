import path from 'node:path';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';
describeMigration('202612050002_warehouses', {
  sources: [
    {
      packageName: 'warehouse-migration-test',
      directory: path.resolve(
        import.meta.dirname,
        '../../database/main/migrations',
      ),
    },
  ],
  up: async ({ connection, expectCollection }) => {
    await expectCollection('md_warehouse_nodes').toHaveIndex(['code'], {
      unique: true,
    });
    await expectCollection('md_warehouse_nodes').toHaveForeignKey(
      ['parentId'],
      'md_warehouse_nodes',
    );
    await expectCollection('md_warehouse_nodes').toHaveField('deletedAt', {
      nullable: true,
    });
    await expectCollection('md_warehouse_events').toHaveIndex([
      'nodeId',
      'createdAt',
    ]);
    expect(await connection.repository('md_warehouse_tree_lock').count()).toBe(
      1,
    );
  },
  down: async ({ expectCollection }) => {
    await expectCollection('md_warehouse_nodes').not.toExist();
    await expectCollection('md_warehouse_events').not.toExist();
    await expectCollection('md_warehouse_tree_lock').not.toExist();
  },
});
