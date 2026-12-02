<script lang="ts">
    import { token } from "$lib/stores/auth";
    import { workersState, editWorker } from "$lib/stores/workers.svelte";
    import type { Worker, WorkerScheduling } from "$lib/stores/workers.svelte";
    import { SCHEDULE_SECTIONS, compareInSection, hasRole } from "$lib/schedule/sections";
    import { toShort } from "$lib/schedule/time";

    // v1 генератора — только зал
    const HALL_SECTIONS = SCHEDULE_SECTIONS.filter((s) => ["managers", "waiters", "runners"].includes(s.id));
    const MANAGER_ROLES = ["manager"]; // менеджер зала

    const WEEKDAYS = [
        ["mon", "Mon"], ["tue", "Tue"], ["wed", "Wed"], ["thu", "Thu"],
        ["fri", "Fri"], ["sat", "Sat"], ["sun", "Sun"]
    ] as const;
    type Weekday = (typeof WEEKDAYS)[number][0];

    const HOURS = [8, 9, 10, 11, 12, 13, 16, 17, 18];

    const sections = $derived(
        HALL_SECTIONS.map((section) => ({
            ...section,
            workers: workersState.workers
                .filter((w) => hasRole(w, section.roles))
                .sort(compareInSection)
        })).filter((s) => s.workers.length > 0)
    );

    type Draft = {
        manualOnly: boolean;
        isManager: boolean;
        canOpen: boolean;
        canBeSenior: boolean;
        maxInRow: number | null;
        rhythm: "3-2" | "4-2" | "5-2";
        prefer: "any" | "morning" | "evening";
        allowed: Record<Weekday, number[]>;
    };

    let openId = $state<string | null>(null);
    let draft = $state<Draft | null>(null);
    let status = $state("");
    let busy = $state(false);

    // незаполненные настройки показываем со значениями по умолчанию
    function toDraft(worker: Worker): Draft {
        const s = worker.scheduling ?? {};
        const allowed = {} as Record<Weekday, number[]>;
        for (const [key] of WEEKDAYS) allowed[key] = [...(s.allowedByWeekday?.[key] ?? [])];

        return {
            manualOnly: s.manualOnly ?? false,
            isManager: s.isManager ?? hasRole(worker, MANAGER_ROLES),
            canOpen: s.canOpen ?? true,
            canBeSenior: s.canBeSenior ?? false,
            maxInRow: s.maxInRow ?? null,
            rhythm: s.rhythm ?? "4-2",
            prefer: s.prefer ?? "any",
            allowed
        };
    }

    function toggleOpen(worker: Worker) {
        status = "";
        if (openId === worker._id) {
            openId = null;
            draft = null;
        } else {
            openId = worker._id;
            draft = toDraft(worker);
        }
    }

    function toggleHour(day: Weekday, hour: number) {
        if (!draft) return;
        const list = draft.allowed[day];
        draft.allowed[day] = list.includes(hour)
            ? list.filter((h) => h !== hour)
            : [...list, hour].sort((a, b) => a - b);
    }

    async function save(worker: Worker) {
        if (!draft || !$token) return;
        busy = true;
        status = "";

        const allowedByWeekday: WorkerScheduling["allowedByWeekday"] = {};
        for (const [key] of WEEKDAYS) {
            if (draft.allowed[key].length) allowedByWeekday[key] = draft.allowed[key];
        }

        const scheduling: WorkerScheduling = {
            manualOnly: draft.manualOnly,
            isManager: draft.isManager,
            canOpen: draft.canOpen,
            canBeSenior: draft.canBeSenior,
            rhythm: draft.rhythm,
            prefer: draft.prefer,
            allowedByWeekday
        };
        if (draft.maxInRow) scheduling.maxInRow = draft.maxInRow;

        try {
            await editWorker(worker._id, { scheduling }, $token);
            status = "Saved";
        } catch (error) {
            console.error(error);
            status = "Couldn't save. Try again.";
        } finally {
            busy = false;
        }
    }

    // короткое описание под именем
    function summary(worker: Worker): string {
        const d = toDraft(worker);
        const parts: string[] = [];
        if (d.manualOnly) return "manual only — generator skips";
        if (d.isManager) parts.push("manager");
        if (d.canBeSenior) parts.push("senior");
        if (!d.canOpen) parts.push("doesn't open");
        if (d.rhythm !== "4-2") parts.push(d.rhythm);
        if (d.prefer !== "any") parts.push(`prefers ${d.prefer}`);
        const limited = WEEKDAYS.filter(([key]) => d.allowed[key].length).map(([, label]) => label);
        if (limited.length) parts.push(`limits: ${limited.join(", ")}`);
        return parts.join(" · ");
    }
</script>

<p class="hint">Hall staff only (managers, waiters, runners) — that's what the generator fills in for now.</p>

{#each sections as section (section.id)}
    <div class="section-title">{section.title ?? "Managers"}</div>
    {#each section.workers as worker (worker._id)}
        <div class="worker" class:open={openId === worker._id}>
            <button class="worker-head" onclick={() => toggleOpen(worker)}>
                <span class="name">{worker.surname} {worker.name}</span>
                <span class="summary">{summary(worker)}</span>
                <span class="chevron">{openId === worker._id ? "▴" : "▾"}</span>
            </button>

            {#if openId === worker._id && draft}
                <div class="form">
                    <label class="manual">
                        <input type="checkbox" bind:checked={draft.manualOnly} />
                        Manual only — the generator never schedules this person
                    </label>

                    <div class="checks" class:dimmed={draft.manualOnly}>
                        <label><input type="checkbox" bind:checked={draft.isManager} /> manager</label>
                        <label><input type="checkbox" bind:checked={draft.canOpen} /> can open alone</label>
                        <label><input type="checkbox" bind:checked={draft.canBeSenior} /> can be senior</label>
                    </div>

                    <div class="fields">
                        <label>
                            rhythm
                            <select bind:value={draft.rhythm}>
                                <option value="3-2">3-2</option>
                                <option value="4-2">4-2</option>
                                <option value="5-2">5-2</option>
                            </select>
                        </label>
                        <label>
                            prefers
                            <select bind:value={draft.prefer}>
                                <option value="any">any</option>
                                <option value="morning">morning</option>
                                <option value="evening">evening</option>
                            </select>
                        </label>
                        <label>
                            max in a row
                            <input type="number" min="1" max="7" placeholder="rule" bind:value={draft.maxInRow} />
                        </label>
                    </div>

                    <div class="limits-title">Allowed start times by weekday <span>(nothing selected = any time)</span></div>
                    <div class="limits">
                        {#each WEEKDAYS as [key, label]}
                            <div class="limit-row">
                                <span class="day">{label}</span>
                                {#each HOURS as hour}
                                    <button
                                        class="hour"
                                        class:on={draft.allowed[key].includes(hour)}
                                        onclick={() => toggleHour(key, hour)}
                                    >{toShort(hour, false)}</button>
                                {/each}
                            </div>
                        {/each}
                    </div>

                    <div class="actions">
                        <button class="primary" disabled={busy} onclick={() => save(worker)}>Save</button>
                        {#if status}<span class="status">{status}</span>{/if}
                    </div>
                </div>
            {/if}
        </div>
    {/each}
{:else}
    <p class="hint">No hall staff yet.</p>
{/each}

<style>
    .hint {
        font-size: 13px;
        color: #6b7280;
        margin: 0 0 10px;
    }

    .section-title {
        font-size: 12px;
        color: #6b7280;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        margin: 16px 0 6px;
    }

    .worker {
        border: 1px solid #ebebeb;
        border-radius: 10px;
        margin-bottom: 6px;
        background: white;
    }

    .worker.open {
        border-color: #93c5fd;
    }

    .worker-head {
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
        border: none;
        background: none;
        padding: 10px 12px;
        text-align: left;
        cursor: pointer;
        font-size: 14px;
    }

    .name {
        font-weight: 500;
        white-space: nowrap;
    }

    .summary {
        flex: 1;
        font-size: 12px;
        color: #6b7280;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .chevron {
        color: #9ca3af;
    }

    .form {
        padding: 0 12px 12px;
        font-size: 14px;
    }

    .manual {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-bottom: 10px;
        padding-bottom: 10px;
        border-bottom: 1px solid #f0f0f0;
    }

    .dimmed {
        opacity: 0.45;
    }

    .checks,
    .fields {
        display: flex;
        flex-wrap: wrap;
        gap: 8px 16px;
        margin-bottom: 10px;
    }

    .checks label,
    .fields label {
        display: flex;
        align-items: center;
        gap: 6px;
    }

    select,
    input[type="number"] {
        height: 32px;
        border: 1px solid #d1d5db;
        border-radius: 8px;
        padding: 0 8px;
        font-size: 14px;
        background: white;
    }

    input[type="number"] {
        width: 70px;
    }

    .limits-title {
        font-size: 12px;
        color: #6b7280;
        margin: 6px 0;
    }

    .limits-title span {
        color: #9ca3af;
    }

    .limit-row {
        display: flex;
        align-items: center;
        gap: 4px;
        margin-bottom: 4px;
        flex-wrap: wrap;
    }

    .day {
        width: 36px;
        font-size: 13px;
        color: #374151;
    }

    .hour {
        min-width: 30px;
        height: 28px;
        border: 1px solid #d1d5db;
        border-radius: 6px;
        background: white;
        font-size: 13px;
        cursor: pointer;
    }

    .hour.on {
        background: #2563eb;
        border-color: #2563eb;
        color: white;
    }

    .actions {
        display: flex;
        align-items: center;
        gap: 10px;
        margin-top: 12px;
    }

    .primary {
        height: 34px;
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
    }

    .status {
        font-size: 13px;
        color: #6b7280;
    }
</style>
