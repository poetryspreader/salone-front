<script lang="ts">
    import Sheet from "./sheet.svelte";
    import { untrack } from "svelte";
    import { token } from "$lib/stores/auth";
    import { scheduleState, saveDay } from "$lib/stores/schedule.svelte";
    import type { ScheduleDay } from "$lib/stores/schedule.svelte";
    import { weekday } from "$lib/schedule/period";

    let { date, day, onClose }: { date: string; day: ScheduleDay | undefined; onClose: () => void } = $props();

    // начальные значения берём один раз при открытии окна
    let gmAdmin = $state(untrack(() => day?.gmAdmin ?? false));
    let closed = $state(untrack(() => day?.closed ?? false));
    let label = $state(untrack(() => day?.label ?? ""));
    let holiday = $state(untrack(() => day?.holiday ?? false));
    let businessBreakfast = $state(untrack(() => day?.businessBreakfast ?? false));

    const shiftsThatDay = $derived(
        scheduleState.entries.filter((e) => e.date === date && e.kind !== "off").length
    );

    async function save() {
        if (!$token) return;
        const done = await saveDay({ date, gmAdmin, closed, label, holiday, businessBreakfast }, $token);
        if (done) onClose();
    }
</script>

<Sheet title={`${weekday(date)} ${Number(date.slice(8))} — day`} {onClose}>
    <label class="option">
        <input type="checkbox" bind:checked={gmAdmin} />
        <span class="swatch gm"></span>
        General manager is the admin
    </label>

    <label class="option">
        <input type="checkbox" bind:checked={closed} />
        <span class="swatch closed"></span>
        Restaurant closed
    </label>

    <label class="option">
        <input type="checkbox" bind:checked={holiday} />
        <span class="swatch holiday"></span>
        Public holiday
    </label>

    <label class="option">
        <input type="checkbox" bind:checked={businessBreakfast} />
        <span class="swatch breakfast"></span>
        Business breakfast
    </label>

    <input class="label-input" placeholder="label, e.g. STAFF PARTY" maxlength="40" bind:value={label} />

    {#if closed && shiftsThatDay > 0}
        <div class="hint">{shiftsThatDay} person(s) have shifts on this day — they stay as they are.</div>
    {/if}

    <button class="save" onclick={save}>Save</button>
</Sheet>

<style>
    .option {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 10px 0;
        font-size: 14px;
        cursor: pointer;
    }

    .swatch {
        width: 14px;
        height: 14px;
        border: 1px solid #9ca3af;
    }

    .swatch.gm {
        background: #00e000;
    }

    .swatch.closed {
        background: #ff3fd5;
    }

    .swatch.holiday {
        background: white;
        border-color: #dc2626;
        box-shadow: inset 0 0 0 3px #dc2626;
    }

    .swatch.breakfast {
        background: #fde68a;
    }

    .label-input {
        width: 100%;
        height: 34px;
        border: 1px solid #d1d5db;
        border-radius: 8px;
        padding: 0 10px;
        font-size: 14px;
    }

    .hint {
        font-size: 12px;
        color: #b45309;
        margin-top: 8px;
    }

    .save {
        margin-top: 14px;
        width: 100%;
        height: 36px;
        border-radius: 8px;
        border: 1px solid #2563eb;
        background: #2563eb;
        color: white;
        font-size: 14px;
        cursor: pointer;
    }
</style>
