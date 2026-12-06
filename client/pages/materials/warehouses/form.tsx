import { useRef, useState } from 'react';
import {
  useLocation,
  useNavigate,
  useOutletContext,
  useParams,
  useResolvedPath,
} from 'react-router';
import {
  ApiClientError,
  useApiClient,
  useSubmission,
  useToaster,
} from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import { RouteDialog } from '#components/route-dialog';
import { useRouteOverlay } from '#components/use-route-overlay';
import { FeedbackForm } from '#components/feedback-form';
import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';
import { Label } from '#components/ui/label';
import { Input } from '#components/ui/input';
import { Textarea } from '#components/ui/textarea';
import { Checkbox } from '#components/ui/checkbox';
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
  warehouseInputSchema,
  type WarehouseInput,
  type WarehouseNode,
} from '../../../../shared/warehouses.js';
import { WarehouseError } from './shared.js';
import {
  nodePath,
  useWarehousePermission,
  type WarehouseContext,
} from './model.js';
function Footer({ busy, writable }: { busy: boolean; writable: boolean }) {
  const { close } = useRouteOverlay();
  const { t } = useTranslation();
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
        <PendingButton type='submit' form='warehouse-form' busy={busy}>
          {t('warehouses.save')}
        </PendingButton>
      )}
    </>
  );
}
function Body() {
  const { id } = useParams();
  const creating = !id;
  const { t } = useTranslation();
  const { session } = useAuthentication();
  const api = useApiClient();
  const toaster = useToaster();
  const location = useLocation();
  const navigate = useNavigate();
  const listPath = useResolvedPath('..').pathname;
  const parent = useOutletContext<WarehouseContext>();
  const records = useListData<{ data: WarehouseNode[] }>('warehouseNodes');
  const record = useListData<{ data: WarehouseNode }>(
    `warehouseNodes/${id ?? ''}`,
    { active: !creating },
  );
  const parentId = new URLSearchParams(location.search).get('parentId') || null;
  const initial: WarehouseInput = record.data
    ? warehouseInputSchema.strip().parse(record.data.data)
    : {
        code: '',
        name: '',
        kind: parentId ? 'location' : 'warehouse',
        parentId,
        address: '',
        description: '',
        enabled: true,
      };
  const [draft, setDraft] = useState<WarehouseInput>();
  const value = draft ?? initial;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<unknown>();
  const formRef = useRef<HTMLFormElement>(null);
  const canWrite = useWarehousePermission(creating ? 'create' : 'edit');
  const submission = useSubmission({
    scope: `${session?.user.id}:warehouses:${id ?? `create:${parentId ?? 'root'}`}`,
  });
  const dirty =
    draft !== undefined && JSON.stringify(draft) !== JSON.stringify(initial);
  const leave = useSettingsLeave(dirty, submission.submitting);
  const readonly = !canWrite || submission.submitting;
  const update = <K extends keyof WarehouseInput>(
    key: K,
    next: WarehouseInput[K],
  ) => {
    setDraft({ ...value, [key]: next });
    setErrors((old) => ({ ...old, [key]: '' }));
  };
  const save = async () => {
    if (!canWrite) return;
    setError(undefined);
    try {
      const result = await submission.run(
        { values: value, expectedVersion: record.data?.data.version },
        async (key, signal, snapshot) => {
          const validated = warehouseInputSchema.safeParse(snapshot.values);
          if (!validated.success) {
            const fieldErrors: Record<string, string> = {};
            for (const issue of validated.error.issues) {
              fieldErrors[String(issue.path[0])] ??= t(
                issue.code === 'too_small'
                  ? 'warehouses.required'
                  : 'warehouses.invalid',
              );
            }
            setErrors(fieldErrors);
            requestAnimationFrame(() =>
              formRef.current
                ?.querySelector<HTMLElement>('[aria-invalid=true]')
                ?.focus(),
            );
            return undefined;
          }
          const {
            code: _code,
            kind: _kind,
            parentId: _parentId,
            ...details
          } = validated.data;
          return api.request<{ data: WarehouseNode }>({
            path: creating ? 'warehouseNodes' : `warehouseNodes/${id}`,
            method: creating ? 'POST' : 'PATCH',
            signal,
            headers: { 'Idempotency-Key': key },
            json: creating
              ? validated.data
              : { ...details, expectedVersion: snapshot.expectedVersion },
          });
        },
      );
      if (!result) return;
      leave.allow();
      parent.reload();
      toaster.show({
        type: 'success',
        title: t('warehouses.saved', { name: result.data.name }),
      });
      const search = new URLSearchParams(location.search);
      search.delete('parentId');
      search.delete('historyPage');
      search.set('selected', result.data.id);
      void navigate(
        { pathname: listPath, search: search.toString() },
        { replace: true },
      );
    } catch (error) {
      setError(error);
      if (
        error instanceof ApiClientError &&
        error.reason === 'WAREHOUSE_CODE_EXISTS'
      )
        setErrors((old) => ({ ...old, code: t('warehouses.duplicate') }));
    }
  };
  const field = (key: 'code' | 'name' | 'address', required = false) => (
    <div key={key} className='grid min-w-0 gap-1.5'>
      <Label htmlFor={`warehouse-${key}`}>
        {t(`warehouses.${key}`)}
        {required && <span className='text-destructive'> *</span>}
      </Label>
      <Input
        id={`warehouse-${key}`}
        name={key}
        required={required}
        value={value[key]}
        disabled={readonly || (key === 'code' && !creating)}
        aria-invalid={Boolean(errors[key])}
        aria-describedby={errors[key] ? `warehouse-${key}-error` : undefined}
        onChange={(event) => update(key, event.target.value)}
      />
      {errors[key] && (
        <p id={`warehouse-${key}-error`} className='text-sm text-destructive'>
          {errors[key]}
        </p>
      )}
    </div>
  );
  const ready = Boolean(
    records.data &&
    (creating || record.data) &&
    !records.error &&
    !record.error,
  );
  return (
    <RouteDialog
      title={t(
        creating
          ? value.kind === 'warehouse'
            ? 'warehouses.newWarehouse'
            : 'warehouses.createChild'
          : 'warehouses.edit',
      )}
      footer={
        <Footer busy={submission.submitting} writable={canWrite && ready} />
      }
    >
      <WarehouseError
        error={records.error ?? record.error}
        reload={() => {
          records.reload();
          record.reload();
        }}
      />
      {!ready && !records.error && !record.error ? (
        <SettingsLoading />
      ) : (
        ready && (
          <FeedbackForm
            id='warehouse-form'
            ref={formRef}
            noValidate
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
                  setErrors({});
                  records.reload();
                  record.reload();
                }}
              />
            }
            className='grid gap-4'
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            {!canWrite && (
              <p role='status' className='text-sm text-muted-foreground'>
                {t('warehouses.readonly')}
              </p>
            )}
            <div className='grid min-w-0 gap-4 sm:grid-cols-2'>
              {field('code', true)}
              {field('name', true)}
              <div className='grid gap-1.5'>
                <Label htmlFor='warehouse-kind'>{t('warehouses.kind')}</Label>
                <Input
                  id='warehouse-kind'
                  value={t(
                    value.kind === 'warehouse'
                      ? 'warehouses.warehouse'
                      : 'warehouses.location',
                  )}
                  disabled
                />
              </div>
              {value.kind === 'location' && (
                <div className='grid min-w-0 gap-1.5'>
                  <Label htmlFor='warehouse-parent'>
                    {t('warehouses.parent')} *
                  </Label>
                  <Select
                    value={value.parentId}
                    items={records.data!.data.map((row) => ({
                      value: row.id,
                      label: nodePath(row, records.data!.data),
                    }))}
                    disabled={readonly || !creating}
                    onValueChange={(next) => {
                      if (next !== null) update('parentId', next);
                    }}
                  >
                    <SelectTrigger
                      id='warehouse-parent'
                      className='w-full'
                      aria-required='true'
                      aria-invalid={Boolean(errors.parentId)}
                    >
                      <SelectValue placeholder={t('warehouses.chooseParent')} />
                    </SelectTrigger>
                    <SelectContent className='w-auto max-w-[min(var(--container-sm),var(--available-width))] min-w-(--anchor-width) [&_[data-slot=select-item]>:first-child]:whitespace-normal'>
                      {records.data!.data.map((row) => (
                        <SelectItem key={row.id} value={row.id}>
                          {nodePath(row, records.data!.data)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {errors.parentId && (
                    <p className='text-sm text-destructive'>
                      {errors.parentId}
                    </p>
                  )}
                </div>
              )}
              <div className='flex items-center gap-3 self-end py-2'>
                <Checkbox
                  id='warehouse-enabled'
                  checked={value.enabled}
                  disabled={readonly}
                  onCheckedChange={(checked) =>
                    update('enabled', Boolean(checked))
                  }
                />
                <Label htmlFor='warehouse-enabled'>
                  {t('warehouses.enabled')}
                </Label>
              </div>
              {value.kind === 'warehouse' && field('address')}
            </div>
            <p className='text-xs text-muted-foreground'>
              {t('warehouses.immutable')} {t('warehouses.disableHint')}
            </p>
            <div className='grid gap-1.5'>
              <Label htmlFor='warehouse-description'>
                {t('warehouses.description')}
              </Label>
              <Textarea
                id='warehouse-description'
                value={value.description}
                disabled={readonly}
                aria-invalid={Boolean(errors.description)}
                onChange={(event) => update('description', event.target.value)}
              />
              {errors.description && (
                <p className='text-sm text-destructive'>{errors.description}</p>
              )}
            </div>
          </FeedbackForm>
        )
      )}
      {leave.dialog}
    </RouteDialog>
  );
}
export default function WarehouseForm() {
  const { id } = useParams();
  return <Body key={id ?? 'create'} />;
}
