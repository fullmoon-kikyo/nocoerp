import { randomUUID } from 'node:crypto';
import { buildFilter } from '@nocobase/repository-input';
import type { AppAuthorization } from '@nocobase/app-plugin-authorization/server';
import type { AuthorizationContext } from '@nocobase/authorization/core';
import type { DatabaseConnection } from '@nocobase/db';
import type {
  WarehouseInput,
  WarehouseNode,
  WarehouseEvent,
} from '../../shared/warehouses.js';
import { materialError } from '../material-master-data/service.js';
import { warehouseNodes, warehouseEvents } from './resources.js';

type StoredNode = WarehouseNode & { deletedAt: string | null };
type Actor = { id: string; name: string };
type Change = WarehouseEvent['changes'];
export function publicWarehouse(row: unknown): WarehouseNode {
  const { deletedAt: _deletedAt, ...node } = row as StoredNode;
  return node;
}
function activeNodes(input: { id?: string; parentId?: string } = {}) {
  return buildFilter((f) =>
    f.and([
      f.date('deletedAt').empty(),
      ...(input.id ? [f.string('id').eq(input.id)] : []),
      ...(input.parentId ? [f.string('parentId').eq(input.parentId)] : []),
    ]),
  );
}
export class WarehouseService {
  constructor(
    readonly connection: DatabaseConnection,
    readonly authorization: AppAuthorization,
  ) {}
  async repository(
    context: AuthorizationContext,
    action: string,
    tx = this.connection,
    collection = warehouseNodes,
  ) {
    const decision = await context.authorize({
      resource: { type: 'composite', id: 'masterData.warehouses' },
      action,
    });
    if (decision.effect === 'deny')
      throw materialError('AUTHORIZATION_DENIED', 'PERMISSION_DENIED');
    const policy = await this.authorization.database.policyFor(
      collection,
      context,
      { resource: 'masterData.warehouses', action },
    );
    return tx.repository(collection).withPolicy(policy);
  }
  async lock(tx: DatabaseConnection) {
    await tx.query
      .updateTable('md_warehouse_tree_lock')
      .set({ updatedAt: new Date() })
      .where('id', '=', 'tree')
      .execute();
  }
  async list(context: AuthorizationContext) {
    const repository = await this.repository(context, 'view');
    return (
      await repository.findMany({
        filter: activeNodes(),
        sort: (s) => [
          s.field('sortOrder').asc(),
          s.field('code').asc(),
          s.field('id').asc(),
        ],
      })
    ).map(publicWarehouse);
  }
  async one(
    context: AuthorizationContext,
    id: string,
    action = 'view',
    tx = this.connection,
    includeDeleted = false,
  ) {
    const row = await (
      await this.repository(context, action, tx)
    ).findOne({
      filter: includeDeleted ? { id } : activeNodes({ id }),
    });
    if (!row) throw materialError('WAREHOUSE_UNAVAILABLE', 'NOT_FOUND');
    return row as unknown as StoredNode;
  }
  /** Trusted structure-only reads enforce invariants without returning hidden sibling/ancestor data. */
  async structure(tx: DatabaseConnection) {
    return (await tx.repository(warehouseNodes).findMany({
      filter: activeNodes(),
      sort: (s) => [
        s.field('sortOrder').asc(),
        s.field('code').asc(),
        s.field('id').asc(),
      ],
    })) as unknown as StoredNode[];
  }
  path(id: string, rows: readonly StoredNode[]): StoredNode[] {
    const byId = new Map(rows.map((row) => [row.id, row]));
    const result: StoredNode[] = [];
    const seen = new Set<string>();
    let at: string | null = id;
    while (at) {
      if (seen.has(at))
        throw materialError('WAREHOUSE_CYCLE', 'INVALID_ARGUMENT', 'parentId');
      seen.add(at);
      const node = byId.get(at);
      if (!node) throw materialError('WAREHOUSE_UNAVAILABLE', 'NOT_FOUND');
      result.unshift(node);
      at = node.parentId;
      if (result.length > 32)
        throw materialError('WAREHOUSE_DEPTH', 'INVALID_ARGUMENT', 'parentId');
    }
    return result;
  }
  subtree(id: string, rows: readonly StoredNode[]): StoredNode[] {
    const selected = new Set([id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const row of rows)
        if (
          row.parentId &&
          selected.has(row.parentId) &&
          !selected.has(row.id)
        ) {
          selected.add(row.id);
          changed = true;
        }
    }
    return rows.filter((row) => selected.has(row.id));
  }
  async event(
    tx: DatabaseConnection,
    nodeId: string,
    kind: WarehouseEvent['kind'],
    actor: Actor,
    changes: Change,
  ) {
    // Append-only audit infrastructure; the owning node mutation has already been authorized.
    await tx.repository(warehouseEvents).createOne({
      values: {
        id: randomUUID(),
        nodeId,
        kind,
        actorId: actor.id,
        actorName: actor.name,
        changes,
        createdAt: new Date().toISOString(),
      },
    });
  }
  async create(
    context: AuthorizationContext,
    input: WarehouseInput,
    actor: Actor,
    id: string,
    tx: DatabaseConnection,
  ) {
    const repository = await this.repository(context, 'create', tx);
    await this.lock(tx);
    if ((input.kind === 'warehouse') !== (input.parentId === null))
      throw materialError(
        'WAREHOUSE_PARENT_KIND',
        'INVALID_ARGUMENT',
        'parentId',
      );
    if (input.kind === 'location' && input.address)
      throw materialError(
        'WAREHOUSE_ADDRESS_KIND',
        'INVALID_ARGUMENT',
        'address',
      );
    if (
      await tx
        .repository(warehouseNodes)
        .exists({ filter: { code: input.code } })
    )
      throw materialError('WAREHOUSE_CODE_EXISTS', 'ALREADY_EXISTS', 'code');
    const rows = await this.structure(tx);
    if (input.parentId) {
      await this.one(context, input.parentId, 'create', tx);
      const parents = this.path(input.parentId, rows);
      if (parents.length >= 32)
        throw materialError('WAREHOUSE_DEPTH', 'INVALID_ARGUMENT', 'parentId');
      if (input.enabled && parents.some((node) => !node.enabled))
        throw materialError(
          'WAREHOUSE_PARENT_DISABLED',
          'INVALID_ARGUMENT',
          'parentId',
        );
    }
    const now = new Date().toISOString();
    const record = (
      await repository.createOne({
        values: {
          ...input,
          id,
          sortOrder:
            Math.max(
              -1,
              ...rows
                .filter((row) => row.parentId === input.parentId)
                .map((row) => row.sortOrder),
            ) + 1,
          createdAt: now,
          updatedAt: now,
          createdById: actor.id,
          updatedById: actor.id,
        },
      })
    ).record;
    await this.event(tx, id, 'created', actor, {
      name: { before: null, after: input.name },
      kind: { before: null, after: input.kind },
    });
    return publicWarehouse(record);
  }
  async edit(
    context: AuthorizationContext,
    id: string,
    input: {
      name: string;
      address: string;
      description: string;
      enabled: boolean;
      expectedVersion: number;
    },
    actor: Actor,
    tx: DatabaseConnection,
  ) {
    const repository = await this.repository(context, 'edit', tx);
    await this.lock(tx);
    const before = await this.one(context, id, 'edit', tx);
    const rows = await this.structure(tx);
    if (before.kind === 'location' && input.address)
      throw materialError(
        'WAREHOUSE_ADDRESS_KIND',
        'INVALID_ARGUMENT',
        'address',
      );
    if (
      input.enabled &&
      this.path(id, rows)
        .slice(0, -1)
        .some((row) => !row.enabled)
    )
      throw materialError(
        'WAREHOUSE_PARENT_DISABLED',
        'INVALID_ARGUMENT',
        'enabled',
      );
    if (
      !input.enabled &&
      this.subtree(id, rows).some((row) => row.id !== id && row.enabled)
    )
      throw materialError('WAREHOUSE_ACTIVE_CHILDREN', 'ALREADY_EXISTS');
    const { expectedVersion, ...values } = input;
    const updated = (
      await repository.updateOne({
        filter: activeNodes({ id }),
        ifVersion: expectedVersion,
        values: {
          ...values,
          updatedAt: new Date().toISOString(),
          updatedById: actor.id,
        },
      })
    ).record;
    const changes = Object.fromEntries(
      (['name', 'address', 'description', 'enabled'] as const)
        .filter((key) => before[key] !== input[key])
        .map((key) => [key, { before: before[key], after: input[key] }]),
    );
    await this.event(tx, id, 'updated', actor, changes);
    return publicWarehouse(updated);
  }
  async move(
    context: AuthorizationContext,
    id: string,
    input: { parentId: string | null; index: number; expectedVersion: number },
    actor: Actor,
    tx: DatabaseConnection,
  ) {
    const repository = await this.repository(context, 'move', tx);
    await this.lock(tx);
    const current = await this.one(context, id, 'move', tx);
    if (current.version !== input.expectedVersion)
      throw materialError('WAREHOUSE_VERSION_CONFLICT', 'ALREADY_EXISTS');
    if ((current.kind === 'warehouse') !== (input.parentId === null))
      throw materialError(
        'WAREHOUSE_PARENT_KIND',
        'INVALID_ARGUMENT',
        'parentId',
      );
    if (current.parentId) await this.one(context, current.parentId, 'move', tx);
    if (input.parentId) await this.one(context, input.parentId, 'move', tx);
    const rows = await this.structure(tx);
    const subtree = this.subtree(id, rows);
    if (input.parentId && subtree.some((row) => row.id === input.parentId))
      throw materialError('WAREHOUSE_CYCLE', 'INVALID_ARGUMENT', 'parentId');
    const movedStructure = rows.map((row) =>
      row.id === id ? { ...row, parentId: input.parentId } : row,
    );
    for (const row of subtree) {
      await this.one(context, row.id, 'move', tx);
      const path = this.path(row.id, movedStructure);
      if (row.enabled && path.slice(0, -1).some((parent) => !parent.enabled))
        throw materialError(
          'WAREHOUSE_PARENT_DISABLED',
          'INVALID_ARGUMENT',
          'parentId',
        );
    }
    const targets = rows.filter(
      (row) => row.id !== id && row.parentId === input.parentId,
    );
    if (input.index > targets.length)
      throw materialError(
        'WAREHOUSE_POSITION_INVALID',
        'INVALID_ARGUMENT',
        'index',
      );
    targets.splice(input.index, 0, current);
    const old =
      current.parentId === input.parentId
        ? []
        : rows.filter(
            (row) => row.id !== id && row.parentId === current.parentId,
          );
    const updates = [
      ...old.map((row, index) => ({ row, index, parentId: current.parentId })),
      ...targets.map((row, index) => ({
        row,
        index,
        parentId: input.parentId,
      })),
    ].filter(
      ({ row, index, parentId }) =>
        row.id === id || row.sortOrder !== index || row.parentId !== parentId,
    );
    for (const { row } of updates)
      if (!(await repository.findOne({ filter: activeNodes({ id: row.id }) })))
        throw materialError('WAREHOUSE_SCOPE_INCOMPLETE', 'PERMISSION_DENIED');
    let result: unknown;
    for (const { row, index, parentId } of updates) {
      const updated = (
        await repository.updateOne({
          filter: activeNodes({ id: row.id }),
          ifVersion: row.version,
          values: {
            parentId,
            sortOrder: index,
            updatedAt: new Date().toISOString(),
            updatedById: actor.id,
          },
        })
      ).record;
      if (row.id === id) result = updated;
    }
    await this.event(tx, id, 'moved', actor, {
      parentId: { before: current.parentId, after: input.parentId },
      sortOrder: { before: current.sortOrder, after: input.index },
    });
    return publicWarehouse(result);
  }
  async remove(
    context: AuthorizationContext,
    id: string,
    expectedVersion: number,
    actor: Actor,
    tx: DatabaseConnection,
  ) {
    const repository = await this.repository(context, 'delete', tx);
    await this.lock(tx);
    const before = await this.one(context, id, 'delete', tx);
    if (
      await tx
        .repository(warehouseNodes)
        .exists({ filter: activeNodes({ parentId: id }) })
    )
      throw materialError('WAREHOUSE_IN_USE', 'ALREADY_EXISTS');
    const now = new Date().toISOString();
    await repository.updateOne({
      filter: activeNodes({ id }),
      ifVersion: expectedVersion,
      values: { deletedAt: now, updatedAt: now, updatedById: actor.id },
    });
    await this.event(tx, id, 'deleted', actor, {
      name: { before: before.name, after: null },
    });
    return { id, deleted: true };
  }
  async history(
    context: AuthorizationContext,
    id: string,
    page: number,
    pageSize: number,
  ) {
    await this.one(context, id);
    const repository = await this.repository(
      context,
      'view',
      this.connection,
      warehouseEvents,
    );
    const data = await repository.findMany({
      filter: { nodeId: id },
      sort: (s) => [s.field('createdAt').desc(), s.field('id').desc()],
      offset: (page - 1) * pageSize,
      limit: pageSize,
    });
    const total = await repository.count({ filter: { nodeId: id } });
    return { data, meta: { page, pageSize, total } };
  }
}
