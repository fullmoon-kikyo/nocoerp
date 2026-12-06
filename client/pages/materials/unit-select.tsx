import { useTranslation } from '@nocobase/i18n/client';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import type { UnitOption } from '../../../shared/material-units.js';

export function MaterialUnitSelect({
  value,
  options,
  disabled,
  invalid,
  onChange,
}: {
  value: string;
  options: UnitOption[];
  disabled: boolean;
  invalid: boolean;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const available = options.filter(
    (unit) => unit.enabled || unit.code === value,
  );
  const retained = value && !available.some((unit) => unit.code === value);
  const items = [
    ...available.map((unit) => ({
      value: unit.code,
      label: `${unit.code} · ${unit.name}${unit.enabled ? '' : ` (${t('units.inactive')})`}`,
    })),
    ...(retained
      ? [{ value, label: t('units.retained', { code: value }) }]
      : []),
  ];
  return (
    <Select
      value={value}
      items={items}
      disabled={disabled}
      onValueChange={(next) => {
        if (next !== null) onChange(next);
      }}
    >
      <SelectTrigger
        id='material-unit'
        className='w-full'
        aria-required='true'
        aria-invalid={invalid}
        aria-describedby={invalid ? 'material-unit-error' : undefined}
      >
        <SelectValue placeholder={t('units.choose')} />
      </SelectTrigger>
      <SelectContent className='w-auto max-w-[min(var(--container-sm),var(--available-width))] min-w-(--anchor-width) [&_[data-slot=select-item]>:first-child]:whitespace-normal'>
        {available.map((unit) => (
          <SelectItem
            key={unit.code}
            value={unit.code}
            disabled={!unit.enabled}
          >
            {items.find((item) => item.value === unit.code)?.label}
          </SelectItem>
        ))}
        {retained && (
          <SelectItem value={value} disabled>
            {t('units.retained', { code: value })}
          </SelectItem>
        )}
      </SelectContent>
    </Select>
  );
}
