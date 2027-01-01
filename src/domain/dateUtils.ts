const MONTH_NAMES_FULL = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

export const MONTH_NAMES_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'] as const;

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseMonthKey(monthKey: string): { readonly year: number; readonly monthIndex: number } {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) {
    const now = new Date();
    return { year: now.getFullYear(), monthIndex: now.getMonth() };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    const now = new Date();
    return { year: now.getFullYear(), monthIndex: now.getMonth() };
  }
  return { year, monthIndex: month - 1 };
}

export function toLocalMonthKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

export function isoToLocalMonthKey(iso: string): string | null {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return toLocalMonthKey(parsed);
}

export function isoToLocalDayOfMonth(iso: string): number | null {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed.getDate();
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const { year, monthIndex } = parseMonthKey(monthKey);
  // Day 1 prevents day-31 overflow across month/year boundaries
  const shifted = new Date(year, monthIndex + deltaMonths, 1);
  return toLocalMonthKey(shifted);
}

export function formatMonthLabel(monthKey: string, short = false): string {
  const { year, monthIndex } = parseMonthKey(monthKey);
  if (short) {
    const shortName = MONTH_NAMES_SHORT[monthIndex] ?? 'Ene';
    return `${shortName} ${String(year).slice(-2)}`;
  }
  const fullName = MONTH_NAMES_FULL[monthIndex] ?? 'Enero';
  return `${fullName} ${year}`;
}

export function formatShortDateTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return '--';
  }
  const day = parsed.getDate();
  const month = MONTH_NAMES_SHORT[parsed.getMonth()] ?? 'Ene';
  const hours = pad2(parsed.getHours());
  const minutes = pad2(parsed.getMinutes());
  return `${day} ${month} · ${hours}:${minutes}`;
}

export function toDateTimeLocalInputValue(date: Date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = pad2(date.getMonth() + 1);
  const dd = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const min = pad2(date.getMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

export function fromDateTimeLocalInputValue(raw: string, fallbackNow: Date = new Date()): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return fallbackNow.toISOString();
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return fallbackNow.toISOString();
  }
  return parsed.toISOString();
}

export function getDaysElapsedInMonth(monthKey: string, now: Date = new Date()): number {
  const { year, monthIndex } = parseMonthKey(monthKey);
  const currentKey = toLocalMonthKey(now);

  if (monthKey === currentKey) {
    return Math.max(1, now.getDate());
  }
  if (monthKey < currentKey) {
    // Day 0 of next month gives total days in this month
    return new Date(year, monthIndex + 1, 0).getDate();
  }
  return 0;
}
