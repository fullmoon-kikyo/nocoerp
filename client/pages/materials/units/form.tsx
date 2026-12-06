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
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import { FeedbackForm } from '#components/feedback-form';
import { RouteDialog } from '#components/route-dialog';
import { useRouteOverlay } from '#components/use-route-overlay';
import { Button } from '#components/ui/button';
import { PendingButton } from '#components/pending-button';
import { Input } from '#components/ui/input';
import { Textarea } from '#components/ui/textarea';
import { Checkbox } from '#components/ui/checkbox';
import { Label } from '#components/ui/label';
import { useListData } from '#hooks/use-list-data';
import { useSettingsLeave } from '../../settings/hooks.js';
import { SettingsLoading } from '../../settings/shared.js';
import {
  unitInputSchema,
  type MaterialUnit,
  type UnitInput,
} from '../../../../shared/material-units.js';
import { UnitError } from './shared.js';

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
        {t('units.cancel')}
      </Button>
      {writable && (
        <PendingButton type='submit' form='unit-form' busy={busy}>
          {t('units.save')}
        </PendingButton>
      )}
    </>
  );
}
function Body() {
  const { id } = useParams();
  const creating = !id;
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const { session } = useAuthentication();
  const parent = useOutletContext<{ reload: () => void }>();
  const parentPath = useResolvedPath('..').pathname;
  const location = useLocation();
  const navigate = useNavigate();
  const record = useListData<{ data: MaterialUnit }>(
    `materialUnits/${id ?? ''}`,
    { active: !creating },
  );
  const initial = record.data
    ? unitInputSchema.strip().parse(record.data.data)
    : { code: '', name: '', symbol: '', description: '', enabled: true };
  const [draft, setDraft] = useState<UnitInput>();
  const value = draft ?? initial;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<unknown>();
  const formRef = useRef<HTMLFormElement>(null);
  const canWrite = useCan({
    resource: { type: 'composite', id: 'masterData.units' },
    action: creating ? 'create' : 'edit',
  }).can;
  const submission = useSubmission({
    scope: `${session?.user.id}:units:${id ?? 'create'}`,
  });
  const dirty =
    draft !== undefined && JSON.stringify(draft) !== JSON.stringify(initial);
  const leave = useSettingsLeave(dirty, submission.submitting);
  const update = <K extends keyof UnitInput>(key: K, next: UnitInput[K]) => {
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
          const validated = unitInputSchema.safeParse(snapshot.values);
          if (!validated.success) {
            setErrors(
              Object.fromEntries(
                validated.error.issues.map((issue) => [
                  String(issue.path[0]),
                  t(
                    issue.code === 'too_small'
                      ? 'units.required'
                      : 'units.invalid',
                  ),
                ]),
              ),
            );
            requestAnimationFrame(() =>
              formRef.current
                ?.querySelector<HTMLElement>('[aria-invalid=true]')
                ?.focus(),
            );
            return undefined;
          }
          const { code: _code, ...details } = validated.data;
          return api.request({
            path: creating ? 'materialUnits' : `materialUnits/${id}`,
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
      toaster.show({ type: 'success', title: t('units.saved') });
      void navigate(
        { pathname: parentPath, search: location.search },
        { replace: true },
      );
    } catch (error) {
      setError(error);
      if (
        error instanceof ApiClientError &&
        error.reason === 'UNIT_CODE_EXISTS'
      )
        setErrors((old) => ({ ...old, code: t('units.duplicate') }));
    }
  };
  const field = (key: 'code' | 'name' | 'symbol') => (
    <div key={key} className='grid min-w-0 gap-1.5'>
      <Label htmlFor={`unit-${key}`}>
        {t(`units.${key}`)} <span className='text-destructive'>*</span>
      </Label>
      <Input
        id={`unit-${key}`}
        name={key}
        required
        value={value[key]}
        disabled={
          !canWrite || submission.submitting || (key === 'code' && !creating)
        }
        aria-invalid={Boolean(errors[key])}
        aria-describedby={errors[key] ? `unit-${key}-error` : undefined}
        onChange={(event) => update(key, event.target.value)}
      />
      {errors[key] && (
        <p id={`unit-${key}-error`} className='text-sm text-destructive'>
          {errors[key]}
        </p>
      )}
    </div>
  );
  return (
    <RouteDialog
      title={t(creating ? 'units.create' : 'units.edit')}
      footer={
        <Footer
          busy={submission.submitting}
          writable={
            canWrite && (creating || Boolean(record.data)) && !record.error
          }
        />
      }
    >
      <UnitError error={record.error} reload={record.reload} />
      {!creating && record.loading && !record.data ? (
        <SettingsLoading />
      ) : (
        !record.error &&
        (creating || record.data) && (
          <FeedbackForm
            ref={formRef}
            id='unit-form'
            noValidate
            values={() => value}
            savedValues={initial}
            submitting={submission.submitting}
            error={error}
            errorContent={
              <UnitError
                error={error}
                reload={
                  error instanceof ApiClientError &&
                  error.reason === 'VERSION_CONFLICT'
                    ? () => {
                        setDraft(undefined);
                        setErrors({});
                        setError(undefined);
                        record.reload();
                      }
                    : undefined
                }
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
                {t('units.readonly')}
              </p>
            )}
            <div className='grid min-w-0 gap-4 sm:grid-cols-2'>
              {field('code')}
              {field('name')}
              {field('symbol')}
              <div className='flex items-center gap-3 self-end py-2'>
                <Checkbox
                  id='unit-enabled'
                  checked={value.enabled}
                  disabled={!canWrite || submission.submitting}
                  onCheckedChange={(checked) =>
                    update('enabled', Boolean(checked))
                  }
                />
                <Label htmlFor='unit-enabled'>{t('units.enabled')}</Label>
              </div>
            </div>
            <p className='text-xs text-muted-foreground'>
              {t('units.immutable')} {t('units.disableHint')}
            </p>
            <div className='grid gap-1.5'>
              <Label htmlFor='unit-description'>
                {t('units.descriptionLabel')}
              </Label>
              <Textarea
                id='unit-description'
                value={value.description}
                disabled={!canWrite || submission.submitting}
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
export default function UnitForm() {
  const { id } = useParams();
  return <Body key={id ?? 'create'} />;
}
