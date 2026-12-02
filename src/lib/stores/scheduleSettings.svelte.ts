import { apiRequest } from "$lib/utils/api";

// Настройки генератора графика: нормы по типам дней и общие правила.

export type DayType = "weekday" | "friday" | "saturday" | "sunday" | "holiday" | "businessBreakfast";
export type SlotGroup = "opener" | "manager" | "waiter" | "runner";

export type NormSlot = { group: SlotGroup; start: number; count: number };

export type StaffingNorm = {
    dayType: DayType;
    slots: NormSlot[];
    evening: { manager: number; waiter: number };
    isDefault: boolean;
};

export type ScheduleRules = {
    maxInRow: number;
    daysOffAfterSeries: number;
    noMorningAfterClosing: boolean;
    openerRestPrevDay: boolean;
    morningEndsAt: number;
    managerAfterWaiterOpener: number;
    managerAfterSeniorOpener: number;
    fridaySaturdayClosers: string[];
    fridaySaturdayCloserStart: number;
};

export const DAY_TYPE_LABELS: Record<DayType, string> = {
    weekday: "Mon–Thu",
    friday: "Friday",
    saturday: "Saturday",
    sunday: "Sunday",
    holiday: "Holiday",
    businessBreakfast: "Business breakfast"
};

export const GROUP_LABELS: Record<SlotGroup, string> = {
    opener: "opener",
    manager: "manager",
    waiter: "waiter",
    runner: "runner"
};

export const settingsState = $state({
    norms: [] as StaffingNorm[],
    rules: null as ScheduleRules | null,
    loaded: false,
    error: ""
});

export async function loadSettings(token: string) {
    settingsState.error = "";

    try {
        const [norms, rules] = await Promise.all([
            apiRequest<StaffingNorm[]>("/api/schedule/norms", token),
            apiRequest<ScheduleRules>("/api/schedule/rules", token)
        ]);

        settingsState.norms = norms;
        settingsState.rules = rules;
        settingsState.loaded = true;

    } catch (error) {
        console.error(error);
        settingsState.error = "Couldn't load the settings. Try again.";
    }
}

function replaceNorm(norm: StaffingNorm) {
    settingsState.norms = settingsState.norms.map((n) => (n.dayType === norm.dayType ? norm : n));
}

export async function saveNorm(norm: StaffingNorm, token: string) {
    const saved = await apiRequest<StaffingNorm>(`/api/schedule/norms/${norm.dayType}`, token, {
        method: "PUT",
        body: JSON.stringify({ slots: norm.slots, evening: norm.evening })
    });
    replaceNorm(saved);
    return saved;
}

export async function resetNorm(dayType: DayType, token: string) {
    const norm = await apiRequest<StaffingNorm>(`/api/schedule/norms/${dayType}`, token, {
        method: "DELETE"
    });
    replaceNorm(norm);
    return norm;
}

export async function saveRules(rules: ScheduleRules, token: string) {
    const saved = await apiRequest<ScheduleRules>("/api/schedule/rules", token, {
        method: "PUT",
        body: JSON.stringify(rules)
    });
    settingsState.rules = saved;
    // возвращаем обычный объект из ответа, а не реактивную копию из стора
    return saved;
}
