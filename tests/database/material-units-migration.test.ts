import path from 'node:path';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';
const id = '40000000-0000-4000-8000-000000000001';
const now = new Date('2026-01-01T00:00:00Z');
describeMigration('202612050001_material_units', {
  sources: [
    {
      packageName: 'material-units-migration-test',
      directory: path.resolve(
        import.meta.dirname,
        '../../database/main/migrations',
      ),
    },
  ],
  before: async ({ connection }) => {
    await connection.query
      .insertInto('md_material_categories')
      .values({
        id,
        code: 'EXISTING',
        name: 'Existing',
        parentId: null,
        version: 1,
        sortOrder: 0,
        description: '',
        createdAt: now,
        updatedAt: now,
        createdById: 'test',
        updatedById: 'test',
      })
      .execute();
    for (const [index, unit] of ['kg', 'KG', '平方 毫米'].entries())
      await connection.query
        .insertInto('md_materials')
        .values({
          id: `40000000-0000-4000-8000-${String(index + 2).padStart(12, '0')}`,
          code: `OLD-${index}`,
          name: `Old material ${index}`,
          categoryId: id,
          unit,
          specification: '',
          drawingNumber: '',
          materialGrade: '',
          remarks: '',
          enabled: true,
          version: 4,
          createdAt: now,
          updatedAt: now,
          createdById: 'test',
          updatedById: 'test',
        })
        .execute();
  },
  up: async ({ connection, expectCollection }) => {
    await expectCollection('md_units').toHaveIndex(['code'], { unique: true });
    await expectCollection('md_materials').toHaveForeignKey(
      ['unit'],
      'md_units',
    );
    const units = await connection.repository('md_units').findMany();
    expect(units.map((unit) => unit.code).sort()).toEqual(
      ['kg', 'KG', '平方 毫米'].sort(),
    );
    const materials = await connection.repository('md_materials').findMany();
    expect(materials.every((row) => row.version === 4)).toBe(true);
    expect(materials.map((row) => row.unit).sort()).toEqual(
      ['kg', 'KG', '平方 毫米'].sort(),
    );
    expect(await connection.repository('md_unit_catalog_lock').count()).toBe(1);
  },
  down: async ({ connection, expectCollection }) => {
    await expectCollection('md_units').not.toExist();
    await expectCollection('md_unit_catalog_lock').not.toExist();
    const retained = await connection.repository('md_materials').findMany();
    expect(retained).toHaveLength(3);
    expect(retained.every((row) => row.version === 4)).toBe(true);
  },
});
