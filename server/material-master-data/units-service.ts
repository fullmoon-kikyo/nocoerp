import { buildFilter } from '@nocobase/repository-input';
import type { AuthorizationContext } from '@nocobase/authorization/core';
import type { DatabaseConnection } from '@nocobase/db';
import type { MaterialUnit, UnitInput } from '../../shared/material-units.js';
import { materialError, MaterialMasterDataService } from './service.js';
import { unitCollection } from './units-resources.js';

import { lockUnitCatalog } from './units-storage.js';
export class MaterialUnitService {
  constructor(readonly base: MaterialMasterDataService) {}
  async repository(
    context: AuthorizationContext,
    action: string,
    tx = this.base.connection,
  ) {
    const decision = await context.authorize({
      resource: { type: 'composite', id: 'masterData.units' },
      action,
    });
    if (decision.effect === 'deny')
      throw materialError('AUTHORIZATION_DENIED', 'PERMISSION_DENIED');
    const policy = await this.base.authorization.database.policyFor(
      unitCollection,
      context,
      { resource: 'masterData.units', action },
    );
    return tx.repository(unitCollection).withPolicy(policy);
  }
  async one(
    context: AuthorizationContext,
    id: string,
    action = 'view',
    tx = this.base.connection,
  ) {
    const row = await (
      await this.repository(context, action, tx)
    ).findOne({ filter: { id } });
    if (!row) throw materialError('UNIT_NOT_FOUND', 'NOT_FOUND');
    return row as unknown as MaterialUnit;
  }
  async list(
    context: AuthorizationContext,
    query: {
      q: string;
      enabled?: 'true' | 'false';
      page: number;
      pageSize: number;
    },
  ) {
    const repository = await this.repository(context, 'view');
    const filter = buildFilter((f) =>
      f.and([
        ...(query.q
          ? [
              f.or(
                ['code', 'name', 'symbol'].map((key) =>
                  f.string(key).includes(query.q, { mode: 'insensitive' }),
                ),
              ),
            ]
          : []),
        ...(query.enabled
          ? [
              query.enabled === 'true'
                ? f.boolean('enabled').isTrue()
                : f.boolean('enabled').isFalse(),
            ]
          : []),
      ]),
    );
    const [data, total] = await Promise.all([
      repository.findMany({
        filter,
        sort: (s) => [s.field('code').asc(), s.field('id').asc()],
        offset: (query.page - 1) * query.pageSize,
        limit: query.pageSize,
      }),
      repository.count({ filter }),
    ]);
    return {
      data,
      meta: { total, page: query.page, pageSize: query.pageSize },
    };
  }
  async save(
    context: AuthorizationContext,
    input: UnitInput | Omit<UnitInput, 'code'>,
    actor: string,
    id: string,
    tx: DatabaseConnection,
    expectedVersion?: number,
  ) {
    const action = expectedVersion === undefined ? 'create' : 'edit';
    const repository = await this.repository(context, action, tx);
    await lockUnitCatalog(tx);
    if (expectedVersion !== undefined) {
      await this.one(context, id, 'edit', tx);
      return (
        await repository.updateOne({
          filter: { id },
          ifVersion: expectedVersion,
          values: {
            ...input,
            updatedAt: new Date().toISOString(),
            updatedById: actor,
          },
        })
      ).record;
    }
    const code = 'code' in input ? input.code : '';
    if (await tx.repository(unitCollection).exists({ filter: { code } }))
      throw materialError('UNIT_CODE_EXISTS', 'ALREADY_EXISTS', 'code');
    const now = new Date().toISOString();
    return (
      await repository.createOne({
        values: {
          ...input,
          id,
          createdAt: now,
          updatedAt: now,
          createdById: actor,
          updatedById: actor,
        },
      })
    ).record;
  }
}
