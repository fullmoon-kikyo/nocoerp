import { ApiClientError } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { MaterialError } from '../shared.js';
export function UnitError({
  error,
  reload,
}: {
  error: unknown;
  reload?: () => void;
}) {
  const { t } = useTranslation();
  if (!(error instanceof ApiClientError) || error.reason !== 'VERSION_CONFLICT')
    return <MaterialError error={error} retry={reload} />;
  return (
    <Alert variant='destructive'>
      <AlertDescription>
        {t('units.conflict')}
        {reload && (
          <Button variant='outline' onClick={reload}>
            {t('materials.reload')}
          </Button>
        )}
      </AlertDescription>
    </Alert>
  );
}
