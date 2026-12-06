import { useState } from 'react';
import { Link, Outlet } from 'react-router';
import {
  Filter,
  Plus,
  FolderTree,
  ChevronsUpDown,
  ChevronsDownUp,
} from 'lucide-react';
import {
  resolveListState,
  useApiClient,
  useSubmission,
  useToaster,
} from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  TreeMasterPage,
  TreeMasterColumns,
  TreeMasterDetailColumns,
} from '#components/tree-master-workspace/index';
import {
  TreeView,
  type TreeMove,
} from '#components/tree-master-workspace/tree-view';
import { PageHeader } from '#components/page-header';
import { DataTableSearch } from '#components/data-table';
import { ListFeedback, ListFeedbackActions } from '#components/list-feedback';
import { RefreshIndicator } from '#components/loading';
import { Button } from '#components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { Badge } from '#components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#components/ui/collapsible';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#components/ui/tabs';
import { RowActions, type RowAction } from '#components/row-actions';
import { StatusBadge } from '#components/status-badge';
import { useListData } from '#hooks/use-list-data';
import { useListLocation } from '#hooks/use-list-location';
import { ConfirmAction } from '../../settings/shared.js';
import type { WarehouseNode } from '../../../../shared/warehouses.js';
import { WarehouseError, InfoField, InfoGroup } from './shared.js';
import {
  filterTree,
  nodePath,
  useWarehousePermission,
  type WarehouseContext,
} from './model.js';
import { WarehouseChildren, WarehouseHistory } from './related.js';

export default function WarehousesPage() {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const { session } = useAuthentication();
  const { params, setParams, active } = useListLocation();
  const records = useListData<{ data: WarehouseNode[] }>('warehouseNodes', {
    active,
  });
  const rows = records.data?.data ?? [];
  const [expanded, setExpanded] = useState(true);
  const [treeOpen, setTreeOpen] = useState(false);
  const [error, setError] = useState<unknown>();
  const [removing, setRemoving] = useState<WarehouseNode>();
  const canCreate = useWarehousePermission('create');
  const canEdit = useWarehousePermission('edit');
  const canMove = useWarehousePermission('move');
  const canDelete = useWarehousePermission('delete');
  const movement = useSubmission({
    scope: `${session?.user.id}:warehouses:drag`,
  });
  const deletion = useSubmission({
    scope: `${session?.user.id}:warehouses:delete`,
  });
  const set = (changes: Record<string, string | undefined>) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        for (const [key, value] of Object.entries(changes)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace: true },
    );
  const select = (id: string) => {
    set({ selected: id, historyPage: undefined, page: undefined });
    setTreeOpen(false);
    setError(undefined);
  };
  const first = rows.find((row) => !row.parentId) ?? rows[0];
  const id = params.get('selected') ?? first?.id ?? '';
  const selected = rows.find((row) => row.id === id);
  const q = params.get('q') ?? '';
  const visible = filterTree(rows, q);
  const tab = params.get('tab') === 'children' ? 'children' : 'history';
  const historyNumber = Number(params.get('historyPage'));
  const historyPage =
    Number.isSafeInteger(historyNumber) && historyNumber > 0
      ? historyNumber
      : 1;
  const link = (path: string, parentId?: string) => {
    const search = new URLSearchParams(params);
    if (parentId) search.set('parentId', parentId);
    else search.delete('parentId');
    return { pathname: path, search: search.toString() };
  };
  const move = async (input: TreeMove) => {
    if (!canMove) return;
    const node = rows.find((row) => row.id === input.id);
    if (!node) return;
    setError(undefined);
    try {
      const result = await movement.run(
        { ...input, expectedVersion: node.version },
        (key, signal, snapshot) =>
          api.request({
            path: `warehouseNodes/${snapshot.id}/move`,
            method: 'POST',
            signal,
            headers: { 'Idempotency-Key': key },
            json: {
              parentId: snapshot.parentId,
              index: snapshot.index,
              expectedVersion: snapshot.expectedVersion,
            },
          }),
      );
      if (result) {
        records.reload();
        toaster.show({
          type: 'success',
          title: t('warehouses.moved', { name: node.name }),
        });
      }
    } catch (error) {
      setError(error);
    }
  };
  const actions = (node: WarehouseNode): RowAction[] => [
    ...(canEdit
      ? [
          {
            key: 'edit',
            label: t('warehouses.edit'),
            render: <Link to={link(`${node.id}/edit`)} />,
          },
        ]
      : []),
    ...(canMove
      ? [
          {
            key: 'move',
            label: t('warehouses.move'),
            render: <Link to={link(`${node.id}/move`)} />,
          },
        ]
      : []),
    ...(canDelete
      ? [
          {
            key: 'delete',
            label: t('warehouses.delete'),
            destructive: true,
            onClick: () => {
              setRemoving(node);
              setError(undefined);
            },
          },
        ]
      : []),
  ];
  const tree = (
    <TreeView
      key={expanded ? 'expanded' : 'collapsed'}
      bare
      nodes={visible.map((row) => ({
        id: row.id,
        parentId: row.parentId,
        label: row.name,
        sort: row.sortOrder,
      }))}
      selectedId={id}
      onSelect={select}
      defaultCollapsed={!expanded}
      onMove={
        canMove && !q && !movement.submitting
          ? (input) => {
              void move(input);
            }
          : undefined
      }
      rowActions={(nodeId) => {
        const node = rows.find((row) => row.id === nodeId);
        return node && actions(node).length ? (
          <RowActions
            label={t('warehouses.actionsFor', { name: node.name })}
            actions={actions(node)}
          />
        ) : null;
      }}
    />
  );
  const state = resolveListState(
    {
      data: records.data?.data,
      error: records.error,
      isPending: !records.data && records.loading,
    },
    rows.length,
    false,
  );
  const context: WarehouseContext = {
    rows,
    reload: records.reload,
    selectNode: select,
  };
  const date = (value: string) => new Date(value).toLocaleString(i18n.language);
  return (
    <>
      <TreeMasterPage>
        <PageHeader
          title={
            <span className='flex items-center gap-2'>
              {t('warehouses.title')}
              <Badge
                variant='outline'
                className='rounded-full border-0 px-1.5 text-xs font-normal text-muted-foreground'
              >
                {records.data && !records.error ? rows.length : '—'}
              </Badge>
            </span>
          }
          actions={
            <>
              <ListFeedbackActions
                state={state}
                onRetry={records.reload}
                busy={records.loading}
                onClear={() => set({ q: undefined })}
                filtered={Boolean(q)}
              />
              <Popover>
                <PopoverTrigger
                  render={
                    <Button
                      variant='outline'
                      size='icon'
                      aria-label={t('warehouses.search')}
                      title={t('warehouses.search')}
                    />
                  }
                >
                  <Filter />
                </PopoverTrigger>
                <PopoverContent
                  align='end'
                  className='w-80 max-w-[calc(100vw-2rem)] p-3'
                >
                  <DataTableSearch
                    value={q}
                    label={t('warehouses.search')}
                    onSearch={(value) => set({ q: value || undefined })}
                  />
                </PopoverContent>
              </Popover>
              <Button
                variant='outline'
                className='hidden md:inline-flex'
                onClick={() => setExpanded((value) => !value)}
              >
                {expanded ? <ChevronsDownUp /> : <ChevronsUpDown />}
                {t(
                  expanded ? 'warehouses.collapseAll' : 'warehouses.expandAll',
                )}
              </Button>
              <div className='md:hidden'>
                <RowActions
                  label={t('warehouses.more')}
                  actions={[
                    {
                      key: 'expand',
                      label: t(
                        expanded
                          ? 'warehouses.collapseAll'
                          : 'warehouses.expandAll',
                      ),
                      onClick: () => setExpanded((value) => !value),
                    },
                  ]}
                />
              </div>
              {canCreate && (
                <Button
                  nativeButton={false}
                  render={<Link to={link('create')} />}
                >
                  <Plus />
                  {t('warehouses.newWarehouse')}
                </Button>
              )}
            </>
          }
        />
        {!removing && (
          <WarehouseError
            error={error}
            reload={() => {
              setError(undefined);
              records.reload();
            }}
          />
        )}
        <ListFeedback state={state} empty={t('warehouses.empty')}>
          <TreeMasterColumns>
            <RefreshIndicator
              pending={active && records.loading && Boolean(records.data)}
              identity='warehouse-tree'
            />
            <aside
              className='min-h-0 min-w-0 md:overflow-y-auto'
              aria-label={t('warehouses.tree')}
            >
              <div className='grid gap-3 md:hidden'>
                <Select
                  value={selected ? id : null}
                  items={rows.map((row) => ({
                    value: row.id,
                    label: nodePath(row, rows),
                  }))}
                  onValueChange={(value) => {
                    if (value) select(value);
                  }}
                >
                  <SelectTrigger
                    className='w-full'
                    aria-label={t('warehouses.selectedPath')}
                  >
                    <SelectValue placeholder={t('warehouses.chooseParent')} />
                  </SelectTrigger>
                  <SelectContent className='w-auto max-w-[min(var(--container-sm),var(--available-width))] min-w-(--anchor-width) [&_[data-slot=select-item]>:first-child]:whitespace-normal'>
                    {rows.map((row) => (
                      <SelectItem key={row.id} value={row.id}>
                        {nodePath(row, rows)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Collapsible open={treeOpen} onOpenChange={setTreeOpen}>
                  <CollapsibleTrigger
                    render={
                      <Button
                        variant='outline'
                        className='w-full justify-start'
                      />
                    }
                  >
                    <FolderTree />
                    {t('warehouses.tree')}
                  </CollapsibleTrigger>
                  <CollapsibleContent className='pt-2'>
                    {tree}
                  </CollapsibleContent>
                </Collapsible>
              </div>
              <div className='hidden md:block'>{tree}</div>
              <p className='mt-2 hidden text-xs leading-snug text-muted-foreground md:block'>
                {t('warehouses.dragHint')}
              </p>
              {rows.length > 0 && !visible.length && (
                <p role='status' className='p-4 text-sm text-muted-foreground'>
                  {t('warehouses.noResults')}
                </p>
              )}
            </aside>
            {selected ? (
              <section
                className='@container min-h-0 min-w-0 rounded-lg border border-border bg-card [scrollbar-gutter:stable] md:overflow-y-auto'
                aria-label={selected.name}
              >
                <div className='grid min-w-0 gap-6 p-4 sm:p-5 md:p-5'>
                  <header className='flex min-w-0 flex-wrap items-start justify-between gap-3'>
                    <h2 className='min-w-0 basis-full font-heading text-2xl font-semibold tracking-tight break-words md:basis-0 md:flex-1'>
                      {selected.name}
                    </h2>
                    <div className='flex items-center gap-2'>
                      {canCreate && (
                        <Button
                          variant='outline'
                          nativeButton={false}
                          render={<Link to={link('create', selected.id)} />}
                        >
                          <Plus />
                          {t('warehouses.createChild')}
                        </Button>
                      )}
                      {actions(selected).length > 0 && (
                        <RowActions
                          label={t('warehouses.actionsFor', {
                            name: selected.name,
                          })}
                          actions={actions(selected)}
                        />
                      )}
                    </div>
                  </header>
                  <TreeMasterDetailColumns>
                    <div className='grid min-w-0 gap-5 rounded-xl border p-4'>
                      <InfoGroup title={t('warehouses.basics')}>
                        <InfoField label={t('warehouses.kind')}>
                          {t(
                            selected.kind === 'warehouse'
                              ? 'warehouses.warehouse'
                              : 'warehouses.location',
                          )}
                        </InfoField>
                        <InfoField label={t('warehouses.code')}>
                          {selected.code}
                        </InfoField>
                        <InfoField label={t('warehouses.parent')}>
                          {selected.parentId &&
                          rows.some((row) => row.id === selected.parentId) ? (
                            <Button
                              variant='link'
                              className='h-auto p-0 whitespace-normal text-left text-foreground'
                              onClick={() => select(selected.parentId!)}
                            >
                              {
                                rows.find((row) => row.id === selected.parentId)
                                  ?.name
                              }
                            </Button>
                          ) : (
                            '—'
                          )}
                        </InfoField>
                        <InfoField label={t('warehouses.path')}>
                          {nodePath(selected, rows)}
                        </InfoField>
                        <InfoField label={t('warehouses.enabled')}>
                          <StatusBadge
                            tone={selected.enabled ? 'success' : 'neutral'}
                          >
                            {t(
                              selected.enabled
                                ? 'warehouses.active'
                                : 'warehouses.inactive',
                            )}
                          </StatusBadge>
                        </InfoField>
                        {selected.kind === 'warehouse' && (
                          <InfoField label={t('warehouses.address')}>
                            {selected.address || '—'}
                          </InfoField>
                        )}
                        <InfoField label={t('warehouses.description')}>
                          {selected.description || '—'}
                        </InfoField>
                      </InfoGroup>
                      <InfoGroup title={t('warehouses.system')}>
                        <InfoField label={t('warehouses.createdAt')}>
                          {date(selected.createdAt)}
                        </InfoField>
                        <InfoField label={t('warehouses.updatedAt')}>
                          {date(selected.updatedAt)}
                        </InfoField>
                        <InfoField label={t('warehouses.version')}>
                          {selected.version}
                        </InfoField>
                      </InfoGroup>
                    </div>
                    <div className='min-w-0 rounded-xl border p-3 sm:p-4'>
                      <Tabs
                        value={tab}
                        onValueChange={(value) =>
                          set({
                            tab:
                              value === 'history' ? undefined : String(value),
                            historyPage: undefined,
                          })
                        }
                        className='min-w-0 gap-4'
                      >
                        <TabsList
                          variant='line'
                          className='w-full justify-start overflow-x-auto border-b'
                        >
                          <TabsTrigger value='history'>
                            {t('warehouses.history')}
                          </TabsTrigger>
                          <TabsTrigger value='children'>
                            {t('warehouses.children')}{' '}
                            {rows.filter((row) => row.parentId === id).length}
                          </TabsTrigger>
                        </TabsList>
                        <TabsContent value='history'>
                          <WarehouseHistory
                            key={`${id}:${selected.version}`}
                            id={id}
                            active={active && tab === 'history'}
                            page={historyPage}
                            setPage={(page) =>
                              set({
                                historyPage:
                                  page === 1 ? undefined : String(page),
                              })
                            }
                            rows={rows}
                          />
                        </TabsContent>
                        <TabsContent value='children'>
                          <WarehouseChildren
                            key={id}
                            rows={rows.filter((row) => row.parentId === id)}
                            select={select}
                          />
                        </TabsContent>
                      </Tabs>
                    </div>
                  </TreeMasterDetailColumns>
                </div>
              </section>
            ) : (
              <section className='grid min-h-80 place-content-center rounded-lg border p-6 text-sm text-muted-foreground'>
                <p role='status'>{t('warehouses.unavailable')}</p>
                {first && (
                  <Button variant='ghost' onClick={() => select(first.id)}>
                    {t('warehouses.selectFirst')}
                  </Button>
                )}
              </section>
            )}
          </TreeMasterColumns>
        </ListFeedback>
        <ConfirmAction
          open={Boolean(removing)}
          title={t('warehouses.deleteTitle', { name: removing?.name ?? '' })}
          description={t('warehouses.deleteHint')}
          confirmLabel={t('warehouses.delete')}
          busy={deletion.submitting}
          error={
            <WarehouseError
              error={error}
              reload={() => {
                setRemoving(undefined);
                setError(undefined);
                records.reload();
              }}
            />
          }
          onCancel={() => {
            setRemoving(undefined);
            setError(undefined);
          }}
          onConfirm={() => {
            if (!removing || !canDelete) return;
            const target = removing;
            setError(undefined);
            void deletion
              .run(
                { id: target.id, expectedVersion: target.version },
                (key, signal, snapshot) =>
                  api.request({
                    path: `warehouseNodes/${snapshot.id}`,
                    method: 'DELETE',
                    signal,
                    headers: { 'Idempotency-Key': key },
                    json: { expectedVersion: snapshot.expectedVersion },
                  }),
              )
              .then((result) => {
                if (result) {
                  setRemoving(undefined);
                  const next =
                    target.parentId ??
                    rows.find((row) => row.id !== target.id)?.id;
                  if (id === target.id)
                    set({ selected: next, historyPage: undefined });
                  records.reload();
                  toaster.show({
                    type: 'success',
                    title: t('warehouses.deleted', { name: target.name }),
                  });
                }
              })
              .catch(setError);
          }}
        />
      </TreeMasterPage>
      <Outlet context={context} />
    </>
  );
}
