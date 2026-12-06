import { useRef, useState } from 'react';
import {
  useLocation,
  useNavigate,
  useOutletContext,
  useResolvedPath,
} from 'react-router';
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { RouteDialog } from '#components/route-dialog';
import { useRouteOverlay } from '#components/use-route-overlay';
import { FeedbackForm } from '#components/feedback-form';
import { Button } from '#components/ui/button';
import { PendingButton } from '#components/pending-button';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import { MaterialError } from '../shared.js';
import type { MaterialPageContext } from '../model.js';
import { downloadCategoryCsv } from '../categories/model.js';

function Footer({ busy, ready }: { busy: boolean; ready: boolean }) {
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
        {t('materials.cancel')}
      </Button>
      <PendingButton
        busy={busy}
        disabled={!ready}
        form='material-import-form'
        type='submit'
      >
        {t('materials.importMaterials')}
      </PendingButton>
    </>
  );
}
export default function MaterialEntryImport() {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const { session } = useAuthentication();
  const navigate = useNavigate();
  const location = useLocation();
  const parentPath = useResolvedPath('..').pathname;
  const parent = useOutletContext<MaterialPageContext>();
  const canImport = useCan({
    resource: { type: 'composite', id: 'masterData.materials' },
    action: 'import',
  }).can;
  const submission = useSubmission({
    scope: `${session?.user.id}:materials:import`,
  });
  const [csv, setCsv] = useState('');
  const [error, setError] = useState<unknown>();
  const [invalid, setInvalid] = useState(false);
  const fileGenerationRef = useRef(0);
  return (
    <RouteDialog
      title={t('materials.importMaterials')}
      dirty={Boolean(csv)}
      footer={
        <Footer
          busy={submission.submitting}
          ready={canImport && Boolean(csv) && !invalid}
        />
      }
    >
      <FeedbackForm
        id='material-import-form'
        values={() => csv}
        savedValues=''
        submitting={submission.submitting}
        error={error}
        errorContent={<MaterialError error={error} />}
        className='grid gap-4'
        onSubmit={(event) => {
          event.preventDefault();
          if (!canImport || !csv || invalid) return;
          setError(undefined);
          void submission
            .run({ csv }, (key, signal, snapshot) =>
              api.request<{ data: { count: number } }>({
                path: 'materialEntry/import',
                method: 'POST',
                headers: { 'Idempotency-Key': key },
                signal,
                json: snapshot,
              }),
            )
            .then((result) => {
              if (!result) return;
              parent.reload();
              toaster.show({
                type: 'success',
                title: t('materials.imported', { count: result.data.count }),
              });
              void navigate(
                { pathname: parentPath, search: location.search },
                { replace: true },
              );
            })
            .catch(setError);
        }}
      >
        <p className='text-sm text-muted-foreground'>
          {t('materials.importHint')}
        </p>
        <Button
          variant='outline'
          type='button'
          className='justify-self-start'
          onClick={() =>
            downloadCategoryCsv(
              '\uFEFFcode,name,categoryCode,unit,specification,drawingNumber,materialGrade,enabled,remarks\n',
              'materials-template.csv',
            )
          }
        >
          {t('materials.downloadTemplate')}
        </Button>
        <div className='grid gap-2'>
          <Label htmlFor='material-csv'>{t('materials.csvFile')}</Label>
          <Input
            id='material-csv'
            type='file'
            accept='.csv,text/csv'
            disabled={!canImport || submission.submitting}
            aria-invalid={invalid}
            onChange={(event) => {
              const generation = ++fileGenerationRef.current;
              const file = event.target.files?.[0];
              setCsv('');
              setInvalid(false);
              setError(undefined);
              if (!file) return;
              if (file.size > 512 * 1024) {
                setInvalid(true);
                return;
              }
              void file
                .text()
                .then((text) => {
                  if (generation === fileGenerationRef.current) {
                    setCsv(text);
                    setInvalid(!text.trim());
                  }
                })
                .catch((error: unknown) => {
                  if (generation === fileGenerationRef.current) setError(error);
                });
            }}
          />
        </div>
        {invalid && (
          <p role='alert' className='text-sm text-destructive'>
            {t('materials.csvInvalid')}
          </p>
        )}
        {!canImport && <p role='status'>{t('materials.readonly')}</p>}
      </FeedbackForm>
    </RouteDialog>
  );
}
