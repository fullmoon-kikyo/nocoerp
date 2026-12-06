import { randomUUID } from 'node:crypto';
import type { AuthorizationContext } from '@nocobase/authorization/core';
import type { DatabaseConnection } from '@nocobase/db';
import { materialInputSchema } from '../../shared/material-master-data.js';
import { parseCsv, toCsv, CategoryCsvError } from './category-csv.js';
import { categoryCollection, materialCollection } from './resources.js';
import { MaterialMasterDataService, materialError } from './service.js';

export const materialCsvColumns = [
  'code',
  'name',
  'categoryCode',
  'unit',
  'specification',
  'drawingNumber',
  'materialGrade',
  'enabled',
  'remarks',
] as const;
export class MaterialCsvService {
  constructor(readonly base: MaterialMasterDataService) {}
  async import(
    context: AuthorizationContext,
    csv: string,
    actor: string,
    tx: DatabaseConnection,
  ) {
    let table;
    try {
      table = parseCsv(csv);
    } catch (error) {
      if (error instanceof CategoryCsvError)
        throw materialError('MATERIAL_CSV_INVALID', 'INVALID_ARGUMENT');
      throw error;
    }
    if (
      table.rows.length < 1 ||
      table.rows.length > 500 ||
      table.columns.length !== materialCsvColumns.length ||
      materialCsvColumns.some((key) => !table.columns.includes(key))
    )
      throw materialError('MATERIAL_CSV_INVALID', 'INVALID_ARGUMENT');
    const categories = await (
      await this.base.repository(
        categoryCollection,
        context,
        'materialImport',
        tx,
      )
    ).findMany();
    const codes = new Set<string>();
    const inputs = table.rows.map((row, index) => {
      const { categoryCode, enabled, ...rest } = row;
      const category = categories.find(
        (category) => category.code === categoryCode,
      );
      const parsed = materialInputSchema.safeParse({
        ...rest,
        categoryId: category?.id,
        enabled: enabled === 'true',
      });
      if (
        !parsed.success ||
        !['true', 'false'].includes(enabled) ||
        codes.has(row.code)
      )
        throw materialError(
          'MATERIAL_CSV_INVALID',
          'INVALID_ARGUMENT',
          `rows.${index + 2}`,
        );
      codes.add(row.code);
      return parsed.data;
    });
    const ids: string[] = [];
    for (const input of inputs) {
      const id = randomUUID();
      await this.base.saveMaterial(
        context,
        input,
        actor,
        id,
        tx,
        undefined,
        'import',
      );
      ids.push(id);
    }
    return { ids, count: ids.length };
  }
  async export(
    context: AuthorizationContext,
    query: Parameters<MaterialMasterDataService['list']>[1],
  ) {
    // Bound export size; never silently return a partial file.
    const result = await this.base.list(
      context,
      { ...query, page: 1, pageSize: 10001 },
      'export',
    );
    if (result.meta.total > 10000)
      throw materialError('MATERIAL_EXPORT_LIMIT', 'INVALID_ARGUMENT');
    const categories = await (
      await this.base.repository(categoryCollection, context, 'materialExport')
    ).findMany();
    return toCsv(
      materialCsvColumns,
      result.data.map((row) => ({
        ...row,
        categoryCode:
          categories.find((category) => category.id === row.categoryId)?.code ??
          '',
      })),
    );
  }
  async authorizeReplay(context: AuthorizationContext, ids: string[]) {
    const repository = await this.base.repository(
      materialCollection,
      context,
      'import',
    );
    for (const id of ids)
      if (!(await repository.findOne({ filter: { id } })))
        throw materialError('REPLAY_FORBIDDEN', 'PERMISSION_DENIED');
  }
}
