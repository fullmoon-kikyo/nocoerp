// Layout adapted from NocoITAM domain-list.tsx at 87433c1 (Apache-2.0).
// Modified: existing material fields, Core DataTable, policy-bound APIs and host theme.
import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Link, Outlet } from 'react-router';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Filter,
  Plus,
  Upload,
} from 'lucide-react';
import {
  ApiClientError,
  resolveAppUrl,
  resolveListState,
} from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { DataTable, DataTableSearch } from '#components/data-table';
import { Button } from '#components/ui/button';
import { PendingButton } from '#components/pending-button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { Label } from '#components/ui/label';
import { RecordLink } from '#components/record-link';
import { RowActions } from '#components/row-actions';
import { useListData } from '#hooks/use-list-data';
import { useListLocation } from '#hooks/use-list-location';
import {
  readTableUrlState,
  useTableUrlState,
} from '#hooks/use-table-url-state';
import type {
  Material,
  MaterialCategory,
} from '../../../../shared/material-master-data.js';
import type { MaterialPageContext } from '../model.js';
import { MaterialError } from '../shared.js';
import { downloadCategoryCsv } from '../categories/model.js';

const sortColumns = ['name', 'code', 'updatedAt'];
const defaultSorting = [{ id: 'name', desc: false }];
export default function MaterialEntryPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const { params, setParams, active } = useListLocation();
  const q = params.get('q') ?? '';
  const categoryId = params.get('categoryId') ?? '';
  const enabled = params.get('enabled') ?? '';
  const parsed = readTableUrlState(params, {
    defaultPageSize: 20,
    sortColumns,
    defaultSorting,
  });
  const sort = parsed.sortingState[0] ?? defaultSorting[0];
  const query = new URLSearchParams({
    q,
    page: String(parsed.paginationState.pageIndex + 1),
    pageSize: String(parsed.paginationState.pageSize),
    sort: sort.id,
    order: sort.desc ? 'desc' : 'asc',
    ...(categoryId ? { categoryId } : {}),
    ...(enabled ? { enabled } : {}),
  });
  const records = useListData<{ data: Material[]; meta: { total: number } }>(
    `materialMaster/materials?${query}`,
    { active },
  );
  const categories = useListData<{ data: MaterialCategory[] }>(
    'materialMaster/categories',
    { active },
  );
  const table = useTableUrlState({
    active,
    defaultPageSize: 20,
    sortColumns,
    defaultSorting,
    rowCount: records.data?.meta.total,
    revision: records.revision,
  });
  const canCreate = useCan({
    resource: { type: 'composite', id: 'masterData.materials' },
    action: 'create',
  }).can;
  const canImport = useCan({
    resource: { type: 'composite', id: 'masterData.materials' },
    action: 'import',
  }).can;
  const canExport = useCan({
    resource: { type: 'composite', id: 'masterData.materials' },
    action: 'export',
  }).can;
  const canOpenCategories = useCan({
    resource: { type: 'page', id: 'materials.categories' },
    action: 'access',
  }).can;
  const [exporting, setExporting] = useState(false);
  const exportControllerRef = useRef<AbortController | null>(null);
  useEffect(() => () => exportControllerRef.current?.abort(), []);
  const [exportError, setExportError] = useState<unknown>();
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
  const clear = () =>
    setParams(
      (old) => {
        const next = new URLSearchParams(old);
        for (const key of ['q', 'categoryId', 'enabled', 'page'])
          next.delete(key);
        return next;
      },
      { replace: true },
    );
  const context: MaterialPageContext = {
    reload: () => {
      records.reload();
      categories.reload();
    },
    selectCategory: (id) => change('categoryId', id),
  };
  const categoryName = (id: string) =>
    categories.data?.data.find((item) => item.id === id)?.name ?? '—';
  const target = (row: Material) => ({
    pathname: `${encodeURIComponent(row.id)}/edit`,
    search: params.toString(),
  });
  const count = records.data?.meta.total ?? 0;
  const pages = Math.max(1, Math.ceil(count / parsed.paginationState.pageSize));
  const page = parsed.paginationState.pageIndex + 1;
  const exportCsv = async () => {
    if (exporting || !canExport) return;
    setExporting(true);
    setExportError(undefined);
    const controller = new AbortController();
    exportControllerRef.current = controller;
    try {
      const response = await fetch(
        resolveAppUrl(`/api/materialEntry/export?${query}`),
        { credentials: 'same-origin', signal: controller.signal },
      );
      if (!response.ok) {
        const payload: unknown = await response.json();
        const detail: unknown =
          payload && typeof payload === 'object'
            ? Reflect.get(payload, 'error')
            : undefined;
        const reason: unknown =
          detail && typeof detail === 'object'
            ? Reflect.get(detail, 'reason')
            : undefined;
        throw new ApiClientError('Export failed.', {
          status: response.status,
          reason: typeof reason === 'string' ? reason : undefined,
          method: 'GET',
          url: response.url,
          payload,
        });
      }
      downloadCategoryCsv(await response.blob(), 'materials.csv');
    } catch (error) {
      if (!controller.signal.aborted) setExportError(error);
    } finally {
      if (!controller.signal.aborted) setExporting(false);
    }
  };
  const columns: ColumnDef<Material>[] = [
    ...(['name', 'code'] as const).map((key): ColumnDef<Material> => ({
      accessorKey: key,
      header: ({ column }) => (
        <Button
          variant='ghost'
          size='sm'
          className='-ml-2 h-7 gap-1'
          onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
        >
          {t(`materials.${key}`)}
          {column.getIsSorted() === 'asc' ? (
            <ArrowUp className='size-3' />
          ) : column.getIsSorted() === 'desc' ? (
            <ArrowDown className='size-3' />
          ) : (
            <ArrowUpDown className='size-3 text-muted-foreground' />
          )}
        </Button>
      ),
      cell: ({ row }) => (
        <RecordLink
          to={target(row.original)}
          className={key === 'name' ? 'font-medium text-foreground' : undefined}
        >
          {row.original[key]}
        </RecordLink>
      ),
    })),
    {
      accessorKey: 'specification',
      header: t('materials.specification'),
      cell: ({ row }) => row.original.specification || '—',
    },
    {
      id: 'category',
      header: t('materials.categoryId'),
      cell: ({ row }) =>
        canOpenCategories &&
        categories.data?.data.some(
          (category) => category.id === row.original.categoryId,
        ) ? (
          <RecordLink
            to={{
              pathname: '/materials/categories',
              search: new URLSearchParams({
                selected: row.original.categoryId,
              }).toString(),
            }}
          >
            {categoryName(row.original.categoryId)}
          </RecordLink>
        ) : (
          categoryName(row.original.categoryId)
        ),
    },
    { accessorKey: 'unit', header: t('materials.unit') },
    {
      accessorKey: 'materialGrade',
      header: t('materials.materialGrade'),
      cell: ({ row }) => row.original.materialGrade || '—',
    },
    {
      accessorKey: 'enabled',
      header: t('materials.status'),
      cell: ({ row }) => (
        <span
          className={
            row.original.enabled ? 'text-foreground' : 'text-muted-foreground'
          }
        >
          {t(row.original.enabled ? 'materials.active' : 'materials.inactive')}
        </span>
      ),
    },
    {
      accessorKey: 'updatedAt',
      header: ({ column }) => (
        <Button
          variant='ghost'
          size='sm'
          className='-ml-2 h-7 gap-1'
          onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
        >
          {t('materials.updatedAt')}
          {column.getIsSorted() === 'asc' ? (
            <ArrowUp className='size-3' />
          ) : column.getIsSorted() === 'desc' ? (
            <ArrowDown className='size-3' />
          ) : (
            <ArrowUpDown className='size-3 text-muted-foreground' />
          )}
        </Button>
      ),
      cell: ({ row }) => (
        <span className='text-xs text-muted-foreground'>
          {new Date(row.original.updatedAt).toLocaleString(i18n.language, {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          })}
        </span>
      ),
    },
    {
      id: 'actions',
      header: () => <span className='sr-only'>{t('settings.actions')}</span>,
      cell: ({ row }) => (
        <RowActions
          label={t('materials.actionsFor', { name: row.original.name })}
          actions={[
            {
              key: 'open',
              label: t('materials.open'),
              render: <Link to={target(row.original)} />,
            },
          ]}
        />
      ),
    },
  ];
  const error = table.error ?? records.error ?? categories.error;
  const state = resolveListState(
    {
      data: error ? undefined : records.data?.data,
      error,
      isPending: !records.data && (records.loading || categories.loading),
    },
    records.data?.data.length ?? 0,
    Boolean(q || categoryId || enabled),
  );
  const busy = records.loading || !records.data || Boolean(error);
  return (
    <>
      <PageContainer className='space-y-6 md:p-6'>
        <PageHeader
          title={
            <span className='inline-flex items-center gap-2'>
              {t('materials.entry')}
              {records.data && !error && (
                <span className='rounded-full bg-muted px-2 py-0.5 font-sans text-xs font-medium tracking-normal text-muted-foreground'>
                  {count}
                </span>
              )}
            </span>
          }
          actions={
            <>
              <Popover>
                <PopoverTrigger
                  render={
                    <Button
                      variant='outline'
                      size='icon-sm'
                      className='relative max-md:min-h-8 max-md:min-w-8'
                      aria-label={t('materials.filter')}
                      title={t('materials.filter')}
                    />
                  }
                >
                  <Filter />
                  {(q || categoryId || enabled) && (
                    <span className='absolute -top-1 -right-1 size-2 rounded-full bg-primary' />
                  )}
                </PopoverTrigger>
                <PopoverContent
                  align='end'
                  className='w-80 max-w-[calc(100vw-2rem)] gap-4 p-4'
                >
                  <DataTableSearch
                    value={q}
                    label={t('materials.search')}
                    onSearch={(value) => change('q', value)}
                  />
                  <div className='grid gap-1.5'>
                    <Label htmlFor='entry-category'>
                      {t('materials.categoryId')}
                    </Label>
                    <Select
                      value={categoryId || 'all'}
                      onValueChange={(value) =>
                        change(
                          'categoryId',
                          value === 'all' ? '' : (value ?? ''),
                        )
                      }
                      items={[
                        { value: 'all', label: t('materials.allCategories') },
                        ...(categories.data?.data ?? []).map((category) => ({
                          value: category.id,
                          label: `${category.code} · ${category.name}`,
                        })),
                      ]}
                    >
                      <SelectTrigger id='entry-category' className='w-full'>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className='max-w-[min(var(--container-sm),var(--available-width))] [&_[data-slot=select-item]>:first-child]:whitespace-normal'>
                        <SelectItem value='all'>
                          {t('materials.allCategories')}
                        </SelectItem>
                        {categories.data?.data.map((category) => (
                          <SelectItem key={category.id} value={category.id}>
                            {category.code} · {category.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className='grid gap-1.5'>
                    <Label htmlFor='entry-enabled'>
                      {t('materials.status')}
                    </Label>
                    <Select
                      value={enabled || 'all'}
                      onValueChange={(value) =>
                        change('enabled', value === 'all' ? '' : (value ?? ''))
                      }
                      items={[
                        { value: 'all', label: t('materials.allStatuses') },
                        { value: 'true', label: t('materials.active') },
                        { value: 'false', label: t('materials.inactive') },
                      ]}
                    >
                      <SelectTrigger id='entry-enabled' className='w-full'>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value='all'>
                          {t('materials.allStatuses')}
                        </SelectItem>
                        <SelectItem value='true'>
                          {t('materials.active')}
                        </SelectItem>
                        <SelectItem value='false'>
                          {t('materials.inactive')}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {(q || categoryId || enabled) && (
                    <Button variant='outline' onClick={clear}>
                      {t('materials.clear')}
                    </Button>
                  )}
                </PopoverContent>
              </Popover>
              {canExport && (
                <PendingButton
                  variant='outline'
                  size='icon-sm'
                  className='max-md:min-h-8 max-md:min-w-8'
                  busy={exporting}
                  pendingIconOnly
                  onClick={() => {
                    void exportCsv();
                  }}
                  aria-label={t('materials.exportMaterials')}
                  title={t('materials.exportMaterials')}
                >
                  <Download />
                </PendingButton>
              )}
              {canImport && (
                <Button
                  variant='outline'
                  size='icon-sm'
                  className='max-md:min-h-8 max-md:min-w-8'
                  nativeButton={false}
                  render={
                    <Link
                      to={{ pathname: 'import', search: params.toString() }}
                    />
                  }
                  aria-label={t('materials.importMaterials')}
                  title={t('materials.importMaterials')}
                >
                  <Upload />
                </Button>
              )}
              {canCreate && (
                <Button
                  size='sm'
                  className='max-md:min-h-8'
                  nativeButton={false}
                  render={
                    <Link
                      to={{ pathname: 'create', search: params.toString() }}
                    />
                  }
                >
                  <Plus />
                  {t('materials.create')}
                </Button>
              )}
            </>
          }
        />
        <MaterialError error={exportError} />
        <DataTable
          {...table}
          columns={columns}
          data={records.data?.data ?? []}
          manualPagination
          manualSorting
          rowCount={count}
          getRowId={(row) => row.id}
          pagination={false}
          showSelectedCount={false}
          listState={state}
          loading={active && records.loading}
          onRetry={context.reload}
          onClearFilters={clear}
          className='gap-2 [&_[data-slot=table-container]]:bg-card [&_[data-slot=table-head]]:h-10.5 [&_[data-slot=table-head]]:px-3 [&_[data-slot=table-cell]]:h-11 [&_[data-slot=table-cell]]:px-3 [&_[data-slot=table-cell]]:py-1 [&_[data-slot=table-body]>tr]:border-0 [&_[data-slot=table-body]>tr:nth-child(even)]:bg-muted/40'
          getColumnLabel={(column) => t(`materials.${column.id}`)}
          renderCard={(row, card) => (
            <article className='grid min-w-0 gap-2 rounded-lg border bg-card p-4'>
              <div className='flex min-w-0 items-center justify-between gap-2'>
                <RecordLink
                  to={target(row.original)}
                  className='min-w-0 font-medium break-words'
                >
                  {row.original.name}
                </RecordLink>
                {card.actions}
              </div>
              <p className='text-sm break-words text-muted-foreground'>
                {row.original.code} · {row.original.specification || '—'}
              </p>
              <p className='text-sm break-words'>
                {categoryName(row.original.categoryId)} · {row.original.unit} ·{' '}
                {t(
                  row.original.enabled
                    ? 'materials.active'
                    : 'materials.inactive',
                )}
              </p>
            </article>
          )}
        />
        {records.data && !error && (
          <div
            className='flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground'
            aria-label={t('materials.entry')}
          >
            <span>
              {t('materials.range', {
                start: count
                  ? (page - 1) * parsed.paginationState.pageSize + 1
                  : 0,
                end: Math.min(page * parsed.paginationState.pageSize, count),
                total: count,
              })}
            </span>
            <div className='flex items-center gap-3'>
              <Select
                value={String(parsed.paginationState.pageSize)}
                disabled={busy}
                onValueChange={(value) =>
                  table.onPaginationChange({
                    pageIndex: 0,
                    pageSize: Number(value),
                  })
                }
              >
                <SelectTrigger
                  aria-label={t('dataTable.rowsPerPage')}
                  className='h-7 w-16'
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[10, 20, 50, 100].map((size) => (
                    <SelectItem key={size} value={String(size)}>
                      {size}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span>
                {t('dataTable.pageOf', {
                  page,
                  pageCount: pages,
                  defaultValue: '{{page}} / {{pages}}',
                })}
              </span>
              <div className='flex gap-1'>
                <Button
                  variant='outline'
                  size='icon-sm'
                  aria-label={t('dataTable.previousPage')}
                  disabled={busy || page <= 1}
                  onClick={() =>
                    table.onPaginationChange({
                      ...parsed.paginationState,
                      pageIndex: page - 2,
                    })
                  }
                >
                  <ChevronLeft />
                </Button>
                <Button
                  variant='outline'
                  size='icon-sm'
                  aria-label={t('dataTable.nextPage')}
                  disabled={busy || page >= pages}
                  onClick={() =>
                    table.onPaginationChange({
                      ...parsed.paginationState,
                      pageIndex: page,
                    })
                  }
                >
                  <ChevronRight />
                </Button>
              </div>
            </div>
          </div>
        )}
      </PageContainer>
      <Outlet context={context} />
    </>
  );
}
