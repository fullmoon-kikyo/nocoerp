import type { DatabaseConnection } from '@nocobase/db';
/** Serialize enable/disable with material assignment checks, including whole-file imports. */
export async function lockUnitCatalog(tx: DatabaseConnection) {
  await tx.query
    .updateTable('md_unit_catalog_lock')
    .set({ updatedAt: new Date() })
    .where('id', '=', 'catalog')
    .execute();
}
