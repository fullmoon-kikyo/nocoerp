import { useState } from 'react';
import {
  useLocation,
  useNavigate,
  useOutletContext,
  useParams,
  useResolvedPath,
} from 'react-router';
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import { RouteDialog } from '#components/route-dialog';
import { useRouteOverlay } from '#components/use-route-overlay';
import { FeedbackForm } from '#components/feedback-form';
import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';
import { Label } from '#components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { useListData } from '#hooks/use-list-data';
import { useSettingsLeave } from '../../settings/hooks.js';
import { SettingsLoading } from '../../settings/shared.js';
import {
  warehouseMoveSchema,
  type WarehouseNode,
} from '../../../../shared/warehouses.js';
import { WarehouseError } from './shared.js';
import {
  nodePath,
  useWarehousePermission,
  type WarehouseContext,
} from './model.js';
function Footer({ busy, writable }: { busy: boolean; writable: boolean }) {
  const { t } = useTranslation();
  const { close } = useRouteOverlay();
  return (
    <>
      <Button
        variant='outline'
        disabled={busy}
        onClick={() => {
          void close();
        }}
      >
        {t('warehouses.cancel')}
      </Button>
      {writable && (
        <PendingButton form='warehouse-move-form' type='submit' busy={busy}>
          {t('warehouses.save')}
        </PendingButton>
      )}
    </>
  );
}
function Body() {
  const { id } = useParams();
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const { session } = useAuthentication();
  const nodes = useListData<{ data: WarehouseNode[] }>('warehouseNodes');
  const record = useListData<{ data: WarehouseNode }>(`warehouseNodes/${id}`);
  const parent = useOutletContext<WarehouseContext>();
  const navigate = useNavigate();
  const location = useLocation();
  const listPath = useResolvedPath('..').pathname;
  const rows = nodes.data?.data ?? [];
  const current = record.data?.data;
  const initial = {
    parentId: current?.parentId ?? null,
    index: Math.max(
      0,
      rows
        .filter((row) => row.parentId === current?.parentId)
        .findIndex((row) => row.id === id),
    ),
  };
  const [draft, setDraft] = useState<typeof initial>();
  const value = draft ?? initial;
  const [error, setError] = useState<unknown>();
  const canMove = useWarehousePermission('move');
  const submission = useSubmission({
    scope: `${session?.user.id}:warehouses:${id}:move`,
  });
  const dirty =
    draft !== undefined && JSON.stringify(draft) !== JSON.stringify(initial);
  const leave = useSettingsLeave(dirty, submission.submitting);
  const descendants = new Set([id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const row of rows)
      if (
        row.parentId &&
        descendants.has(row.parentId) &&
        !descendants.has(row.id)
      ) {
        descendants.add(row.id);
        changed = true;
      }
  }
  const choices = rows.filter((row) => !descendants.has(row.id));
  const siblings = rows.filter(
    (row) => row.id !== id && row.parentId === value.parentId,
  );
  const ready = Boolean(current && nodes.data && !nodes.error && !record.error);
  const save = async () => {
    if (!canMove || !current) return;
    setError(undefined);
    try {
      const result = await submission.run(
        { ...value, expectedVersion: current.version },
        (key, signal, snapshot) =>
          api.request({
            path: `warehouseNodes/${id}/move`,
            method: 'POST',
            signal,
            headers: { 'Idempotency-Key': key },
            json: warehouseMoveSchema.parse(snapshot),
          }),
      );
      if (!result) return;
      leave.allow();
      parent.reload();
      toaster.show({
        type: 'success',
        title: t('warehouses.moved', { name: current.name }),
      });
      const search = new URLSearchParams(location.search);
      search.set('selected', current.id);
      search.delete('historyPage');
      void navigate(
        { pathname: listPath, search: search.toString() },
        { replace: true },
      );
    } catch (error) {
      setError(error);
    }
  };
  return (
    <RouteDialog
      title={t('warehouses.move')}
      footer={
        <Footer busy={submission.submitting} writable={canMove && ready} />
      }
    >
      <WarehouseError
        error={nodes.error ?? record.error}
        reload={() => {
          nodes.reload();
          record.reload();
        }}
      />
      {!ready && !nodes.error && !record.error ? (
        <SettingsLoading />
      ) : (
        ready && (
          <FeedbackForm
            id='warehouse-move-form'
            values={() => value}
            savedValues={initial}
            submitting={submission.submitting}
            error={error}
            errorContent={
              <WarehouseError
                error={error}
                reload={() => {
                  setDraft(undefined);
                  setError(undefined);
                  nodes.reload();
                  record.reload();
                }}
              />
            }
            className='grid min-w-0 gap-4'
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <p className='font-medium break-words'>{current!.name}</p>
            {!canMove && <p role='status'>{t('warehouses.readonly')}</p>}
            <div className='grid min-w-0 gap-1.5'>
              <Label htmlFor='warehouse-move-parent'>
                {t('warehouses.parent')}
              </Label>
              <Select
                value={value.parentId ?? 'root'}
                items={
                  current!.kind === 'warehouse'
                    ? [{ value: 'root', label: t('warehouses.root') }]
                    : choices.map((row) => ({
                        value: row.id,
                        label: nodePath(row, rows),
                      }))
                }
                disabled={
                  !canMove ||
                  submission.submitting ||
                  current!.kind === 'warehouse'
                }
                onValueChange={(next) => {
                  if (next !== null) {
                    const parentId = next === 'root' ? null : next;
                    setDraft({
                      parentId,
                      index: rows.filter(
                        (row) => row.id !== id && row.parentId === parentId,
                      ).length,
                    });
                  }
                }}
              >
                <SelectTrigger id='warehouse-move-parent' className='w-full'>
                  <SelectValue placeholder={t('warehouses.chooseParent')} />
                </SelectTrigger>
                <SelectContent className='w-auto max-w-[min(var(--container-sm),var(--available-width))] min-w-(--anchor-width) [&_[data-slot=select-item]>:first-child]:whitespace-normal'>
                  {current!.kind === 'warehouse' ? (
                    <SelectItem value='root'>{t('warehouses.root')}</SelectItem>
                  ) : (
                    choices.map((row) => (
                      <SelectItem key={row.id} value={row.id}>
                        {nodePath(row, rows)}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className='grid gap-1.5'>
              <Label htmlFor='warehouse-move-index'>
                {t('warehouses.position')}
              </Label>
              <Select
                value={String(value.index)}
                items={Array.from(
                  { length: siblings.length + 1 },
                  (_, index) => ({
                    value: String(index),
                    label: String(index + 1),
                  }),
                )}
                disabled={!canMove || submission.submitting}
                onValueChange={(next) => {
                  if (next !== null)
                    setDraft({ ...value, index: Number(next) });
                }}
              >
                <SelectTrigger id='warehouse-move-index' className='w-full'>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: siblings.length + 1 }, (_, index) => (
                    <SelectItem key={index} value={String(index)}>
                      {index + 1}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className='text-xs text-muted-foreground'>
                {t('warehouses.positionHint')}
              </p>
            </div>
          </FeedbackForm>
        )
      )}
      {leave.dialog}
    </RouteDialog>
  );
}
export default function WarehouseMoveForm() {
  const { id } = useParams();
  return <Body key={id} />;
}
