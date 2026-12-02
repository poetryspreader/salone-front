// Роли в базе бывают записаны по-разному: "bar-manager", "bar manager", "Bar_Manager".
// Сравниваем без учёта регистра, дефисов и подчёркиваний.
export function normalizeRole(role: string | undefined | null): string {
    return (role ?? "").toLowerCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
}

export function hasRole(worker: { role: string }, roles: string[]): boolean {
    const role = normalizeRole(worker.role);
    return roles.some((r) => normalizeRole(r) === role);
}

// Блоки графика сверху вниз и какие роли в них попадают.
// Роли, которых здесь нет (например helper), в график не выводятся.
export type ScheduleSection = {
    id: string;
    title: string | null; // null — блок без розовой строки-заголовка (менеджеры)
    roles: string[];
    is24h: boolean;       // у барменов время пишется в 24ч и с концом смены: 8/18
};

export const SCHEDULE_SECTIONS: ScheduleSection[] = [
    { id: "managers", title: null, roles: ["manager"], is24h: false },
    { id: "sommelier", title: "Sommelier", roles: ["somelier"], is24h: false },
    { id: "waiters", title: "Waiters", roles: ["waiter", "half-waiter"], is24h: false },
    { id: "runners", title: "Runners", roles: ["runner"], is24h: false },
    { id: "shibui", title: "SHIBUI", roles: ["shibui"], is24h: false },
    { id: "hostess", title: "Hostess", roles: ["hostess"], is24h: false },
    { id: "bartenders", title: "Bartenders", roles: ["bar manager", "bartender", "half-bartender", "barback"], is24h: true }
];

// порядок внутри блока: позиция из графика (стрелки в режиме Edit), затем фамилия
export function compareInSection(
    a: { scheduleOrder?: number; surname: string; name: string },
    b: { scheduleOrder?: number; surname: string; name: string }
): number {
    const ao = a.scheduleOrder ?? Number.MAX_SAFE_INTEGER;
    const bo = b.scheduleOrder ?? Number.MAX_SAFE_INTEGER;
    if (ao !== bo) return ao - bo;
    return `${a.surname} ${a.name}`.localeCompare(`${b.surname} ${b.name}`);
}
