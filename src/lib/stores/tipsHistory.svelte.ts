import { apiRequest } from "$lib/utils/api";

// Сохранённые дни чаевых

export type TipsDaySummary = {
    date: string;
    totalTips: number;
    kitchen: number;
    transport: number;
    people: { worker: string; name: string; final: number; paidOut: boolean }[];
};

export type TipsDayFull = {
    date: string;
    totalTips: number;
    periods: { till: number; amount: number }[];
    kitchen: { base: number; fromLeftover: number; total: number };
    transport: { entered: number; fromLeftover: number; tail: number; total: number };
    leftover: number;
    slots: {
        key: string;
        start: number | null;
        end: number | null;
        cleanTips: number;
        kitchen: number;
        transport: number;
        toWorkers: number;
        workers: { worker: string; name: string; coefficient: number; shiftStart: number; payout: number }[];
    }[];
    people: {
        worker: string;
        name: string;
        earned: number;
        rounded: number;
        fromLeftover: number;
        final: number;
        paidOut: boolean;
        paidAt?: string | null;
    }[];
    createdAt?: string;
};

export function listTipsDays(from: string, to: string, token: string) {
    return apiRequest<TipsDaySummary[]>(`/api/tips/days?from=${from}&to=${to}`, token);
}

export function getTipsDay(date: string, token: string) {
    return apiRequest<TipsDayFull>(`/api/tips/days/${date}`, token);
}

export function deleteTipsDay(date: string, token: string) {
    return apiRequest<{ date: string; deleted: boolean }>(`/api/tips/days/${date}`, token, { method: "DELETE" });
}

export function setTipsPaid(date: string, worker: string, paidOut: boolean, token: string) {
    return apiRequest<{ paidOut: boolean }>(`/api/tips/days/${date}/paid`, token, {
        method: "PATCH",
        body: JSON.stringify({ worker, paidOut })
    });
}
