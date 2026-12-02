<script lang="ts">
    import Sheet from "./sheet.svelte";
    import { untrack } from "svelte";
    import { token } from "$lib/stores/auth";
    import { scheduleState, saveEntry, clearEntry, setOffRange, createMark } from "$lib/stores/schedule.svelte";
    import type { ScheduleEntry, EntryInput } from "$lib/stores/schedule.svelte";
    import type { Worker } from "$lib/stores/workers.svelte";
    import type { ScheduleSection } from "$lib/schedule/sections";
    import { MORNING_HOURS, EVENING_HOURS, BAR_PAIRS, BAR_SINGLE } from "$lib/schedule/presets";
    import { toShort, toHour24 } from "$lib/schedule/time";
    import { weekday } from "$lib/schedule/period";

    let { worker, date, section, entry, onClose }: {
        worker: Worker;
        date: string;
        section: ScheduleSection;
        entry: ScheduleEntry | undefined;
        onClose: () => void;
    } = $props();

    const title = $derived(`${worker.surname} ${worker.name} · ${weekday(date)} ${Number(date.slice(8))}`);
    const isShift = $derived(entry?.kind === "shift");

    async function save(input: EntryInput, close = true) {
        if (!$token) return;
        const saved = await saveEntry(worker._id, date, input, $token);
        if (saved && close) onClose();
    }

    // выбор времени сохраняет флаги, если они уже стояли
    function pickShift(start: number, end: number | null = null) {
        save({
            kind: "shift",
            start,
            end,
            opensAlone: isShift ? entry!.opensAlone : false,
            senior: isShift ? entry!.senior : false
        });
    }

    function toggleFlag(flag: "opensAlone" | "senior") {
        if (!entry || entry.kind !== "shift") return;
        save({
            kind: "shift",
            start: entry.start,
            end: entry.end ?? null,
            opensAlone: flag === "opensAlone" ? !entry.opensAlone : entry.opensAlone,
            senior: flag === "senior" ? !entry.senior : entry.senior
        }, false);
    }

    // --- особые отметки ---
    // время для отметки (например 12SH); "" — без времени
    // начальные значения берём один раз при открытии окна
    let markHour = $state(untrack(() =>
        entry?.kind === "special" && entry.start !== undefined ? String(entry.start) : ""
    ));

    function pickMark(markId: string) {
        save({
            kind: "special",
            mark: markId,
            start: markHour === "" ? undefined : Number(markHour)
        });
    }

    let creatingMark = $state(false);
    let newMark = $state({ code: "", title: "", color: "#ff0000" });
    let markError = $state("");

    async function saveNewMark() {
        if (!$token) return;
        if (!newMark.code.trim()) {
            markError = "Enter a code";
            return;
        }

        try {
            const mark = await createMark({ ...newMark, code: newMark.code.trim() }, $token);
            creatingMark = false;
            pickMark(mark._id);
        } catch (error) {
            markError = String(error).includes("409")
                ? "This code already exists"
                : "Couldn't create the mark. Try again.";
        }
    }

    // --- свой вариант времени ---
    let customStart = $state("");
    let customEnd = $state("");
    let customError = $state("");

    function saveCustom() {
        const start = Number(customStart);
        const end = customEnd === "" ? null : Number(customEnd);

        if (customStart === "" || !Number.isInteger(start) || start < 0 || start > 23) {
            customError = "Start must be a whole hour";
            return;
        }
        if (end !== null && (!Number.isInteger(end) || end < 0 || end > 24)) {
            customError = "End must be a whole hour";
            return;
        }

        // у обычных блоков вводят короткую запись (6 = 18:00)
        pickShift(toHour24(start, section.is24h || end !== null), end);
    }

    // --- выходные диапазоном ---
    let rangeOpen = $state(false);
    let rangeFrom = $state(untrack(() => date));
    let rangeTo = $state(untrack(() => date));

    const replacedCount = $derived(
        scheduleState.entries.filter(
            (e) => e.worker === worker._id && e.kind !== "off" && e.date >= rangeFrom && e.date <= rangeTo
        ).length
    );

    async function saveRange() {
        if (!$token || !rangeFrom || !rangeTo || rangeFrom > rangeTo) return;
        const saved = await setOffRange(worker._id, rangeFrom, rangeTo, $token);
        if (saved) onClose();
    }

    async function clear() {
        if (!$token) return;
        const done = await clearEntry(worker._id, date, $token);
        if (done) onClose();
    }

    const isCurrentShift = (start: number, end: number | null) =>
        entry?.kind === "shift" && entry.start === start && (entry.end ?? null) === end;
</script>

<Sheet {title} {onClose}>
    {#if section.is24h}
        <div class="label">Shift</div>
        <div class="chips">
            {#each BAR_PAIRS as [start, end]}
                <button class="chip" class:active={isCurrentShift(start, end)} onclick={() => pickShift(start, end)}>
                    {start}/{end}
                </button>
            {/each}
            {#each BAR_SINGLE as start}
                <button class="chip" class:active={isCurrentShift(start, null)} onclick={() => pickShift(start)}>
                    {start}
                </button>
            {/each}
        </div>
    {:else}
        <div class="label">Morning</div>
        <div class="chips">
            {#each MORNING_HOURS as hour}
                <button class="chip" class:active={isCurrentShift(hour, null)} onclick={() => pickShift(hour)}>
                    {toShort(hour, false)}
                </button>
            {/each}
        </div>
        <div class="label">Evening</div>
        <div class="chips">
            {#each EVENING_HOURS as hour}
                <button class="chip" class:active={isCurrentShift(hour, null)} onclick={() => pickShift(hour)}>
                    {toShort(hour, false)}
                </button>
            {/each}
        </div>
    {/if}

    <details class="custom">
        <summary>Other time</summary>
        <div class="row">
            <input type="number" min="0" max="23" placeholder={section.is24h ? "start" : "6"} bind:value={customStart} oninput={() => customError = ""} />
            <span>/</span>
            <input type="number" min="0" max="24" placeholder="end" bind:value={customEnd} oninput={() => customError = ""} />
            <button class="chip" onclick={saveCustom}>OK</button>
        </div>
        <div class="hint">
            {section.is24h ? "Hours in 24h, end is optional" : "Short form like in the sheet: 6 = 18:00. With an end — 24h"}
        </div>
        {#if customError}<div class="error">{customError}</div>{/if}
    </details>

    <div class="label">Flags</div>
    <div class="chips">
        <button
            class="chip flag-opens"
            class:active={entry?.kind === "shift" && entry.opensAlone}
            disabled={!isShift}
            onclick={() => toggleFlag("opensAlone")}
        >opens alone</button>
        <button
            class="chip flag-senior"
            class:active={entry?.kind === "shift" && entry.senior}
            disabled={!isShift}
            onclick={() => toggleFlag("senior")}
        >senior</button>
    </div>
    {#if !isShift}
        <div class="hint">Pick a time first, then set flags</div>
    {/if}

    <div class="label">Other</div>
    <div class="chips">
        <button class="chip off" class:active={entry?.kind === "off"} onclick={() => save({ kind: "off" })}>day off</button>
        {#each scheduleState.marks as mark (mark._id)}
            <button
                class="chip"
                class:active={entry?.kind === "special" && entry.mark === mark._id}
                style:background={mark.color}
                title={mark.title}
                onclick={() => pickMark(mark._id)}
            >{mark.code}</button>
        {/each}
        <button class="chip" aria-label="New mark" onclick={() => { creatingMark = !creatingMark; markError = ""; }}>+</button>
    </div>
    {#if scheduleState.marks.length > 0}
        <div class="row small">
            <span class="hint">mark time:</span>
            <select bind:value={markHour}>
                <option value="">none</option>
                {#each [...MORNING_HOURS, ...EVENING_HOURS] as hour}
                    <option value={String(hour)}>{toShort(hour, section.is24h)}</option>
                {/each}
            </select>
        </div>
    {/if}

    {#if creatingMark}
        <div class="new-mark">
            <div class="row">
                <input placeholder="code, e.g. C" maxlength="8" bind:value={newMark.code} oninput={() => markError = ""} />
                <input type="color" bind:value={newMark.color} aria-label="Mark color" />
            </div>
            <input class="wide" placeholder="meaning, e.g. Catering" bind:value={newMark.title} />
            <button class="chip" onclick={saveNewMark}>Create and set</button>
            {#if markError}<div class="error">{markError}</div>{/if}
        </div>
    {/if}

    <div class="footer">
        <button class="chip" disabled={!entry} onclick={clear}>clear</button>
        <button class="chip" onclick={() => rangeOpen = !rangeOpen}>days off from… to…</button>
    </div>

    {#if rangeOpen}
        <div class="range">
            <div class="row">
                <input type="date" bind:value={rangeFrom} aria-label="From" />
                <span>–</span>
                <input type="date" bind:value={rangeTo} aria-label="To" />
            </div>
            {#if rangeFrom > rangeTo}
                <div class="error">"From" must be before "to"</div>
            {:else if replacedCount > 0}
                <div class="hint warn">{replacedCount} shift(s) in this period will be replaced</div>
            {/if}
            <button class="chip off" onclick={saveRange} disabled={rangeFrom > rangeTo}>Set days off</button>
        </div>
    {/if}
</Sheet>

<style>
    .label {
        font-size: 12px;
        color: #6b7280;
        margin: 12px 0 6px;
    }

    .chips {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
    }

    .chip {
        min-width: 36px;
        height: 32px;
        padding: 0 10px;
        border-radius: 8px;
        border: 1px solid #d1d5db;
        background: white;
        font-size: 14px;
        cursor: pointer;
        color: #111;
    }

    .chip:hover:not(:disabled) {
        border-color: #93c5fd;
    }

    .chip.active {
        outline: 2px solid #2563eb;
        outline-offset: 1px;
    }

    .chip:disabled {
        opacity: 0.45;
        cursor: default;
    }

    .chip.off {
        background: #000;
        color: white;
        border-color: #000;
    }

    .flag-opens {
        background: #00ffff;
    }

    .flag-senior {
        background: #ffff00;
    }

    .row {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-top: 6px;
    }

    .row.small {
        font-size: 13px;
    }

    .row input[type="number"] {
        width: 64px;
        height: 32px;
        border: 1px solid #d1d5db;
        border-radius: 8px;
        padding: 0 8px;
    }

    .row input[type="date"],
    .new-mark input,
    select {
        height: 32px;
        border: 1px solid #d1d5db;
        border-radius: 8px;
        padding: 0 8px;
        font-size: 14px;
    }

    .new-mark,
    .range {
        margin-top: 10px;
        padding: 10px;
        background: #f8fafc;
        border-radius: 10px;
        display: flex;
        flex-direction: column;
        gap: 8px;
    }

    .new-mark .row {
        margin-top: 0;
    }

    .new-mark input[type="color"] {
        width: 44px;
        padding: 2px;
    }

    .wide {
        width: 100%;
    }

    .custom {
        margin-top: 10px;
        font-size: 13px;
        color: #374151;
    }

    .custom summary {
        cursor: pointer;
    }

    .hint {
        font-size: 12px;
        color: #9ca3af;
        margin-top: 4px;
    }

    .warn {
        color: #b45309;
    }

    .error {
        font-size: 12px;
        color: #b91c1c;
        margin-top: 4px;
    }

    .footer {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        margin-top: 16px;
        padding-top: 12px;
        border-top: 1px solid #f0f0f0;
    }
</style>
