import type { ReactNode } from 'react';
import { ApiClientError } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { MaterialError } from '../shared.js';
export function WarehouseError({
  error,
  reload,
}: {
  error: unknown;
  reload?: () => void;
}) {
  const { t } = useTranslation();
  const reasons: Record<string, string> = {
    WAREHOUSE_UNAVAILABLE: 'unavailable',
    WAREHOUSE_CODE_EXISTS: 'duplicate',
    WAREHOUSE_CYCLE: 'cycle',
    WAREHOUSE_PARENT_KIND: 'parentKind',
    WAREHOUSE_PARENT_DISABLED: 'parentDisabled',
    WAREHOUSE_ACTIVE_CHILDREN: 'activeChildren',
    WAREHOUSE_IN_USE: 'inUse',
    WAREHOUSE_SCOPE_INCOMPLETE: 'scope',
    WAREHOUSE_POSITION_INVALID: 'positionInvalid',
    WAREHOUSE_DEPTH: 'depth',
    WAREHOUSE_ADDRESS_KIND: 'addressKind',
    WAREHOUSE_VERSION_CONFLICT: 'versionConflict',
    VERSION_CONFLICT: 'versionConflict',
  };
  const key =
    error instanceof ApiClientError ? reasons[error.reason ?? ''] : undefined;
  if (!key) return <MaterialError error={error} retry={reload} />;
  return (
    <Alert variant='destructive'>
      <AlertDescription>
        {t(`warehouses.${key}`)}
        {reload && ['versionConflict', 'positionInvalid'].includes(key) && (
          <Button variant='outline' onClick={reload}>
            {t('warehouses.reload')}
          </Button>
        )}
      </AlertDescription>
    </Alert>
  );
}
export function InfoGroup({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className='grid gap-3'>
      <h3 className='flex items-center gap-2 border-b pb-2 text-sm font-semibold'>
        <span className='h-3 w-1 rounded bg-primary' />
        {title}
      </h3>
      <dl className='grid gap-2 text-sm'>{children}</dl>
    </div>
  );
}
export function InfoField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className='grid gap-1 sm:grid-cols-[minmax(6rem,1fr)_minmax(0,1fr)] sm:gap-3'>
      <dt className='text-muted-foreground'>{label}</dt>
      <dd className='min-w-0 whitespace-pre-wrap break-words'>{children}</dd>
    </div>
  );
}
