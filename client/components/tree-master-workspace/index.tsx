// Shared TM-01 layout, adapted from NocoITAM 30c9851 (Apache-2.0).
// Retains the confirmed category layout, including its 2:3 detail columns and mobile stacking.
import type { ComponentProps } from 'react';
import { cn } from 'cn';
import { PageContainer } from '#components/page-container';
export function TreeMasterPage({
  className,
  ...props
}: ComponentProps<typeof PageContainer>) {
  return (
    <PageContainer
      className={cn(
        'flex min-h-[calc(100dvh-3.5rem)] flex-col gap-5 space-y-0 bg-background p-4 sm:p-5 md:h-[calc(100dvh-3.5rem)] md:min-h-0 md:p-5',
        className,
      )}
      {...props}
    />
  );
}
export function TreeMasterColumns({
  className,
  ...props
}: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'relative grid min-h-80 min-w-0 flex-1 gap-4 md:min-h-0 md:grid-cols-[minmax(13rem,17rem)_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)]',
        className,
      )}
      {...props}
    />
  );
}
export function TreeMasterDetailColumns({
  className,
  ...props
}: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-5 @4xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]',
        className,
      )}
      {...props}
    />
  );
}
