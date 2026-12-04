<script lang="ts">
    import { token } from "$lib/stores/auth";
    import { settingsState, saveNorm, resetNorm, DAY_TYPE_LABELS, GROUP_LABELS } from "$lib/stores/scheduleSettings.svelte";
    import type { DayType, SlotGroup, StaffingNorm } from "$lib/stores/scheduleSettings.svelte";
    import { formatHour } from "$lib/schedule/time";

    const DAY_TYPES = Object.keys(DAY_TYPE_LABELS) as DayType[];
    const GROUPS = Object.keys(GROUP_LABELS) as SlotGroup[];
    const HOURS = Array.from({ length: 13 }, (_, i) => 8 + i); // 8:00 … 20:00

    let selected = $state<DayType>("weekday");
    let draft = $state<StaffingNorm | null>(null);
    let status = $state("");
    let busy = $state(false);

    const current = $derived(settingsState.norms.find((n) => n.dayType === selected));
    const dirty = $derived(!!draft && !!current && JSON.stringify(draft) !== JSON.stringify({ ...current }));

    function open(dayType: DayType) {
        selected = dayType;
        const norm = settingsState.norms.find((n) => n.dayType === dayType);
        draft = norm ? structuredClone($state.snapshot(norm)) : null;
        status = "";
    }

    $effect(() => {
        if (settingsState.loaded && !draft) open(selected);
    });

    function addSlot() {
        draft?.slots.push({ group: "waiter", start: 10, count: 1 });
    }

    function removeSlot(index: number) {
        draft?.slots.splice(index, 1);
    }

    async function save() {
        if (!draft || !$token) return;
        busy = true;
        status = "";

        try {
            draft.slots.sort((a, b) => a.start - b.start);
            const saved = await saveNorm(draft, $token);
            draft = structuredClone($state.snapshot(saved));
            status = "Saved";
        } catch (error) {
            console.error(error);
            status = "Couldn't save. Check the values and try again.";
        } finally {
            busy = false;
        }
    }

    async function reset() {
        if (!$token || !confirm(`Reset ${DAY_TYPE_LABELS[selected]} to the default norm?`)) return;
        busy = true;

        try {
            const norm = await resetNorm(selected, $token);
            draft = structuredClone($state.snapshot(norm));
            status = "Reset to default";
        } catch (error) {
            console.error(error);
            status = "Couldn't reset. Try again.";
        } finally {
            busy = false;
        }
    }
</script>

<div class="day-tabs">
    {#each DAY_TYPES as dayType}
        <button class="tab" class:active={selected === dayType} onclick={() => open(dayType)}>
            {DAY_TYPE_LABELS[dayType]}
        </button>
    {/each}
</div>

{#if draft}
    {#if current?.isDefault}<div class="badge">default</div>{/if}
    <p class="hint">
        Each row: at what time, who, and how many people come.<br />
        <b>opener</b> — the person who opens (a waiter or a manager).<br />
        Waiters for the evening are added at 18:00 until the numbers at the bottom are reached.
    </p>

    <table class="slots">
        <thead>
            <tr><th>arrives</th><th>who</th><th>count</th><th></th></tr>
        </thead>
        <tbody>
            {#each draft.slots as slot, index}
                <tr>
                    <td>
                        <select class="time" bind:value={slot.start}>
                            {#each HOURS as hour}
                                <option value={hour}>{formatHour(hour)}</option>
                            {/each}
                        </select>
                    </td>
                    <td>
                        <select class="group" bind:value={slot.group}>
                            {#each GROUPS as group}
                                <option value={group}>{GROUP_LABELS[group]}</option>
                            {/each}
                        </select>
                    </td>
                    <td>
                        <input type="number" min="1" max="20" bind:value={slot.count} />
                    </td>
                    <td>
                        <button class="remove" aria-label="Remove row" onclick={() => removeSlot(index)}>×</button>
                    </td>
                </tr>
            {/each}
        </tbody>
    </table>
    <button class="link" onclick={addSlot}>+ add row</button>

    <div class="evening">
        <div class="evening-title">Evening — must stay till closing</div>
        <label>managers <input type="number" min="0" max="10" bind:value={draft.evening.manager} /></label>
        <label>waiters <input type="number" min="0" max="30" bind:value={draft.evening.waiter} /></label>
    </div>

    <div class="actions">
        <button class="primary" disabled={busy || !dirty} onclick={save}>Save</button>
        {#if !current?.isDefault}
            <button class="secondary" disabled={busy} onclick={reset}>Reset to default</button>
        {/if}
        {#if status}<span class="status">{status}</span>{/if}
    </div>
{/if}

<style>
    .day-tabs {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-bottom: 12px;
    }

    .tab {
        border: 1px solid #e5e7eb;
        background: #f8fafc;
        border-radius: 999px;
        padding: 6px 12px;
        font-size: 13px;
        cursor: pointer;
    }

    .tab.active {
        background: #111827;
        border-color: #111827;
        color: white;
    }

    .hint {
        font-size: 13px;
        color: #6b7280;
        margin: 0 0 10px;
        padding-left: 15px;
        line-height: 1.5;
    }

    .hint b {
        color: #374151;
        font-weight: 500;
    }

    .badge {
        font-size: 11px;
        background: #eef2ff;
        color: #4338ca;
        border-radius: 6px;
        padding: 1px 6px;
        display: inline-block;
        margin-bottom: 6px;
    }

    .slots {
        border-collapse: collapse;
        font-size: 14px;
        margin: 20px 0;
    }

    .slots th {
        text-align: left;
        font-weight: 500;
        font-size: 12px;
        color: #6b7280;
        padding: 0 6px 4px 0;
        white-space: nowrap;
    }

    .slots td {
        padding: 3px 6px 3px 0;
    }

    select,
    input[type="number"] {
        height: 32px;
        border: 1px solid #d1d5db;
        border-radius: 8px;
        padding: 0 6px;
        font-size: 14px;
        background-color: white;
    }

    /* своя стрелка вплотную к тексту, чтобы поле было узким */
    select {
        appearance: none;
        -webkit-appearance: none;
        padding-right: 20px;
        background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' stroke='%236b7280' stroke-width='1.5' fill='none' stroke-linecap='round'/%3E%3C/svg%3E");
        background-repeat: no-repeat;
        background-position: right 6px center;
    }

    select.time {
        width: 72px;
    }

    select.group {
        width: 92px;
    }

    input[type="number"] {
        width: 48px;
    }

    .remove {
        border: none;
        background: none;
        font-size: 20px;
        color: #9ca3af;
        cursor: pointer;
    }

    .remove:hover {
        color: #b91c1c;
    }

    .link {
        border: none;
        background: none;
        color: #2563eb;
        cursor: pointer;
        padding: 6px 0;
        font-size: 13px;
    }

    .evening {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 12px;
        margin-top: 14px;
        padding: 10px 12px;
        background: #f8fafc;
        border-radius: 10px;
        font-size: 14px;
    }

    .evening-title {
        width: 100%;
        font-size: 12px;
        color: #6b7280;
    }

    .evening label {
        display: flex;
        align-items: center;
        gap: 6px;
    }

    .actions {
        display: flex;
        align-items: center;
        gap: 10px;
        margin-top: 16px;
    }

    .primary,
    .secondary {
        height: 36px;
        padding: 0 16px;
        border-radius: 8px;
        font-size: 14px;
        cursor: pointer;
    }

    .primary {
        border: 1px solid #2563eb;
        background: #2563eb;
        color: white;
    }

    .primary:disabled {
        opacity: 0.5;
        cursor: default;
    }

    .secondary {
        border: 1px solid #d1d5db;
        background: white;
    }

    .status {
        font-size: 13px;
        color: #6b7280;
    }
</style>
