<script lang="ts">
    import WorkerPicker from '$lib/components/tipsWorkerPicker.svelte';
    import TipsPeriodCard from '$lib/components/tipsPeriodCard.svelte';
    import TimeSlotAssigner from '$lib/components/timeSlotAssigner.svelte';
    import { dev } from '$app/environment';
    import { injectAnalytics } from '@vercel/analytics/sveltekit';

    import { PUBLIC_API_URL } from '$env/static/public';
    import { token } from "$lib/stores/auth";

    injectAnalytics({ mode: dev ? 'development' : 'production' });

    import { workersState, getWorkers, isTipsWorker } from "$lib/stores/workers.svelte";
    import { page } from "$app/state";
    import { apiRequest } from "$lib/utils/api";
    import { SCHEDULE_SECTIONS, hasRole } from "$lib/schedule/sections";
    import type { ScheduleEntry } from "$lib/stores/schedule.svelte";

    type Slot = {
        key: string;
        label: string;
        start: number | null;
        end: number | null;
        cleanTipsPerPeriod: number;
        kitchenPerPeriod: number;
        transportPerPeriod: number;
        cleanAmountPerPeriod: number;
        workersWithPay: any[];
    };

    type Meta = {
        totalKitchenTips: number;
        transportFund: number;
        totalFreeBalance: number;
    };

    type TotalPerWorker = {
        worker: string;
        totalPayout: number;
        freeBalance: number
    };

    // let workers = $state<Worker[]>([]);
    let selectedWorkers = $state<{ worker: string; baseCoefficient: number; shiftStart: number }[]>([]);
    let periods = $state([]);
    let totalTips = $state();
    let transportFund = $state();
    let slots = $state([]);
    let data = $state<Slot[]>([]);
    let meta = $state<Meta | null>(null);
    let totalPerWorker = $state<TotalPerWorker[]>([]);
    let isLoading = $state(false);

    $effect(() => {
        if ($token) {
            getWorkers($token);
        }
    });

    async function sendTips() {
        if (isLoading) return;

        await Promise.resolve();

        isLoading = true;
        try {
            if (!$token) {
                return;
            }
            const res = await fetch(`${PUBLIC_API_URL}/api/tips`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${$token}`
                },
                body: JSON.stringify({
                    periods,
                    totalTips,
                    transportFund,
                    selectedWorkers,
                    slots
                })
            });

            if (!res.ok) {
                throw new Error(`HTTP error: ${res.status}`);
            }

            const result = await res.json();
            data = result.data;
            totalPerWorker = result.totalPerWorker;
            meta = result.meta;

        } catch (error) {
            console.error("Failed to send tips:", error);
        } finally {
            isLoading = false;
        }
    }

    function getWorkerById(workerId: string) {
        return workersState.workers.find((w) => w._id === workerId);
    }

    // --- переход из графика: /admin/tips?date=2026-12-16 ---
    // подставляем всех, у кого в этот день смена в зале, со временем прихода
    // кто из графика переносится в калькулятор чаевых: все блоки, кроме Shibui (у них свои чаевые)
    const TIPS_SECTIONS = ["managers", "sommelier", "waiters", "runners", "hostess", "bartenders"];
    const tipsRoles = SCHEDULE_SECTIONS.filter((s) => TIPS_SECTIONS.includes(s.id)).flatMap((s) => s.roles);
    const scheduleDate = $derived(page.url.searchParams.get("date"));
    // "9.12"
    const scheduleDateLabel = $derived(
        scheduleDate && /^\d{4}-\d{2}-\d{2}$/.test(scheduleDate)
            ? `${Number(scheduleDate.slice(8))}.${Number(scheduleDate.slice(5, 7))}`
            : scheduleDate ?? ""
    );

    let prefillStatus = $state("");
    let prefillOk = $state(false);
    let prefilledFor = "";

    $effect(() => {
        const date = scheduleDate;
        if (!date || !$token || !workersState.loaded || prefilledFor === date) return;
        prefilledFor = date;
        prefillFromSchedule(date, $token);
    });

    async function prefillFromSchedule(date: string, authToken: string) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
            prefillStatus = "wrong date in the link";
            return;
        }

        prefillStatus = "loading…";
        prefillOk = false;
        try {
            const data = await apiRequest<{ entries: ScheduleEntry[] }>(
                `/api/schedule?from=${date}&to=${date}`,
                authToken
            );
            const byId = new Map(workersState.workers.map((w) => [w._id, w]));

            // только смены (без выходных и отметок вроде C, SH), только зал
            selectedWorkers = data.entries
                .filter((e) => e.kind === "shift" && e.start !== undefined)
                .map((e) => ({ e, w: byId.get(e.worker) }))
                .filter(({ w }) => w && isTipsWorker(w) && hasRole(w, tipsRoles))
                .sort((a, b) => (a.e.start ?? 0) - (b.e.start ?? 0))
                .map(({ e, w }) => ({
                    worker: w!._id,
                    baseCoefficient: w!.baseCoefficient,
                    shiftStart: e.start!
                }));

            prefillOk = selectedWorkers.length > 0;

            // разбивка по блокам графика: "4 waiters, 2 runners, 1 hostess, 1 managers"
            const counts = SCHEDULE_SECTIONS
                .filter((section) => TIPS_SECTIONS.includes(section.id))
                .map((section) => ({
                    title: (section.title ?? "managers").toLowerCase(),
                    n: selectedWorkers.filter((sw) => {
                        const w = byId.get(sw.worker);
                        return w && hasRole(w, section.roles);
                    }).length
                }))
                .filter((c) => c.n > 0)
                .map((c) => `${c.n} ${c.title}`)
                .join(", ");

            prefillStatus = prefillOk
                ? `${selectedWorkers.length} people added from the schedule (${counts})`
                : "no shifts in the schedule for this day";
        } catch (error) {
            console.error(error);
            prefillStatus = "couldn't load the schedule";
        }
    }

</script>
<div class="tips">
    <div class="updates-card">
        <div class="updates-header">
            <span class="updates-badge">Updates:</span>
        </div>

        <ul class="updates-list">
            <li>Добавлен нейрографик: его можно сгенерировать автоматически, а также создавать и редактировать вручную.</li>
            <li>Если в графике нажать на дату, все, кто работал в этот день, сразу переносятся в калькулятор чаевых.</li>
        </ul>
    </div>

    {#if scheduleDate}
        <div class="from-schedule">
            <a class="from-schedule__back" href="/admin/schedule">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
                back to the schedule
            </a>
            {#if prefillStatus}
                <span class="from-schedule__status" class:ok={prefillOk}>
                    {#if prefillOk}
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>
                    {/if}
                    {prefillStatus}
                </span>
            {/if}
        </div>
    {/if}

    <TipsPeriodCard bind:periods bind:totalTips bind:transportFund title={scheduleDate ? `Tips for ${scheduleDateLabel}` : ""} />
    <WorkerPicker workers={workersState.workers.filter(isTipsWorker)} bind:selectedWorkers />
    <TimeSlotAssigner workers={workersState.workers.filter(isTipsWorker)} {periods} {selectedWorkers} bind:slots />

    {#if slots.length !== 0}
        <button
            type="button"
            class="submit-btn"
            on:click={sendTips}
            disabled={isLoading}
            class:loading={isLoading}
        >
            {#if isLoading}
                CALCULATING...
            {:else}
                CALCULATE TIPS
            {/if}
        </button>
    {/if}

    {#if data.length > 0}
        <div class="summary">
            <div class="summary-card">
                <div class="summary-title">Kitchen tips</div>
                <div class="summary-value">{meta?.totalKitchenTips?.toFixed(2)}</div>
            </div>

            <div class="summary-card">
                <div class="summary-title">Transport fund</div>
                <div class="summary-value">{meta?.transportFund?.toFixed(2)}</div>
            </div>
        </div>
        {#each data as dataItem}
            <div class="slot-card">

                <!-- 1. LABEL -->
                <div class="slot-header">
                    <div class="title">{dataItem.label ?? ''}</div>
                </div>

                <!-- 2. CLEAN TIPS -->
                <div class="row">
                    Clean tips: <b>{dataItem.cleanTipsPerPeriod.toFixed(2) ?? 0}</b>
                </div>

                <!-- 3. KITCHEN -->
                <div class="row">
                    Kitchen: <b>{dataItem.kitchenPerPeriod.toFixed(2) ?? 0}</b>
                </div>

                <!-- 4. TRANSPORT -->
                <div class="row">
                    Transport: <b>{dataItem.transportPerPeriod.toFixed(2) ?? 0}</b>
                </div>

                <!-- 5. CLEAN AMOUNT -->
                <div class="row total">
                    Clean amount: <b>{dataItem.cleanAmountPerPeriod.toFixed(2) ?? 0}</b>
                </div>

                <!-- 6. WORKERS -->
                <div class="workers">
                    {#each dataItem.workersWithPay ?? [] as w}
                        <div class="worker">
                            <div class="name">
                                {getWorkerById(w.worker)?.name}
                                {getWorkerById(w.worker)?.surname}
                            </div>

                            <div class="info">
                                start: <b>{w.shiftStart}</b>
                            </div>

                            <div class="coef">
                                coef: <b>{w.baseCoefficient}</b>
                            </div>

                            <div class="payout">
                                <b>{w.payout.toFixed(2)}€</b>
                            </div>
                        </div>
                    {/each}
                </div>
            </div>
        {/each}

        {#if totalPerWorker.length > 0}
            <div class="workers-total">
                <h3>Workers total payout:</h3>

                {#each totalPerWorker as w}
                    <div class="worker-row">
                        <div class="name">
                            {getWorkerById(w.worker)?.name}
                            {getWorkerById(w.worker)?.surname}
                        </div>

                        <div class="payout">
                            {w.totalPayout}€
                        </div>
                    </div>
                {/each}
            </div>
        {/if}
        {#if data.length > 0}
            <div class="free-balance-card">
                <div class="title">💰 Free balance</div>
                <div class="value">{meta?.totalFreeBalance.toFixed(2)}</div>
            </div>
        {/if}
    {/if}
</div>

<style>
    .from-schedule {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px 10px;
        /* блок с обновлениями сверху даёт 40px — подтягиваем кнопку ближе к нему */
        margin-top: -16px;
        margin-bottom: 32px;
        font-size: 14px;
    }

    .from-schedule__back {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 30px;
        padding: 0 12px 0 8px;
        border-radius: 999px;
        border: 1px solid #e5e7eb;
        background: #f8fafc;
        color: #374151;
        font-size: 13px;
        text-decoration: none;
    }

    .from-schedule__back:hover {
        border-color: #93c5fd;
        color: #1d4ed8;
    }

    .from-schedule__back svg {
        width: 16px;
        height: 16px;
    }

    .from-schedule__status {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-size: 13px;
        color: #9ca3af;
    }

    .from-schedule__status.ok {
        color: #047857;
    }

    .from-schedule__status svg {
        width: 14px;
        height: 14px;
    }

    .tips {
        max-width: 550px;
        margin: 0 auto;
    }
    .updates-card {
        background: #eff6ff; /* светло-синий фон */
        border: 1px solid #bfdbfe;
        border-radius: 12px;
        padding: 16px;
        margin-bottom: 40px;
    }

    .updates-header {
        font-family: "Roboto", sans-serif;
        margin-bottom: 20px;
    }

    .updates-badge {
        background: #2563eb;
        color: white;
        padding: 4px 10px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 600;
    }

    .updates-list {
        margin: 8px 0 12px 0;
        padding-left: 18px;
        color: #1e3a8a;
    }

    .updates-list li {
        margin-bottom: 4px;
    }

    .submit-btn {
        display: block;
        margin: 50px auto;
        padding: 0 50px;
        height: 48px;
        border: none;
        border-radius: 12px;
        background: #1e40af;
        color: #fff;
        font-size: 16px;
        font-weight: 600;
        cursor: pointer;
    }

    .submit-btn:hover {
        background: #1d4ed8;
    }

    .submit-btn:disabled {
        opacity: 0.6;
        cursor: not-allowed;
    }

    .slot-card {
        font-family: "Roboto", sans-serif;
        border: 1px solid #e5e5e5;
        border-radius: 14px;
        padding: 14px;
        margin-bottom: 12px;
        background: #fff;
    }

    .slot-header .title {
        font-size: 16px;
        font-weight: 700;
        margin-bottom: 10px;
    }

    .row {
        font-size: 14px;
        margin-bottom: 4px;
        color: #444;
    }

    .row.total {
        font-weight: 700;
        color: #16a34a;
        margin-top: 6px;
    }

    .workers {
        margin-top: 10px;
        display: flex;
        flex-direction: column;
    }

    .worker {
        display: grid;
        grid-template-columns: 1fr auto auto auto;
        align-items: center;
        gap: 10px;
        padding: 6px 0;
        border-top: 1px solid #f2f2f2;
    }

    .worker:first-child {
        border-top: none;
    }

    .name {
        font-weight: 600;
    }

    .summary {
        font-family: "Roboto", sans-serif;
        display: grid;
        align-items: center;
        grid-template-columns: repeat(2, 1fr);
        gap: 12px;
        margin: 20px 0;
    }

    .summary-card {
        padding: 16px;
        border-radius: 14px;
        background: #f8fafc;
        border: 1px solid #e5e7eb;
        display: flex;
        flex-direction: column;
        gap: 6px;
    }

    .summary-title {
        font-size: 13px;
        color: #6b7280;
        font-weight: 500;
    }

    .summary-value {
        font-size: 20px;
        font-weight: 700;
        color: #111827;
    }

    .workers-total {
        font-family: "Roboto", sans-serif;
        margin-top: 30px;
        padding: 16px;
        border-radius: 16px;
        background: #f9fafb;
        border: 1px solid #e5e7eb;
    }

    .workers-total h3 {
        margin: 0 0 12px 0;
        font-size: 18px;
        font-weight: 700;
    }

    .worker-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 10px;
        border-radius: 10px;
        background: #fff;
        margin-bottom: 8px;
    }

    .worker-row .name {
        font-weight: 500;
    }

    .worker-row .payout {
        color: #0d7a35;
        font-weight: 700;
    }

    .free-balance-card {
        font-family: "Roboto", sans-serif;
        width: 100%;
        background: #e0f2fe;
        border: 1px solid #bae6fd;
        border-radius: 12px;
        padding: 16px;
        margin-top: 16px;

        display: flex;
        justify-content: space-between;
        align-items: center;
    }

    .free-balance-card .title {
        color: #0369a1;
        font-weight: 600;
    }

    .free-balance-card .value {
        color: #075985;
        font-size: 18px;
        font-weight: bold;
    }

    @media (max-width: 580px) {
        .tips {
            padding: 0 20px;
        }
    }
</style>