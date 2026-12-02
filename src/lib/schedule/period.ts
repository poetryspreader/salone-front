// Периоды графика: 1–15 и 16–конец месяца. Даты — строки "YYYY-MM-DD".

export type Period = { from: string; to: string };

const pad = (n: number) => String(n).padStart(2, "0");

export function dateKey(year: number, month: number, day: number): string {
    return `${year}-${pad(month)}-${pad(day)}`;
}

// сегодня по часам устройства (на Кипре — кипрское время)
export function todayKey(): string {
    const now = new Date();
    return dateKey(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

function daysInMonth(year: number, month: number): number {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function parts(key: string) {
    const [y, m, d] = key.split("-").map(Number);
    return { y, m, d };
}

export function periodFor(key: string): Period {
    const { y, m, d } = parts(key);
    return d <= 15
        ? { from: dateKey(y, m, 1), to: dateKey(y, m, 15) }
        : { from: dateKey(y, m, 16), to: dateKey(y, m, daysInMonth(y, m)) };
}

export function shiftPeriod(period: Period, step: 1 | -1): Period {
    const { y, m, d } = parts(period.from);

    if (step === 1) {
        return d === 1 ? periodFor(dateKey(y, m, 16)) : periodFor(dateKey(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, 1));
    }

    return d === 16 ? periodFor(dateKey(y, m, 1)) : periodFor(dateKey(m === 1 ? y - 1 : y, m === 1 ? 12 : m - 1, 16));
}

export function periodDays(period: Period): string[] {
    const { y, m, d } = parts(period.from);
    const last = parts(period.to).d;
    return Array.from({ length: last - d + 1 }, (_, i) => dateKey(y, m, d + i));
}

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

export function weekday(key: string): string {
    const { y, m, d } = parts(key);
    return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function periodTitle(period: Period): string {
    const from = parts(period.from);
    const to = parts(period.to);
    return `${from.d}–${to.d} ${MONTHS[from.m - 1]} ${from.y}`;
}
