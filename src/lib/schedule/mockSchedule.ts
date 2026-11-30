// ВРЕМЕННЫЕ ДАННЫЕ для макета: 16–30, перенесено со скриншота графика.
// Формат ячейки: "-" пусто, "x" выходной, иначе время ("6", "8/18")
// и необязательный суффикс: c — открывается один (голубой), y — старший (жёлтый), g — ген. менеджер (зелёный).

export type CellMark = "opensAlone" | "senior" | "gm" | null;

export type Cell =
    | { kind: "empty" }
    | { kind: "off" }
    | { kind: "shift"; label: string; start: number; end: number | null; mark: CellMark };

export type ScheduleRow = { name: string; cells: Cell[] };
export type ScheduleDepartment = { title: string | null; is24h: boolean; rows: ScheduleRow[] };

export const mockPeriod = {
    days: Array.from({ length: 15 }, (_, i) => 16 + i),
    weekdays: Array.from({ length: 15 }, (_, i) => ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"][i % 7]),
    gmDays: [19] // зелёные дни в шапке
};

// короткая запись → час в 24ч: 1–7 → +12, 8–13 как есть; у барменов уже 24ч
export function toHour24(value: number, is24h: boolean): number {
    if (is24h) return value;
    return value >= 1 && value <= 7 ? value + 12 : value;
}

const MARKS: Record<string, CellMark> = { c: "opensAlone", y: "senior", g: "gm" };

function parseCell(token: string, is24h: boolean): Cell {
    if (token === "-") return { kind: "empty" };
    if (token === "x") return { kind: "off" };

    const match = token.match(/^(\d+)(?:\/(\d+))?([cyg]?)$/);
    if (!match) throw new Error(`Bad schedule token: ${token}`);

    const [, from, till, mark] = match;
    const label = till ? `${from}/${till}` : from;

    return {
        kind: "shift",
        label,
        start: toHour24(Number(from), is24h || !!till),
        end: till ? Number(till) : null,
        mark: mark ? MARKS[mark] : null
    };
}

function dept(title: string | null, rows: [string, string][], is24h = false): ScheduleDepartment {
    return {
        title,
        is24h,
        rows: rows.map(([name, line]) => ({
            name,
            cells: line.trim().split(/\s+/).map((t) => parseCell(t, is24h))
        }))
    };
}

export const mockSchedule: ScheduleDepartment[] = [
    dept(null, [
        ["Kazenova Galina", "- - - - - - - - - 9g - - - - -"],
        ["Kazenov Sergei", "6 x x x x x x x x x x x x x x"],
        ["Kavalerov Sasha", "- - - 9 9 12 12 - 12 x x x 10 10 10"]
    ]),
    dept("Sommelier", [
        ["Kapralov Timur", "- - - - - - - - - - - - - - -"]
    ]),
    dept("Waiters", [
        ["Avaliani Inna", "10y 6y 13y - - 9c 10 6y x 12y 10y 6y - - 6y"],
        ["Iatsina Artem", "- 9 9 13y 6y - - 9 8c x x 10 12y 12y -"],
        ["Vakhitova Katerina", "9c 13 6 6 - - 9c 13 13 - x 13 x 10 6"],
        ["Nikonova Polina", "6 - - 8c 13 6 - - 10 10 8c 8c x x 9"],
        ["Lastowska Suzanna", "6 6 - - 6 13 13 - - 6 6 x 13 13 x"],
        ["Bartle Veronika", "x x x x 13 11 6 6 - - 13 6 11 - -"],
        ["Stavropoulou Despoina", "13 6 6 - - 10 x 6 6 6 - - 6 11 6"],
        ["Kechagias Kostas", "x x 13 13 6 6 x x x 13 6 6 - - 13"],
        ["Lifshic Ilja", "x x 6 6 6 - 10 x x 9 6 6 6 6 -"],
        ["Gurduz Marina", "- 9 8c 6 6 x x 10 6 6 x - 10 x 12"],
        ["Stoianov Vitalii", "13 6 x - 8c 10 11 13 6 - 12 12 10 9c x"]
    ]),
    dept("Runners", [
        ["Starikov Yevhen", "8c 8c 6 x x x x 8c 9 6 - - 9c 10 6"],
        ["Moskalenko Alexandr", "- - - 9 13 6 6 - - 8c 6 6 - - 8c"],
        ["Artem Lynnyk", "6 6 x x x 11 - - 6 x x x 6 6 -"],
        ["Skutane Alisa", "- - 9 6 x x 10 6 - - 9 9 - - 6"]
    ]),
    dept("SHIBUI", [
        ["Manan Hakimi", "12 12 - - 12 12 x 12 12 12 - 6 6 x 12"],
        ["Reza Joya", "- - 12 12 6 6 12 - - - 12 12 12 12 -"]
    ]),
    dept("Hostess", [
        ["Tkacheva Valeriia", "- 8 x x 4 4 4 - - x 8 4 - 4 -"],
        ["Saprukina Olesia", "8 4 4 4 - - x - 8 4 4 - 4 - -"],
        ["Sharipova Valentina", "x x - 8 8 9 - 4 4 x x 8 9 x 4"],
        ["Otverchenko Sofia", "4 x 8 x - - 9 8 - 8 x - - 9 8"]
    ]),
    dept("Bartenders", [
        ["Skachkov Artem", "- - - 18/23 18/23 18/23 - - - - 18/23 18/23 18/23 - -"],
        ["Fedko Mikhail", "8 - x 8/18 8/18 - - 8/18 8 - - 8/18 9/18 x -"],
        ["Shevchuk Alina", "- 8/18 8/18 - - - 9/18 18 - 18 18 - - 9/18 8/18"],
        ["Loburtsev Igor", "- 18 18 18 18 13 - - - - 8/18 18 13 13 -"],
        ["Yaroshenko Vadim", "8/16 - - 8/16 - 9/18 13 8/16 - 8/18 8/16 - - - 8/16"],
        ["Naumov Oleksandr", "- - 17 10 10 10 - - - 17 10 10 10 - -"],
        ["Visik Kirill", "10 10 10/17 - - - 10 10 10 10/17 - - - 10 10"]
    ], true)
];
