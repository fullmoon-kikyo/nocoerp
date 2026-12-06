import { defineMigration } from '@nocobase/db';
export default defineMigration({
  name: '202612050002_warehouses',
  async up({ builder, query }) {
    await builder.createCollection('md_warehouse_nodes', (c) => {
      c.title('仓库／库位');
      c.string('id', { length: 36 }).notNull();
      c.string('code', { length: 64 }).notNull();
      c.string('name', { length: 100 }).notNull();
      c.string('kind', { length: 16 }).notNull();
      c.string('parentId', { length: 36 }).nullable();
      c.string('address', { length: 300 }).notNull();
      c.text('description').notNull();
      c.boolean('enabled').notNull().defaultTo(true);
      c.integer('sortOrder').notNull().defaultTo(0);
      c.integer('version').notNull().defaultTo(1);
      c.optimisticLock('version');
      c.datetimeTz('createdAt').notNull();
      c.datetimeTz('updatedAt').notNull();
      c.string('createdById', { length: 64 }).notNull();
      c.string('updatedById', { length: 64 }).notNull();
      c.datetimeTz('deletedAt').nullable();
      c.primary('id', { name: 'pk_md_warehouse_nodes' });
      c.unique('code', { name: 'uq_md_warehouse_nodes_code' });
      c.foreignKey('parentId', { name: 'fk_md_warehouse_nodes_parent', references: { collection: 'md_warehouse_nodes', fields: ['id'] } });
      c.index(['parentId', 'sortOrder'], { name: 'ix_md_warehouse_nodes_parent' });
    });
    await builder.createCollection('md_warehouse_events', (c) => {
      c.string('id', { length: 36 }).notNull();
      // Deliberately retains deletion history independently of node visibility.
      c.string('nodeId', { length: 36 }).notNull();
      c.string('kind', { length: 16 }).notNull();
      c.string('actorId', { length: 64 }).notNull();
      c.string('actorName', { length: 200 }).notNull();
      c.json('changes').notNull();
      c.datetimeTz('createdAt').notNull();
      c.primary('id', { name: 'pk_md_warehouse_events' });
      c.index(['nodeId', 'createdAt'], { name: 'ix_md_warehouse_events_node' });
    });
    await builder.createCollection('md_warehouse_tree_lock', (c) => {
      c.string('id', { length: 16 }).notNull();
      c.datetimeTz('updatedAt').notNull();
      c.primary('id', { name: 'pk_md_warehouse_tree_lock' });
    });
    await query.insertInto('md_warehouse_tree_lock').values({ id: 'tree', updatedAt: new Date() }).execute();
  },
  async down({ builder }) {
    await builder.dropCollection('md_warehouse_tree_lock');
    await builder.dropCollection('md_warehouse_events');
    await builder.dropCollection('md_warehouse_nodes');
  },
});
