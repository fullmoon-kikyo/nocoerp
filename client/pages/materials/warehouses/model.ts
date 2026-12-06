import { useCan } from '@nocobase/app-plugin-authorization/client';
import type { WarehouseNode } from '../../../../shared/warehouses.js';
export interface WarehouseContext {
  rows: WarehouseNode[];
  reload: () => void;
  selectNode: (id: string) => void;
}
export function useWarehousePermission(action: string) {
  const decision = useCan({
    resource: { type: 'composite', id: 'masterData.warehouses' },
    action,
  });
  return decision.can && !decision.isPending;
}
export function nodePath(node: WarehouseNode, rows: readonly WarehouseNode[]) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const parts: string[] = [];
  const seen = new Set<string>();
  let at: WarehouseNode | undefined = node;
  while (at && !seen.has(at.id)) {
    seen.add(at.id);
    parts.unshift(at.name);
    at = at.parentId ? byId.get(at.parentId) : undefined;
  }
  return parts.join(' / ');
}
export function filterTree(rows: readonly WarehouseNode[], q: string) {
  const query = q.trim().toLocaleLowerCase();
  if (!query) return rows;
  const byId = new Map(rows.map((row) => [row.id, row]));
  const visible = new Set<string>();
  for (const row of rows)
    if (`${row.code} ${row.name}`.toLocaleLowerCase().includes(query)) {
      let at: WarehouseNode | undefined = row;
      while (at && !visible.has(at.id)) {
        visible.add(at.id);
        at = at.parentId ? byId.get(at.parentId) : undefined;
      }
    }
  return rows.filter((row) => visible.has(row.id));
}
