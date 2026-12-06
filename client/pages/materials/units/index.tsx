import type { ColumnDef } from '@tanstack/react-table';
import { Link, Outlet } from 'react-router';
import { Plus } from 'lucide-react';
import { resolveListState } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import {
  DataTable,
  DataTableSearch,
  DataTableFilter,
} from '#components/data-table';
import { Button } from '#components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { RecordLink } from '#components/record-link';
import { RowActions } from '#components/row-actions';
import { StatusBadge } from '#components/status-badge';
import { useListData } from '#hooks/use-list-data';
import { useListLocation } from '#hooks/use-list-location';
import {
  readTableUrlState,
  useTableUrlState,
} from '#hooks/use-table-url-state';
import type { MaterialUnit } from '../../../../shared/material-units.js';

export default function MaterialUnitsPage() {
  const { t } = useTranslation();
  const { params, setParams, active } = useListLocation();
  const q = params.get('q') ?? '';
  const enabled = params.get('enabled') ?? '';
  const parsed = readTableUrlState(params, {
    defaultPageSize: 20,
    sortColumns: [],
  });
  const query = new URLSearchParams({
    q,
    page: String(parsed.paginationState.pageIndex + 1),
    pageSize: String(parsed.paginationState.pageSize),
    ...(enabled ? { enabled } : {}),
  });
  const records = useListData<{
    data: MaterialUnit[];
    meta: { total: number };
  }>(`materialUnits?${query}`, { active });
  const table = useTableUrlState({
    active,
    defaultPageSize: 20,
    sortColumns: [],
    rowCount: records.data?.meta.total,
    revision: records.revision,
  });
  const canCreate = useCan({
    resource: { type: 'composite', id: 'masterData.units' },
    action: 'create',
  }).can;
  const target = (unit: MaterialUnit) => ({
    pathname: `${unit.id}/edit`,
    search: params.toString(),
  });
  const columns: ColumnDef<MaterialUnit>[] = [
    {
      accessorKey: 'code',
      header: t('units.code'),
      cell: ({ row }) => (
        <RecordLink to={target(row.original)}>{row.original.code}</RecordLink>
      ),
    },
    { accessorKey: 'name', header: t('units.name') },
    { accessorKey: 'symbol', header: t('units.symbol') },
    {
      accessorKey: 'description',
      header: t('units.descriptionLabel'),
      cell: ({ row }) => (
        <span
          className='inline-block max-w-80 truncate align-middle'
          title={row.original.description}
        >
          {row.original.description || '—'}
        </span>
      ),
    },
    {
      accessorKey: 'enabled',
      header: t('units.enabled'),
      cell: ({ row }) => (
        <StatusBadge tone={row.original.enabled ? 'success' : 'neutral'}>
          {t(row.original.enabled ? 'units.active' : 'units.inactive')}
        </StatusBadge>
      ),
    },
    {
      id: 'actions',
      header: () => <span className='sr-only'>{t('settings.actions')}</span>,
      cell: ({ row }) => (
        <RowActions
          label={t('units.actionsFor', { name: row.original.name })}
          actions={[
            {
              key: 'open',
              label: t('units.open'),
              render: <Link to={target(row.original)} />,
            },
          ]}
        />
      ),
    },
  ];
  const change = (key: string, value: string) =>
    setParams(
      (old) => {
        const next = new URLSearchParams(old);
        next.delete('page');
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  const error = table.error ?? records.error;
  const listState = resolveListState(
    {
      data: error ? undefined : records.data?.data,
      error,
      isPending: !records.data && records.loading,
    },
    records.data?.data.length ?? 0,
    Boolean(q || enabled),
  );
  return (
    <>
      <PageContainer>
        <PageHeader
          title={t('units.title')}
          description={t('units.description')}
          actions={
            canCreate ? (
              <Button
                nativeButton={false}
                render={
                  <Link
                    to={{ pathname: 'create', search: params.toString() }}
                  />
                }
              >
                <Plus />
                {t('units.create')}
              </Button>
            ) : undefined
          }
        />
        <DataTable
          {...table}
          data={records.data?.data ?? []}
          columns={columns}
          getRowId={(row) => row.id}
          manualPagination
          rowCount={records.data?.meta.total}
          showSelectedCount={false}
          listState={listState}
          loading={active && records.loading}
          onRetry={records.reload}
          search={
            <DataTableSearch
              value={q}
              label={t('units.search')}
              onSearch={(value) => change('q', value)}
            />
          }
          filters={
            <DataTableFilter label={t('units.enabled')}>
              <Select
                value={enabled || 'all'}
                items={[
                  { value: 'all', label: t('units.allStatuses') },
                  { value: 'true', label: t('units.active') },
                  { value: 'false', label: t('units.inactive') },
                ]}
                onValueChange={(value) =>
                  change('enabled', value === 'all' ? '' : (value ?? ''))
                }
              >
                <SelectTrigger
                  className='w-full'
                  aria-label={t('units.enabled')}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value='all'>{t('units.allStatuses')}</SelectItem>
                  <SelectItem value='true'>{t('units.active')}</SelectItem>
                  <SelectItem value='false'>{t('units.inactive')}</SelectItem>
                </SelectContent>
              </Select>
            </DataTableFilter>
          }
          filterCount={enabled ? 1 : 0}
          onClearFilters={() =>
            setParams(new URLSearchParams(), { replace: true })
          }
          summary={
            records.data
              ? t('units.count', { count: records.data.meta.total })
              : undefined
          }
          renderCard={(row, card) => (
            <article className='grid min-w-0 gap-3 rounded-lg border bg-card p-4'>
              <div className='flex min-w-0 items-start justify-between gap-2'>
                <RecordLink
                  className='min-w-0 break-words'
                  to={target(row.original)}
                >
                  {row.original.code}
                </RecordLink>
                {card.actions}
              </div>
              <p className='font-medium break-words'>
                {row.original.name} · {row.original.symbol}
              </p>
              <p className='text-sm break-words text-muted-foreground'>
                {row.original.description || '—'}
              </p>
              <StatusBadge tone={row.original.enabled ? 'success' : 'neutral'}>
                {t(row.original.enabled ? 'units.active' : 'units.inactive')}
              </StatusBadge>
            </article>
          )}
        />
      </PageContainer>
      <Outlet context={{ reload: records.reload }} />
    </>
  );
}
