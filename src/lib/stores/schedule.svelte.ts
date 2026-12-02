import { apiRequest } from "$lib/utils/api";
import type { Period } from "$lib/schedule/period";

export type ScheduleEntry = {
    _id: string;
    worker: string;
    date: string;
    kind: "shift" | "off" | "special";
    start?: number;
    end?: number;
    opensAlone: boolean;
    senior: boolean;
    mark?: string;
    generated?: boolean;
};

export type ScheduleDay = {
    _id: string;
    date: string;
    gmAdmin: boolean;
    closed: boolean;
    label: string;
    holiday: boolean;
    businessBreakfast: boolean;
};

export type ScheduleMark = {
    _id: string;
    code: string;
    title: string;
    color: string;
};

// что отправляем при сохранении ячейки
export type EntryInput = {
    kind: "shift" | "off" | "special";
    start?: number;
    end?: number | null;
    opensAlone?: boolean;
    senior?: boolean;
    mark?: string;
};

type ScheduleResponse = {
    entries: ScheduleEntry[];
    days: ScheduleDay[];
    marks: ScheduleMark[];
};

export const scheduleState = $state({
    period: null as Period | null,
    entries: [] as ScheduleEntry[],
    days: [] as ScheduleDay[],
    marks: [] as ScheduleMark[],
    loading: false,
    error: "",
    saving: 0,       // сколько сохранений сейчас в пути
    saveError: ""
});

let lastRequest = 0;

export async function loadSchedule(period: Period, token: string) {
    // при быстром переключении периодов показываем только ответ на последний запрос
    const requestId = ++lastRequest;
    scheduleState.loading = true;
    scheduleState.error = "";

    try {
        const data = await apiRequest<ScheduleResponse>(
            `/api/schedule?from=${period.from}&to=${period.to}`,
            token
        );

        if (requestId !== lastRequest) return;

        scheduleState.period = period;
        scheduleState.entries = data.entries;
        scheduleState.days = data.days;
        scheduleState.marks = data.marks;

    } catch (error) {
        if (requestId !== lastRequest) return;
        console.error(error);
        scheduleState.error = "Couldn't load the schedule. Try again.";
    } finally {
        if (requestId === lastRequest) scheduleState.loading = false;
    }
}

// --- локальные обновления после ответа сервера ---

function inPeriod(date: string) {
    const p = scheduleState.period;
    return !p || (date >= p.from && date <= p.to);
}

function upsertEntryLocal(entry: ScheduleEntry) {
    const index = scheduleState.entries.findIndex(
        (e) => e.worker === entry.worker && e.date === entry.date
    );

    if (index >= 0) scheduleState.entries[index] = entry;
    else if (inPeriod(entry.date)) scheduleState.entries.push(entry);
}

function removeEntryLocal(worker: string, date: string) {
    scheduleState.entries = scheduleState.entries.filter(
        (e) => !(e.worker === worker && e.date === date)
    );
}

// обёртка: считает активные сохранения и ловит ошибки для статуса на странице
async function track<T>(action: () => Promise<T>): Promise<T | undefined> {
    scheduleState.saving++;
    scheduleState.saveError = "";

    try {
        return await action();
    } catch (error) {
        console.error(error);
        scheduleState.saveError = "Couldn't save. Check the connection and try again.";
        return undefined;
    } finally {
        scheduleState.saving--;
    }
}

// --- ячейки ---

export function saveEntry(worker: string, date: string, input: EntryInput, token: string) {
    return track(async () => {
        const saved = await apiRequest<ScheduleEntry>("/api/schedule/entry", token, {
            method: "PUT",
            body: JSON.stringify({ worker, date, ...input })
        });

        upsertEntryLocal(saved);
        return saved;
    });
}

export function clearEntry(worker: string, date: string, token: string) {
    return track(async () => {
        await apiRequest(`/api/schedule/entry?worker=${worker}&date=${date}`, token, {
            method: "DELETE"
        });

        removeEntryLocal(worker, date);
        return true;
    });
}

export function setOffRange(worker: string, from: string, to: string, token: string) {
    return track(async () => {
        const entries = await apiRequest<ScheduleEntry[]>("/api/schedule/off-range", token, {
            method: "POST",
            body: JSON.stringify({ worker, from, to })
        });

        entries.forEach(upsertEntryLocal);
        return entries;
    });
}

// --- дни ---

export function saveDay(
    input: {
        date: string;
        gmAdmin: boolean;
        closed: boolean;
        label: string;
        holiday: boolean;
        businessBreakfast: boolean;
    },
    token: string
) {
    return track(async () => {
        const saved = await apiRequest<ScheduleDay | { date: string; removed: true }>(
            "/api/schedule/day",
            token,
            { method: "PUT", body: JSON.stringify(input) }
        );

        scheduleState.days = scheduleState.days.filter((d) => d.date !== input.date);
        if (!("removed" in saved)) scheduleState.days.push(saved);

        return true;
    });
}

// --- отметки ---
// ошибку не глотаем: окошко покажет её прямо у формы (например, такой код уже есть)
export async function createMark(
    input: { code: string; title: string; color: string },
    token: string
) {
    const mark = await apiRequest<ScheduleMark>("/api/schedule/marks", token, {
        method: "POST",
        body: JSON.stringify(input)
    });

    scheduleState.marks = [...scheduleState.marks, mark].sort((a, b) => a.code.localeCompare(b.code));
    return mark;
}

// --- генератор ---

export type GenerateResult = {
    created: number;
    report: { date: string; message: string }[];
    notes: string[];
};

export async function generatePeriod(period: Period, token: string) {
    const result = await apiRequest<GenerateResult>("/api/schedule/generate", token, {
        method: "POST",
        body: JSON.stringify(period)
    });
    await loadSchedule(period, token);
    return result;
}

export async function clearGenerated(period: Period, token: string) {
    const result = await apiRequest<{ removed: number }>("/api/schedule/clear-generated", token, {
        method: "POST",
        body: JSON.stringify(period)
    });
    await loadSchedule(period, token);
    return result;
}
