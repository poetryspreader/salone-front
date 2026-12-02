// Короткая запись времени в графике ↔ час в 24ч.
// 8–13 → как есть, 1–7 → +12 (6 → 18:00). У барменов время уже в 24ч.

export function toHour24(value: number, is24h: boolean): number {
    if (is24h) return value;
    return value >= 1 && value <= 7 ? value + 12 : value;
}

// 18 → "6", 13 → "13", 9 → "9"; у барменов как есть
export function toShort(hour: number, is24h: boolean): string {
    if (is24h) return String(hour);
    return hour >= 14 && hour <= 19 ? String(hour - 12) : String(hour);
}

export function formatHour(hour: number): string {
    return `${String(hour).padStart(2, "0")}:00`;
}
