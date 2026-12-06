import { randomUUID } from 'node:crypto';
import { defineMigration } from '@nocobase/db';

export default defineMigration({
  name: '202612050001_material_units',
  async up({ builder, query }) {
    await builder.createCollection('md_units', (c) => {
      c.title('计量单位');
      c.string('id', { length: 36 }).notNull();
      c.string('code', { length: 32 }).notNull();
      c.string('name', { length: 100 }).notNull();
      c.string('symbol', { length: 32 }).notNull();
      c.text('description').notNull();
      c.boolean('enabled').notNull().defaultTo(true);
      c.integer('version').notNull().defaultTo(1);
      c.optimisticLock('version');
      c.datetimeTz('createdAt').notNull();
      c.datetimeTz('updatedAt').notNull();
      c.string('createdById', { length: 64 }).notNull();
      c.string('updatedById', { length: 64 }).notNull();
      c.primary('id', { name: 'pk_md_units' });
      c.unique('code', { name: 'uq_md_units_code' });
    });
    await builder.createCollection('md_unit_catalog_lock', (c) => {
      c.string('id', { length: 32 }).notNull();
      c.datetimeTz('updatedAt').notNull();
      c.primary('id', { name: 'pk_md_unit_catalog_lock' });
    });
    const now = new Date();
    await query.insertInto('md_unit_catalog_lock').values({ id: 'catalog', updatedAt: now }).execute();
    // Preserve every existing value exactly; no implicit synonym/case conversion or material rewrite.
    const existing = await query.selectFrom('md_materials').select('unit').distinct().execute();
    for (const row of existing) {
      const code = String(row.unit);
      await query.insertInto('md_units').values({ id: randomUUID(), code, name: code, symbol: code, description: '', enabled: true, version: 1, createdAt: now, updatedAt: now, createdById: 'migration', updatedById: 'migration' }).execute();
    }
    await builder.alterCollection('md_materials', (c) => {
      c.foreignKey('unit', { name: 'fk_md_materials_unit', references: { collection: 'md_units', fields: ['code'] } });
      c.index('unit', { name: 'ix_md_materials_unit' });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('md_materials', (c) => {
      c.dropConstraint('fk_md_materials_unit');
      c.dropIndex('ix_md_materials_unit');
    });
    await builder.dropCollection('md_unit_catalog_lock');
    await builder.dropCollection('md_units');
  },
});
