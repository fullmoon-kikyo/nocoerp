import type { ColumnDef } from '@tanstack/react-table';
import { resolveListState } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { DataTable } from '#components/data-table';
import { Button } from '#components/ui/button';
import { StatusBadge } from '#components/status-badge';
import { ListFeedback, ListFeedbackActions } from '#components/list-feedback';
import { useListData } from '#hooks/use-list-data';
import type {
  WarehouseNode,
  WarehouseEvent,
} from '../../../../shared/warehouses.js';
export function WarehouseChildren({
  rows,
  select,
}: {
  rows: WarehouseNode[];
  select: (id: string) => void;
}) {
  const { t } = useTranslation();
  const columns: ColumnDef<WarehouseNode>[] = [
    {
      accessorKey: 'name',
      header: t('warehouses.name'),
      cell: ({ row }) => (
        <Button
          variant='link'
          className='h-auto p-0'
          onClick={() => select(row.original.id)}
        >
          {row.original.name}
        </Button>
      ),
    },
    { accessorKey: 'code', header: t('warehouses.code') },
    {
      accessorKey: 'enabled',
      header: t('warehouses.enabled'),
      cell: ({ row }) => (
        <StatusBadge tone={row.original.enabled ? 'success' : 'neutral'}>
          {t(
            row.original.enabled ? 'warehouses.active' : 'warehouses.inactive',
          )}
        </StatusBadge>
      ),
    },
  ];
  return (
    <DataTable
      columns={columns}
      data={rows}
      getRowId={(row) => row.id}
      showSelectedCount={false}
      actionsColumnId={null}
      pageSize={10}
      emptyMessage={t('warehouses.noChildren')}
      renderCard={(row) => (
        <article className='grid min-w-0 gap-2 rounded-lg border p-3'>
          <Button
            variant='link'
            className='h-auto min-h-8 justify-start p-0 whitespace-normal text-left'
            onClick={() => select(row.original.id)}
          >
            {row.original.name}
          </Button>
          <p className='text-sm break-words'>
            {row.original.code} ·{' '}
            {t(
              row.original.enabled
                ? 'warehouses.active'
                : 'warehouses.inactive',
            )}
          </p>
        </article>
      )}
    />
  );
}
export function WarehouseHistory({
  id,
  active,
  page,
  setPage,
  rows,
}: {
  id: string;
  active: boolean;
  page: number;
  setPage: (page: number) => void;
  rows: WarehouseNode[];
}) {
  const { t, i18n } = useTranslation();
  const history = useListData<{
    data: WarehouseEvent[];
    meta: { total: number };
  }>(`warehouseNodes/${id}/history?page=${page}&pageSize=10`, { active });
  const state = resolveListState(
    {
      data: history.data?.data,
      error: history.error,
      isPending: !history.data && history.loading,
    },
    history.data?.data.length ?? 0,
    false,
  );
  const display = (key: string, value: unknown): string => {
    if (value === null || value === undefined || value === '') return '—';
    if (key === 'parentId')
      return (
        rows.find((row) => row.id === value)?.name ??
        t('warehouses.unavailable')
      );
    if (key === 'kind')
      return t(
        value === 'warehouse' ? 'warehouses.warehouse' : 'warehouses.location',
      );
    if (key === 'enabled')
      return t(value ? 'warehouses.active' : 'warehouses.inactive');
    if (key === 'sortOrder' && typeof value === 'number')
      return String(value + 1);
    return typeof value === 'string' || typeof value === 'number'
      ? String(value)
      : (JSON.stringify(value) ?? '—');
  };
  const pages = Math.max(1, Math.ceil((history.data?.meta.total ?? 0) / 10));
  return (
    <div className='grid gap-4'>
      <ListFeedbackActions
        state={state}
        onRetry={history.reload}
        busy={history.loading}
      />
      <ListFeedback state={state} empty={t('warehouses.noHistory')}>
        <ol className='grid gap-4'>
          {history.data?.data.map((event) => (
            <li
              key={event.id}
              className='grid min-w-0 gap-2 border-l-2 border-border pl-3'
            >
              <header className='flex flex-wrap items-center gap-x-3 gap-y-1 text-sm'>
                <span className='font-medium'>{event.actorName || '—'}</span>
                <span>
                  {t(
                    event.kind === 'created'
                      ? 'warehouses.created'
                      : event.kind === 'updated'
                        ? 'warehouses.updated'
                        : event.kind === 'moved'
                          ? 'warehouses.movedEvent'
                          : 'warehouses.deletedEvent',
                  )}
                </span>
                <time
                  className='text-xs text-muted-foreground'
                  dateTime={event.createdAt}
                >
                  {new Date(event.createdAt).toLocaleString(i18n.language)}
                </time>
              </header>
              <dl className='grid gap-1'>
                {Object.entries(event.changes).map(([key, change]) => (
                  <div className='grid min-w-0 gap-1 text-xs' key={key}>
                    <dt className='font-medium'>
                      {t(`warehouses.${key === 'parentId' ? 'parent' : key}`)}
                    </dt>
                    <dd className='min-w-0 whitespace-pre-wrap break-words text-muted-foreground'>
                      {display(key, change.before)} →{' '}
                      {display(key, change.after)}
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ol>
      </ListFeedback>
      {history.data && !history.error && (
        <div className='flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground'>
          <span>{t('dataTable.pageOf', { page, pageCount: pages })}</span>
          <div className='flex gap-2'>
            <Button
              size='sm'
              variant='outline'
              disabled={history.loading || page <= 1}
              onClick={() => setPage(page - 1)}
            >
              {t('dataTable.previousPage')}
            </Button>
            <Button
              size='sm'
              variant='outline'
              disabled={history.loading || page >= pages}
              onClick={() => setPage(page + 1)}
            >
              {t('dataTable.nextPage')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
