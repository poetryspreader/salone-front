<script lang="ts">
    import { token } from "$lib/stores/auth";
    import { settingsState, saveRules } from "$lib/stores/scheduleSettings.svelte";
    import type { ScheduleRules } from "$lib/stores/scheduleSettings.svelte";
    import { workersState } from "$lib/stores/workers.svelte";
    import { formatHour } from "$lib/schedule/time";
    import { hasRole } from "$lib/schedule/sections";

    let draft = $state<ScheduleRules | null>(null);
    let status = $state("");
    let busy = $state(false);

    $effect(() => {
        if (settingsState.rules && !draft) draft = structuredClone($state.snapshot(settingsState.rules));
    });

    const dirty = $derived(!!draft && JSON.stringify(draft) !== JSON.stringify(settingsState.rules));

    // кандидаты в закрывающие Пт/Сб: менеджеры по роли или по галочке
    const managers = $derived(
        workersState.workers.filter(
            (w) => !w.scheduling?.manualOnly && (w.scheduling?.isManager ?? hasRole(w, ["manager"]))
        )
    );

    function toggleCloser(id: string) {
        if (!draft) return;
        draft.fridaySaturdayClosers = draft.fridaySaturdayClosers.includes(id)
            ? draft.fridaySaturdayClosers.filter((x) => x !== id)
            : [...draft.fridaySaturdayClosers, id];
    }

    async function save() {
        if (!draft || !$token) return;
        busy = true;
        status = "";

        try {
            const saved = await saveRules(draft, $token);
            draft = structuredClone($state.snapshot(saved));
            status = "Saved";
        } catch (error) {
            console.error(error);
            status = "Couldn't save. Check the values and try again.";
        } finally {
            busy = false;
        }
    }
</script>

{#if draft}
    <div class="rules">
        <div class="group-title">Days in a row</div>
        <label class="row">
            <span>Max working days in a row</span>
            <input type="number" min="1" max="7" bind:value={draft.maxInRow} />
        </label>
        <label class="row">
            <span>Days off after a series</span>
            <input type="number" min="0" max="7" bind:value={draft.daysOffAfterSeries} />
        </label>

        <div class="group-title">Rest</div>
        <label class="row check">
            <input type="checkbox" bind:checked={draft.noMorningAfterClosing} />
            <span>Closed the day before → no morning shift</span>
        </label>
        <label class="row check">
            <input type="checkbox" bind:checked={draft.openerRestPrevDay} />
            <span>Opener doesn't work from 13:00 or 18:00 the day before</span>
        </label>

        <div class="group-title">Admin</div>
        <p class="note">
            An admin is a manager or a senior waiter (yellow) instead of a manager.
            The admin must arrive any time from opening till the hour below.
            If the admin works a morning shift (leaves at 18:00), a second admin takes over in the evening.
            The generator itself tries to put one admin as late as possible (12, 11, 10) so they stay till closing.
        </p>
        <label class="row">
            <span>Admin arrives no later than</span>
            <input type="number" min="0" max="23" bind:value={draft.adminTo} />
            <span class="muted">{formatHour(draft.adminTo)}</span>
        </label>

        <div class="group-title">Friday and Saturday — admin</div>
        <p class="note">
            Ideally a manager. The ticked managers go first; then any manager; a senior only if no manager can work.
        </p>
        <label class="row">
            <span>Starts at</span>
            <input type="number" min="0" max="23" bind:value={draft.fridaySaturdayCloserStart} />
            <span class="muted">{formatHour(draft.fridaySaturdayCloserStart)}</span>
        </label>
        <div class="closers">
            {#each managers as worker (worker._id)}
                <label class="closer">
                    <input
                        type="checkbox"
                        checked={draft.fridaySaturdayClosers.includes(worker._id)}
                        onchange={() => toggleCloser(worker._id)}
                    />
                    {worker.name} {worker.surname}
                </label>
            {:else}
                <span class="muted">No managers yet. Set a role "manager" or tick "manager" in the Staff tab.</span>
            {/each}
        </div>

        <div class="actions">
            <button class="primary" disabled={busy || !dirty} onclick={save}>Save</button>
            {#if status}<span class="status">{status}</span>{/if}
        </div>
    </div>
{/if}

<style>
    .rules {
        font-size: 14px;
        max-width: 520px;
    }

    .group-title {
        font-size: 12px;
        color: #6b7280;
        margin: 16px 0 6px;
        text-transform: uppercase;
        letter-spacing: 0.04em;
    }

    .row {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 4px 0;
    }

    .row > span:first-child {
        flex: 1;
    }

    .row.check > span {
        flex: 1;
    }

    input[type="number"] {
        width: 64px;
        height: 32px;
        border: 1px solid #d1d5db;
        border-radius: 8px;
        padding: 0 8px;
        font-size: 14px;
    }

    .note {
        font-size: 12px;
        color: #6b7280;
        margin: 0 0 6px;
    }

    .muted {
        color: #9ca3af;
        font-size: 13px;
    }

    .closers {
        display: flex;
        flex-direction: column;
        gap: 4px;
        margin-top: 4px;
    }

    .closer {
        display: flex;
        align-items: center;
        gap: 8px;
    }

    .actions {
        display: flex;
        align-items: center;
        gap: 10px;
        margin-top: 20px;
    }

    .primary {
        height: 36px;
        padding: 0 16px;
        border-radius: 8px;
        font-size: 14px;
        cursor: pointer;
        border: 1px solid #2563eb;
        background: #2563eb;
        color: white;
    }

    .primary:disabled {
        opacity: 0.5;
        cursor: default;
    }

    .status {
        font-size: 13px;
        color: #6b7280;
    }
</style>
