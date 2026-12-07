<script lang="ts">
    import { token } from "$lib/stores/auth";
    import { goto } from "$app/navigation";
    import { workersState, getWorkers, getArchivedWorkers, reorderWorkers } from "$lib/stores/workers.svelte";
    import type { Worker } from "$lib/stores/workers.svelte";
    import { scheduleState, loadSchedule } from "$lib/stores/schedule.svelte";
    import type { ScheduleEntry } from "$lib/stores/schedule.svelte";
    import { SCHEDULE_SECTIONS, compareInSection, hasRole } from "$lib/schedule/sections";
    import { toShort, formatHour } from "$lib/schedule/time";
    import { periodFor, shiftPeriod, periodDays, periodTitle, weekday, todayKey } from "$lib/schedule/period";
    import type { ScheduleSection } from "$lib/schedule/sections";
    import { saveEntry, clearEntry, generatePeriod, clearGenerated } from "$lib/stores/schedule.svelte";
    import type { EntryInput, GenerateResult } from "$lib/stores/schedule.svelte";
    import { MORNING_HOURS, EVENING_HOURS } from "$lib/schedule/presets";
    import CellEditor from "$lib/components/schedule/cellEditor.svelte";
    import DayEditor from "$lib/components/schedule/dayEditor.svelte";
    import { listTipsDays, setTipsPaid } from "$lib/stores/tipsHistory.svelte";
    import type { TipsDaySummary } from "$lib/stores/tipsHistory.svelte";

    const today = todayKey();
    let period = $state(periodFor(today));
    let days = $derived(periodDays(period));

    let archivedLoaded = $state(false);

    $effect(() => {
        if (!$token) return;
        getWorkers($token);
        if (!archivedLoaded) {
            archivedLoaded = true;
            getArchivedWorkers($token).catch((error) => console.error(error));
        }
    });

    $effect(() => {
        if ($token) loadSchedule(period, $token);
    });

    // worker|date → ячейка
    let entryMap = $derived(new Map(scheduleState.entries.map((e) => [`${e.worker}|${e.date}`, e])));
    let dayMap = $derived(new Map(scheduleState.days.map((d) => [d.date, d])));
    let markMap = $derived(new Map(scheduleState.marks.map((m) => [m._id, m])));

    // ---------- режим "Tips": та же сетка, в клетках чаевые к выдаче ----------
    let viewMode = $state<"schedule" | "tips">("schedule");
    let tipsDays = $state<TipsDaySummary[]>([]);
    let tipsStatus = $state("");

    // чаевые периода грузим всегда: по ним меню даты знает, посчитан ли день
    let lastTipsRequest = 0;
    $effect(() => {
        const p = period;
        if (!$token) return;
        const id = ++lastTipsRequest;
        listTipsDays(p.from, p.to, $token)
            .then((result) => { if (id === lastTipsRequest) tipsDays = result; })
            .catch((error) => { console.error(error); if (id === lastTipsRequest) tipsDays = []; });
    });

    const savedTipDates = $derived(new Set(tipsDays.map((d) => d.date)));
    // worker|date → { final, paidOut }
    const tipsMap = $derived(new Map(
        tipsDays.flatMap((d) => d.people.map((p) => [`${p.worker}|${d.date}`, { final: p.final, paidOut: p.paidOut }] as const))
    ));
    // Σ за период и сколько ещё не забрал
    const tipsTotals = $derived.by(() => {
        const totals = new Map<string, { total: number; unpaid: number }>();
        for (const d of tipsDays) {
            for (const p of d.people) {
                const t = totals.get(p.worker) ?? { total: 0, unpaid: 0 };
                t.total += p.final;
                if (!p.paidOut) t.unpaid += p.final;
                totals.set(p.worker, t);
            }
        }
        return totals;
    });
    const moneyShort = (n: number) => (Math.round(n * 100) / 100).toString();

    // Edit в режиме Tips: клик по числу — "забрал / не забрал"
    async function togglePaid(workerId: string, date: string) {
        const day = tipsDays.find((d) => d.date === date);
        const person = day?.people.find((p) => p.worker === workerId);
        if (!day || !person || !$token) return;

        const next = !person.paidOut;
        person.paidOut = next; // сразу на экране
        tipsStatus = "saving…";
        try {
            await setTipsPaid(date, workerId, next, $token);
            tipsStatus = "saved";
        } catch (error) {
            console.error(error);
            person.paidOut = !next; // вернуть как было
            tipsStatus = "Couldn't save. Try again.";
        }
    }

    function viewTips(date: string) {
        closeDayMenu();
        goto(`/admin/tips/history?date=${date}`);
    }

    // архивные показываем, только если у них есть записи (смены или чаевые) в этом периоде
    let workersInPeriod = $derived.by(() => {
        const withEntries = new Set([
            ...scheduleState.entries.map((e) => e.worker),
            ...tipsDays.flatMap((d) => d.people.map((p) => p.worker))
        ]);
        const archived = workersState.archived.filter((w) => withEntries.has(w._id));
        return [...workersState.workers, ...archived];
    });

    let sections = $derived(
        SCHEDULE_SECTIONS
            .map((section) => ({
                ...section,
                workers: workersInPeriod
                    .filter((w) => hasRole(w, section.roles))
                    .sort(compareInSection)
            }))
            .filter((section) => section.workers.length > 0)
    );

    function cellLabel(entry: ScheduleEntry | undefined, is24h: boolean): string {
        if (!entry) return "";
        if (entry.kind === "shift" && entry.start !== undefined) {
            const start = toShort(entry.start, is24h);
            return entry.end !== undefined ? `${start}/${entry.end}` : start;
        }
        if (entry.kind === "special") {
            const code = entry.mark ? markMap.get(entry.mark)?.code ?? "?" : "?";
            return entry.start !== undefined ? `${toShort(entry.start, is24h)}${code}` : code;
        }
        return "";
    }

    function cellTitle(entry: ScheduleEntry | undefined): string {
        if (!entry) return "";
        if (entry.kind === "off") return "Day off";
        if (entry.kind === "special") {
            const mark = entry.mark ? markMap.get(entry.mark) : undefined;
            return mark?.title || mark?.code || "";
        }
        const time = entry.end !== undefined
            ? `${formatHour(entry.start ?? 0)}–${formatHour(entry.end)}`
            : `from ${formatHour(entry.start ?? 0)}`;
        return time + (entry.opensAlone ? " · opens alone" : "") + (entry.senior ? " · senior" : "") + (entry.generated ? " · generated" : "");
    }

    function markColor(entry: ScheduleEntry | undefined): string | undefined {
        if (entry?.kind !== "special" || !entry.mark) return undefined;
        return markMap.get(entry.mark)?.color;
    }

    const fullName = (w: Worker) => `${w.surname} ${w.name}`;

    // --- редактирование ---
    let editMode = $state(false);
    let editingCell = $state<{ worker: Worker; date: string; section: ScheduleSection } | null>(null);
    let editingDay = $state<string | null>(null);

    // Кисть: выбрал значение — тыкаешь в клетки
    type Brush =
        | { type: "shift"; start: number; end: number | null; label: string }
        | { type: "off" }
        | { type: "mark"; mark: string }
        | { type: "clear" }
        | { type: "opensAlone" }
        | { type: "senior" };

    let brush = $state<Brush | null>(null);
    let brushKey = $state("");

    function pickBrush(key: string, value: Brush) {
        if (brushKey === key) {
            brush = null;
            brushKey = "";
        } else {
            brush = value;
            brushKey = key;
        }
    }

    const brushShifts: Brush[] = [
        ...MORNING_HOURS.map((h) => ({ type: "shift" as const, start: h, end: null, label: toShort(h, false) })),
        ...EVENING_HOURS.map((h) => ({ type: "shift" as const, start: h, end: null, label: toShort(h, false) })),
        { type: "shift", start: 8, end: 18, label: "8/18" },
        { type: "shift", start: 18, end: 23, label: "18/23" }
    ];

    function applyBrush(worker: Worker, date: string) {
        if (!brush || !$token) return;
        const entry = entryMap.get(`${worker._id}|${date}`);
        let input: EntryInput | null = null;

        switch (brush.type) {
            case "shift":
                input = { kind: "shift", start: brush.start, end: brush.end };
                break;
            case "off":
                input = { kind: "off" };
                break;
            case "mark":
                input = { kind: "special", mark: brush.mark };
                break;
            case "clear":
                if (entry) clearEntry(worker._id, date, $token);
                return;
            case "opensAlone":
            case "senior":
                // флаги ставятся только на уже поставленную смену
                if (entry?.kind !== "shift") return;
                input = {
                    kind: "shift",
                    start: entry.start,
                    end: entry.end ?? null,
                    opensAlone: brush.type === "opensAlone" ? !entry.opensAlone : entry.opensAlone,
                    senior: brush.type === "senior" ? !entry.senior : entry.senior
                };
                break;
        }

        if (input) saveEntry(worker._id, date, input, $token);
    }

    function onCellClick(worker: Worker, date: string, section: ScheduleSection) {
        if (!editMode) return;
        if (viewMode === "tips") {
            if (tipsMap.has(`${worker._id}|${date}`)) togglePaid(worker._id, date);
            return;
        }
        if (brush) applyBrush(worker, date);
        else editingCell = { worker, date, section };
    }

    // нажатие на дату — меню инструментов дня под ней
    let dayMenu = $state<{ date: string; x: number; y: number } | null>(null);
    const MENU_WIDTH = 190;

    function onDayClick(date: string, event: MouseEvent) {
        if (dayMenu?.date === date) {
            dayMenu = null;
            return;
        }
        const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
        const x = Math.max(8, Math.min(rect.left, window.innerWidth - MENU_WIDTH - 8));
        dayMenu = { date, x, y: rect.bottom + 4 };
    }

    function closeDayMenu() {
        dayMenu = null;
    }

    function countTips(date: string) {
        closeDayMenu();
        goto(`/admin/tips?date=${date}`);
    }

    function editDay(date: string) {
        closeDayMenu();
        editingDay = date;
    }

    function toggleEdit() {
        editMode = !editMode;
        brush = null;
        brushKey = "";
    }

    // --- порядок строк ---
    async function moveWorker(sectionWorkers: Worker[], index: number, step: -1 | 1) {
        const target = index + step;
        if (!$token || target < 0 || target >= sectionWorkers.length) return;

        const ids = sectionWorkers.map((w) => w._id);
        [ids[index], ids[target]] = [ids[target], ids[index]];

        try {
            await reorderWorkers(ids, $token);
        } catch (error) {
            console.error(error);
            scheduleState.saveError = "Couldn't change the order. Try again.";
        }
    }

    // --- генератор ---
    let generating = $state(false);
    let generateResult = $state<GenerateResult | null>(null);
    let generateMessage = $state("");

    const generatedCount = $derived(scheduleState.entries.filter((e) => e.generated).length);

    async function runGenerate() {
        if (!$token) return;
        if (!confirm(`Fill empty hall cells for ${periodTitle(period)}? Cells you set by hand stay as they are.`)) return;

        generating = true;
        generateMessage = "";
        try {
            generateResult = await generatePeriod(period, $token);
            generateMessage = `Added ${generateResult.created} shift(s).`;
        } catch (error) {
            console.error(error);
            generateMessage = "Couldn't generate. Check the connection and try again.";
        } finally {
            generating = false;
        }
    }

    async function runClearGenerated() {
        if (!$token) return;
        if (!confirm(`Remove ${generatedCount} generated shift(s) in ${periodTitle(period)}? Cells you changed by hand stay.`)) return;

        generating = true;
        generateMessage = "";
        try {
            const result = await clearGenerated(period, $token);
            generateResult = null;
            generateMessage = `Removed ${result.removed} generated shift(s).`;
        } catch (error) {
            console.error(error);
            generateMessage = "Couldn't clear. Try again.";
        } finally {
            generating = false;
        }
    }

    // отчёт относится к периоду, для которого его сделали
    $effect(() => {
        period;
        generateResult = null;
        generateMessage = "";
    });

    // --- подсказки ---
    // сколько "открывается один" в каждый день: 0 — нормально (открывают вдвоём), больше 1 — ошибка
    let opensCount = $derived.by(() => {
        const counts = new Map<string, number>();
        for (const e of scheduleState.entries) {
            if (e.kind === "shift" && e.opensAlone) counts.set(e.date, (counts.get(e.date) ?? 0) + 1);
        }
        return counts;
    });

    // сколько рабочих дней у человека за период (смены и отметки, без выходных)
    let shiftsCount = $derived.by(() => {
        const counts = new Map<string, number>();
        for (const e of scheduleState.entries) {
            if (e.kind !== "off") counts.set(e.worker, (counts.get(e.worker) ?? 0) + 1);
        }
        return counts;
    });
</script>

<svelte:window onkeydown={(e) => { if (e.key === "Escape") closeDayMenu(); }} onresize={closeDayMenu} />

{#if !$token}
    <p class="hint">Log in to see the schedule.</p>
{:else}
<div class="schedule-page">
    <div class="period">
        <button class="nav" aria-label="Previous period" onclick={() => period = shiftPeriod(period, -1)}>‹</button>
        <span class="period-title">{periodTitle(period)}</span>
        <button class="nav" aria-label="Next period" onclick={() => period = shiftPeriod(period, 1)}>›</button>
        {#if period.from !== periodFor(today).from}
            <button class="today" onclick={() => period = periodFor(today)}>Today</button>
        {/if}
        {#if scheduleState.loading}
            <span class="status">loading…</span>
        {/if}
        <div class="mode-toggle" role="tablist">
            <button role="tab" class:on={viewMode === "schedule"} onclick={() => viewMode = "schedule"}>Schedule</button>
            <button role="tab" class:on={viewMode === "tips"} onclick={() => viewMode = "tips"}>Tips</button>
        </div>
        <a class="settings-link" href="/admin/schedule/settings">Settings</a>
        <button class="edit-toggle" class:on={editMode} onclick={toggleEdit}>
            {editMode ? "Done" : "Edit"}
        </button>
        {#if editMode && viewMode === "tips"}
            {#if tipsStatus}<span class="status" class:error-text={tipsStatus.startsWith("Couldn't")}>{tipsStatus}</span>{/if}
        {:else if editMode}
            {#if scheduleState.saving > 0}
                <span class="status">saving…</span>
            {:else if scheduleState.saveError}
                <span class="status error-text">{scheduleState.saveError}</span>
            {:else}
                <span class="status">saved</span>
            {/if}
        {/if}
    </div>

    {#if editMode && viewMode === "tips"}
        <div class="tips-edit-hint">Tap an amount to mark it as paid out — tap again to undo.</div>
    {/if}

    {#if editMode && viewMode === "schedule"}
        <div class="generator">
            <button class="gen-button" disabled={generating} onclick={runGenerate}>
                {generating ? "Working…" : "Generate"}
            </button>
            {#if generatedCount > 0}
                <button class="gen-clear" disabled={generating} onclick={runClearGenerated}>
                    Clear generated ({generatedCount})
                </button>
            {/if}
            <span class="gen-hint">fills empty cells of managers, waiters and runners</span>
        </div>

        {#if generateMessage || generateResult}
            <div class="gen-report">
                {#if generateMessage}<div class="gen-message">{generateMessage}</div>{/if}
                {#if generateResult}
                    {#each generateResult.notes as note}
                        <div class="gen-note">{note}</div>
                    {/each}
                    {#if generateResult.report.length}
                        <div class="gen-title">Couldn't fill:</div>
                        <ul>
                            {#each generateResult.report as item}
                                <li><b>{weekday(item.date)} {Number(item.date.slice(8))}</b> — {item.message}</li>
                            {/each}
                        </ul>
                    {:else}
                        <div class="gen-ok">All norms are covered.</div>
                    {/if}
                {/if}
                <button class="gen-close" aria-label="Close report" onclick={() => { generateResult = null; generateMessage = ""; }}>×</button>
            </div>
        {/if}

        <div class="brush">
            <div class="brush-title">
                {brush ? "Brush is on — tap cells to apply. Tap the value again to turn it off." : "Tap a cell to edit it, or pick a value to paint several cells"}
            </div>
            <div class="brush-chips">
                {#each brushShifts as value}
                    {#if value.type === "shift"}
                        <button class="chip" class:active={brushKey === `s${value.start}-${value.end}`} onclick={() => pickBrush(`s${value.start}-${value.end}`, value)}>
                            {value.label}
                        </button>
                    {/if}
                {/each}
                <button class="chip chip-off" class:active={brushKey === "off"} onclick={() => pickBrush("off", { type: "off" })}>off</button>
                {#each scheduleState.marks as mark (mark._id)}
                    <button class="chip" class:active={brushKey === `m${mark._id}`} style:background={mark.color} onclick={() => pickBrush(`m${mark._id}`, { type: "mark", mark: mark._id })}>
                        {mark.code}
                    </button>
                {/each}
                <button class="chip chip-opens" class:active={brushKey === "opens"} onclick={() => pickBrush("opens", { type: "opensAlone" })}>± opens</button>
                <button class="chip chip-senior" class:active={brushKey === "senior"} onclick={() => pickBrush("senior", { type: "senior" })}>± senior</button>
                <button class="chip" class:active={brushKey === "clear"} onclick={() => pickBrush("clear", { type: "clear" })}>clear</button>
            </div>
        </div>
    {/if}

    {#if scheduleState.error}
        <p class="error">{scheduleState.error}</p>
    {/if}

    <div class="table-wrap" onscroll={closeDayMenu}>
        <table class="schedule">
            <thead>
                <tr>
                    <th class="name-col corner"></th>
                    {#each days as day (day)}
                        {@const dayInfo = dayMap.get(day)}
                        <th
                            class:gm-day={dayInfo?.gmAdmin}
                            class:closed-day={dayInfo?.closed}
                            class:today-col={day === today}
                            class:clickable={true}
                            title={[dayInfo?.label, dayInfo?.gmAdmin && "General manager is the admin", dayInfo?.holiday && "Public holiday", dayInfo?.businessBreakfast && "Business breakfast", "tap for day tools"].filter(Boolean).join(" · ")}
                            class:menu-open={dayMenu?.date === day}
                            class:tips-saved={viewMode === "tips" && savedTipDates.has(day)}
                            class:tips-missing={viewMode === "tips" && !savedTipDates.has(day)}
                            onclick={(e) => onDayClick(day, e)}
                        >
                            <div class="day-num" class:holiday={dayInfo?.holiday}>{Number(day.slice(8))}</div>
                            <div class="day-week">{weekday(day)}</div>
                            {#if dayInfo?.businessBreakfast}
                                <div class="day-tag" title="Business breakfast">BB</div>
                            {/if}
                        </th>
                    {/each}
                    {#if viewMode === "tips"}
                        <th class="sum-col" title="Tips in this period / not paid out yet">Σ €</th>
                    {:else}
                        <th class="sum-col" title="Working days in this period">Σ</th>
                    {/if}
                </tr>
            </thead>
            <tbody>
                {#if viewMode === "schedule"}
                <tr class="opens-row">
                    <td class="name-col">opens alone</td>
                    {#each days as day (day)}
                        {@const count = opensCount.get(day) ?? 0}
                        <td class:problem={count > 1}>{count || ""}</td>
                    {/each}
                    <td class="sum-col"></td>
                </tr>
                {/if}
                {#each sections as section (section.id)}
                    {#if section.title}
                        <tr class="dept-row">
                            <td class="name-col">{section.title}</td>
                            <td colspan={days.length + 1}></td>
                        </tr>
                    {/if}
                    {#each section.workers as worker, index (worker._id)}
                        <tr class:archived={worker.active === false}>
                            <td class="name-col" title={fullName(worker)}>
                                {#if editMode}
                                    <span class="move">
                                        <button aria-label="Move up" disabled={index === 0} onclick={() => moveWorker(section.workers, index, -1)}>▲</button>
                                        <button aria-label="Move down" disabled={index === section.workers.length - 1} onclick={() => moveWorker(section.workers, index, 1)}>▼</button>
                                    </span>
                                {/if}
                                {fullName(worker)}
                            </td>
                            {#each days as day (day)}
                                {@const entry = entryMap.get(`${worker._id}|${day}`)}
                                {#if viewMode === "tips"}
                                    {@const tip = tipsMap.get(`${worker._id}|${day}`)}
                                    <td
                                        class="cell tip"
                                        class:tip-unpaid={tip && !tip.paidOut}
                                        class:tip-paid={tip?.paidOut}
                                        class:today-col={day === today}
                                        class:clickable={editMode && !!tip}
                                        title={tip ? `${moneyShort(tip.final)} € · ${tip.paidOut ? "paid out" : "not paid out"}` : ""}
                                        onclick={() => onCellClick(worker, day, section)}
                                    >
                                        {tip ? moneyShort(tip.final) : ""}
                                    </td>
                                {:else}
                                <td
                                    class="cell"
                                    class:off={entry?.kind === "off"}
                                    class:opens-alone={entry?.kind === "shift" && entry.opensAlone}
                                    class:senior={entry?.kind === "shift" && entry.senior && !entry.opensAlone}
                                    class:closed-day={dayMap.get(day)?.closed}
                                    class:today-col={day === today}
                                    class:clickable={editMode}
                                    class:generated={entry?.generated}
                                    style:background={markColor(entry)}
                                    title={cellTitle(entry)}
                                    onclick={() => onCellClick(worker, day, section)}
                                >
                                    {cellLabel(entry, section.is24h)}
                                </td>
                                {/if}
                            {/each}
                            {#if viewMode === "tips"}
                                {@const t = tipsTotals.get(worker._id)}
                                <td class="sum-col tips-sum">
                                    {#if t}
                                        <div>{moneyShort(t.total)}</div>
                                        {#if t.unpaid > 0}<div class="unpaid" title="Not paid out yet">{moneyShort(t.unpaid)}</div>{/if}
                                    {/if}
                                </td>
                            {:else}
                                <td class="sum-col">{shiftsCount.get(worker._id) ?? ""}</td>
                            {/if}
                        </tr>
                    {/each}
                {:else}
                    <tr>
                        <td class="name-col">—</td>
                        <td colspan={days.length + 1} class="empty">No staff to show</td>
                    </tr>
                {/each}
            </tbody>
        </table>
    </div>

    {#if editingCell}
        <CellEditor
            worker={editingCell.worker}
            date={editingCell.date}
            section={editingCell.section}
            entry={entryMap.get(`${editingCell.worker._id}|${editingCell.date}`)}
            onClose={() => editingCell = null}
        />
    {/if}

    {#if dayMenu}
        {@const menu = dayMenu}
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="day-menu-backdrop" onclick={closeDayMenu}></div>
        <div class="day-menu" role="menu" style:left="{menu.x}px" style:top="{menu.y}px" style:width="{MENU_WIDTH}px">
            <div class="day-menu__title">{weekday(menu.date)} {Number(menu.date.slice(8))}.{Number(menu.date.slice(5, 7))}</div>
            {#if savedTipDates.has(menu.date)}
                <button role="menuitem" onclick={() => viewTips(menu.date)}>
                    <span class="day-menu__icon">👁</span> View tips
                </button>
            {:else}
                <button role="menuitem" onclick={() => countTips(menu.date)}>
                    <span class="day-menu__icon">€</span> Count tips
                </button>
            {/if}
            {#if editMode}
                <button role="menuitem" onclick={() => editDay(menu.date)}>
                    <span class="day-menu__icon">✎</span> Edit day
                </button>
            {/if}
        </div>
    {/if}

    {#if editingDay}
        <DayEditor
            date={editingDay}
            day={dayMap.get(editingDay)}
            onClose={() => editingDay = null}
        />
    {/if}

    {#if viewMode === "tips"}
    <div class="legend">
        <span><i class="swatch tip-unpaid-swatch"></i>not paid out</span>
        <span><i class="swatch tip-paid-swatch"></i>paid out</span>
        <span><b class="legend-saved">12</b>day counted</span>
        <span class="legend-hint">Σ € — total for the period, under it — not paid out yet</span>
    </div>
    {:else}
    <div class="legend">
        <span><i class="swatch opens-alone"></i>opens alone</span>
        <span><i class="swatch senior"></i>senior / admin</span>
        <span><i class="swatch gm"></i>GM is the admin</span>
        <span><i class="swatch off"></i>day off</span>
        <span><i class="legend-generated">10</i>generated</span>
        <span><b class="legend-holiday">12</b>public holiday</span>
        <span><b class="legend-bb">BB</b>business breakfast</span>
        <span class="legend-hint">tap a date for day tools (count tips, edit the day)</span>
    </div>
    {/if}
</div>
{/if}

<style>
    .hint {
        text-align: center;
        color: #888;
    }

    .schedule-page {
        padding: 0 12px;
        font-family: "Roboto", sans-serif;
    }

    .period {
        display: flex;
        align-items: center;
        gap: 10px;
        margin-bottom: 12px;
        flex-wrap: wrap;
    }

    .period-title {
        font-size: 20px;
        font-weight: 600;
        min-width: 190px;
        text-align: center;
    }

    .nav {
        width: 32px;
        height: 32px;
        border-radius: 999px;
        border: 1px solid #e5e7eb;
        background: #f8fafc;
        font-size: 18px;
        line-height: 1;
        cursor: pointer;
    }

    .nav:hover,
    .today:hover {
        border-color: #93c5fd;
        color: #1d4ed8;
    }

    .today {
        border: 1px solid #e5e7eb;
        background: #f8fafc;
        border-radius: 999px;
        padding: 6px 12px;
        font-size: 13px;
        cursor: pointer;
    }

    .status {
        font-size: 13px;
        color: #9ca3af;
    }

    .error {
        color: #b91c1c;
        font-size: 14px;
    }

    .table-wrap {
        overflow-x: auto;
        max-width: 100%;
        -webkit-overflow-scrolling: touch;
    }

    .schedule {
        border-collapse: separate;
        border-spacing: 0;
        /* у ячеек линии справа и снизу, у таблицы — сверху и слева */
        border-top: 1px solid #b7b7b7;
        border-left: 1px solid #b7b7b7;
        font-size: 13px;
        white-space: nowrap;
    }

    .schedule th,
    .schedule td {
        border-right: 1px solid #b7b7b7;
        border-bottom: 1px solid #b7b7b7;
        text-align: center;
        padding: 0;
    }

    .schedule thead th {
        position: sticky;
        top: 0;
        background: #fff;
        z-index: 2;
        min-width: 40px;
        padding: 4px 2px;
        font-weight: normal;
    }

    .day-num {
        font-weight: 700;
        font-size: 12px;
    }

    .day-num.holiday {
        color: #dc2626;
        text-decoration: underline;
    }

    .day-tag {
        font-size: 9px;
        font-weight: 700;
        background: #fde68a;
        border-radius: 3px;
        margin: 1px auto 0;
        width: fit-content;
        padding: 0 3px;
    }

    .day-week {
        font-size: 11px;
        color: #374151;
    }

    th.today-col {
        box-shadow: inset 0 -3px 0 #2563eb;
    }

    td.today-col:not(.off):not(.opens-alone):not(.senior) {
        background: #f0f6ff;
    }

    th.gm-day {
        background: #00e000 !important;
    }

    .closed-day {
        background: #ff3fd5 !important;
    }

    .name-col {
        position: sticky;
        left: 0;
        z-index: 1;
        background: #efefef;
        text-align: left !important;
        padding: 0 8px !important;
        min-width: 150px;
        max-width: 150px;
        overflow: hidden;
        text-overflow: ellipsis;
        font-size: 14px;
    }

    .corner {
        z-index: 3 !important;
    }

    .move {
        display: inline-flex;
        flex-direction: column;
        vertical-align: middle;
        margin-right: 4px;
    }

    .move button {
        border: none;
        background: none;
        padding: 0 2px;
        font-size: 8px;
        line-height: 10px;
        color: #6b7280;
        cursor: pointer;
    }

    .move button:hover:not(:disabled) {
        color: #1d4ed8;
    }

    .move button:disabled {
        opacity: 0.25;
        cursor: default;
    }

    .cell {
        height: 26px;
        min-width: 40px;
    }

    .dept-row td {
        background: #e6b8af;
        height: 22px;
    }

    .dept-row .name-col {
        background: #e6b8af;
        font-weight: 700;
    }

    .archived .name-col {
        color: #9ca3af;
        font-style: italic;
    }

    .empty {
        color: #9ca3af;
        padding: 12px !important;
    }

    .off {
        background: #000;
    }

    .opens-alone {
        background: #00ffff;
    }

    .senior {
        background: #ffff00;
    }

    .legend {
        display: flex;
        flex-wrap: wrap;
        gap: 8px 16px;
        margin-top: 12px;
        font-size: 13px;
        color: #374151;
    }

    .legend span {
        display: flex;
        align-items: center;
        gap: 6px;
    }

    .swatch {
        display: inline-block;
        width: 14px;
        height: 14px;
        border: 1px solid #9ca3af;
    }

    th.menu-open {
        box-shadow: inset 0 0 0 2px #2563eb;
    }

    .day-menu-backdrop {
        position: fixed;
        inset: 0;
        z-index: 40;
    }

    .day-menu {
        position: fixed;
        z-index: 41;
        background: white;
        border: 1px solid #e5e7eb;
        border-radius: 10px;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
        padding: 6px;
        font-family: "Roboto", sans-serif;
    }

    .day-menu__title {
        font-size: 12px;
        color: #6b7280;
        padding: 4px 8px 6px;
    }

    .day-menu button {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 100%;
        border: none;
        background: none;
        padding: 8px;
        border-radius: 6px;
        font-size: 14px;
        text-align: left;
        cursor: pointer;
        color: #111827;
    }

    .day-menu button:hover {
        background: #eff6ff;
        color: #1d4ed8;
    }

    .day-menu__icon {
        width: 18px;
        text-align: center;
        color: #6b7280;
    }

    .legend-hint {
        color: #9ca3af;
    }

    .legend-holiday {
        color: #dc2626;
        text-decoration: underline;
        font-size: 12px;
    }

    .legend-bb {
        font-size: 9px;
        background: #fde68a;
        border-radius: 3px;
        padding: 0 3px;
    }

    .swatch.gm {
        background: #00e000;
    }

    .mode-toggle {
        display: inline-flex;
        border: 1px solid #e5e7eb;
        border-radius: 999px;
        padding: 2px;
        background: #f8fafc;
    }

    .mode-toggle button {
        border: none;
        background: none;
        border-radius: 999px;
        padding: 4px 12px;
        font-size: 13px;
        cursor: pointer;
        color: #6b7280;
    }

    .mode-toggle button.on {
        background: #111827;
        color: white;
    }

    .tips-edit-hint {
        background: #f8fafc;
        border: 1px solid #e5e7eb;
        border-radius: 12px;
        padding: 8px 12px;
        margin-bottom: 12px;
        font-size: 13px;
        color: #6b7280;
    }

    .cell.tip {
        font-size: 12px;
    }

    td.tip-unpaid {
        background: #bbf7d0 !important;
        color: #065f46;
        font-weight: 600;
    }

    td.tip-paid {
        background: #e5e7eb !important;
        color: #6b7280;
    }

    th.tips-missing .day-num,
    th.tips-missing .day-week {
        opacity: 0.4;
    }

    th.tips-saved {
        box-shadow: inset 0 -3px 0 #10b981;
    }

    .tips-sum {
        font-size: 12px;
        line-height: 1.2;
        padding: 2px 4px !important;
    }

    .tips-sum .unpaid {
        color: #b45309;
        font-size: 11px;
    }

    .tip-unpaid-swatch {
        background: #bbf7d0;
    }

    .tip-paid-swatch {
        background: #e5e7eb;
    }

    .legend-saved {
        font-size: 12px;
        box-shadow: inset 0 -3px 0 #10b981;
        padding: 0 3px;
    }

    .settings-link {
        margin-left: auto;
        font-size: 13px;
        color: #6b7280;
        text-decoration: none;
    }

    .settings-link:hover {
        color: #1d4ed8;
    }

    .edit-toggle {
        border: 1px solid #e5e7eb;
        background: #f8fafc;
        border-radius: 999px;
        padding: 6px 14px;
        font-size: 13px;
        cursor: pointer;
    }

    .edit-toggle.on {
        background: #2563eb;
        border-color: #2563eb;
        color: white;
    }

    .error-text {
        color: #b91c1c;
    }

    .generator {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        margin-bottom: 10px;
    }

    .gen-button {
        height: 34px;
        padding: 0 16px;
        border-radius: 8px;
        border: 1px solid #111827;
        background: #111827;
        color: white;
        font-size: 14px;
        cursor: pointer;
    }

    .gen-clear {
        height: 34px;
        padding: 0 12px;
        border-radius: 8px;
        border: 1px solid #d1d5db;
        background: white;
        font-size: 13px;
        cursor: pointer;
    }

    .gen-button:disabled,
    .gen-clear:disabled {
        opacity: 0.5;
        cursor: default;
    }

    .gen-hint {
        font-size: 12px;
        color: #9ca3af;
    }

    .gen-report {
        position: relative;
        border: 1px solid #fde68a;
        background: #fffbeb;
        border-radius: 12px;
        padding: 10px 36px 10px 12px;
        margin-bottom: 12px;
        font-size: 13px;
        color: #374151;
    }

    .gen-report ul {
        margin: 4px 0 0;
        padding-left: 18px;
    }

    .gen-message {
        font-weight: 500;
        margin-bottom: 4px;
    }

    .gen-note {
        color: #92400e;
    }

    .gen-title {
        margin-top: 6px;
        color: #92400e;
        font-weight: 500;
    }

    .gen-ok {
        color: #047857;
    }

    .gen-close {
        position: absolute;
        top: 6px;
        right: 8px;
        border: none;
        background: none;
        font-size: 18px;
        color: #9ca3af;
        cursor: pointer;
    }

    .cell.generated {
        font-style: italic;
        color: #4b5563;
    }

    .legend-generated {
        font-style: italic;
        color: #4b5563;
        font-size: 12px;
    }

    .brush {
        background: #f8fafc;
        border: 1px solid #e5e7eb;
        border-radius: 12px;
        padding: 10px 12px;
        margin-bottom: 12px;
    }

    .brush-title {
        font-size: 12px;
        color: #6b7280;
        margin-bottom: 8px;
    }

    .brush-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
    }

    .chip {
        min-width: 34px;
        height: 30px;
        padding: 0 8px;
        border-radius: 8px;
        border: 1px solid #d1d5db;
        background: white;
        font-size: 13px;
        cursor: pointer;
        color: #111;
    }

    .chip.active {
        outline: 2px solid #2563eb;
        outline-offset: 1px;
    }

    .chip-off {
        background: #000;
        color: white;
        border-color: #000;
    }

    .chip-opens {
        background: #00ffff;
    }

    .chip-senior {
        background: #ffff00;
    }

    .clickable {
        cursor: pointer;
    }

    td.clickable:hover {
        outline: 2px solid #2563eb;
        outline-offset: -2px;
    }

    .sum-col {
        min-width: 34px;
        font-size: 12px;
        color: #6b7280;
        background: #fafafa;
    }

    .opens-row td {
        font-size: 11px;
        color: #9ca3af;
        height: 20px;
    }

    .opens-row .name-col {
        font-size: 11px;
        color: #6b7280;
    }

    .opens-row td.problem {
        color: #b91c1c;
        font-weight: 700;
        background: #fef2f2;
    }

    @media (max-width: 500px) {
        .name-col {
            min-width: 110px;
            max-width: 110px;
            font-size: 12px;
        }
    }
</style>
