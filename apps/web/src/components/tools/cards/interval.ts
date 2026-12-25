const DAY = 24 * 60;

/** Abstand bis zur nächsten Wiederholung, z. B. "10 Min.", "4 Tage", "2,5 Monate" */
export function formatInterval(ms: number, locale: string): string {
  const min = Math.max(1, Math.round(ms / 60_000));
  const [value, unit] =
    min < 60
      ? [min, 'minute']
      : min < DAY
        ? [Math.round(min / 60), 'hour']
        : min < 30 * DAY
          ? [Math.round(min / DAY), 'day']
          : min < 365 * DAY
            ? [min / DAY / 30.4, 'month']
            : [min / DAY / 365, 'year'];
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: unit as string,
    unitDisplay: unit === 'minute' || unit === 'hour' ? 'short' : 'long',
    maximumFractionDigits: 1,
  }).format(value as number);
}
