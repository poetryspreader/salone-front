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
        earned?: number;
        totalPayout: number;
    };

    // let workers = $state<Worker[]>([]);
    let selectedWorkers = $state<{ worker: string; baseCoefficient: number; shiftStart: number }[]>([]);
    let periods = $state([]);
    let totalTips = $state();
    let transportFund = $state(); // пустой — сервер попросит ввести (0, если развоза нет)
    let slots = $state([]);
    let data = $state<Slot[]>([]);
    let meta = $state<Meta | null>(null);
    let totalPerWorker = $state<TotalPerWorker[]>([]);
    let isLoading = $state(false);
    let tipsError = $state("");

    $effect(() => {
        if ($token) {
            getWorkers($token);
        }
    });

    async function sendTips() {
        if (isLoading) return;

        await Promise.resolve();

        isLoading = true;
        tipsError = "";
        try {
            if (!$token) {
                tipsError = "Log in to calculate tips.";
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
                // сервер объясняет, что не так с вводом (суммы, периоды, развоз)
                const body = await res.json().catch(() => null);
                tipsError = body?.message ?? `Couldn't calculate (error ${res.status}). Try again.`;
                data = [];
                totalPerWorker = [];
                meta = null;
                return;
            }

            const result = await res.json();
            data = result.data;
            totalPerWorker = result.totalPerWorker;
            meta = result.meta;

            // сохраняться будет ровно этот расчёт; распределение остатка начинаем заново
            calculatedInput = currentInput();
            resetDistribution();
            saveMessage = "";

        } catch (error) {
            console.error("Failed to send tips:", error);
            tipsError = "Couldn't reach the server. Check the connection and try again — after a long pause the first try can be slow.";
        } finally {
            isLoading = false;
        }
    }

    function getWorkerById(workerId: string) {
        return workersState.workers.find((w) => w._id === workerId);
    }

    // дата из ссылки графика: /admin/tips?date=2026-12-16
    const scheduleDate = $derived(page.url.searchParams.get("date"));

    // ================= сохранение дня =================
    const round2 = (n: number) => Math.round(n * 100) / 100;
    const isDateKey = (v: string | null | undefined) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

    // дата: из графика — известна; из меню — выбирается вручную, без значения по умолчанию
    let pickedDate = $state("");
    const tipsDate = $derived(scheduleDate && isDateKey(scheduleDate) ? scheduleDate : pickedDate);
    const tipsDateLabel = $derived(isDateKey(tipsDate) ? `${Number(tipsDate.slice(8))}.${Number(tipsDate.slice(5, 7))}` : "");

    // сохранён ли уже этот день
    let savedState = $state<"unknown" | "checking" | "free" | "saved">("unknown");
    $effect(() => {
        const date = tipsDate;
        if (!$token || !isDateKey(date)) {
            savedState = "unknown";
            return;
        }
        checkSaved(date, $token);
    });

    let lastChecked = "";
    async function checkSaved(date: string, authToken: string) {
        lastChecked = date;
        savedState = "checking";
        try {
            await apiRequest(`/api/tips/days/${date}`, authToken);
            if (lastChecked === date) savedState = "saved";
        } catch (error) {
            if (lastChecked !== date) return;
            savedState = String(error).includes("404") ? "free" : "unknown";
        }
    }

    // распределение остатка: +5 даёт из остатка, −5 забирает в остаток (у любого, но не ниже нуля)
    let extraWorkers = $state<Record<string, number>>({});
    let extraKitchen = $state(0);
    let extraTransport = $state(0);

    function resetDistribution() {
        extraWorkers = {};
        extraKitchen = 0;
        extraTransport = 0;
    }

    const leftover = $derived(meta ? round2(meta.totalFreeBalance) : 0);
    const given = $derived(
        Object.values(extraWorkers).reduce((s, v) => s + v, 0) + extraKitchen + extraTransport
    );
    const remaining = $derived(round2(leftover - given));

    // забрать 5 можно, пока итог не уйдёт ниже нуля
    const canTake = (base: number, extra: number) => round2(base + extra - 5) >= 0;
    const workerBase = (id: string) => totalPerWorker.find((w) => w.worker === id)?.totalPayout ?? 0;

    function addToWorker(id: string, step: 5 | -5) {
        const current = extraWorkers[id] ?? 0;
        if (step > 0 && remaining < 5) return;
        if (step < 0 && !canTake(workerBase(id), current)) return;
        extraWorkers = { ...extraWorkers, [id]: current + step };
    }
    function addToKitchen(step: 5 | -5) {
        if (step > 0 && remaining < 5) return;
        if (step < 0 && !canTake(meta?.totalKitchenTips ?? 0, extraKitchen)) return;
        extraKitchen += step;
    }
    function addToTransport(step: 5 | -5) {
        if (step > 0 && remaining < 5) return;
        if (step < 0 && !canTake(meta?.transportFund ?? 0, extraTransport)) return;
        extraTransport += step;
    }

    // что посчитали; если после расчёта что-то поменяли — сохранять нельзя, пока не посчитаешь заново
    let calculatedInput = $state("");
    function currentInput() {
        return JSON.stringify({ periods, totalTips, transportFund, slots });
    }
    const inputChanged = $derived(!!calculatedInput && calculatedInput !== currentInput());

    let isSaving = $state(false);
    let saveMessage = $state("");
    let saveOk = $state(false);

    // почему нельзя сохранить (первая причина) — показывается под кнопкой
    const saveBlocker = $derived.by(() => {
        if (!data.length || !meta) return "Calculate the tips first.";
        if (inputChanged) return "Something changed after the calculation — calculate again.";
        if (!isDateKey(tipsDate)) return "Choose the date first.";
        if (savedState === "saved") return `Tips for ${tipsDateLabel} are already saved.`;
        if (savedState === "checking") return "Checking the date…";
        if (remaining >= 5) return `Distribute the remaining ${remaining.toFixed(2)} € first.`;
        return "";
    });

    async function saveDay() {
        if (saveBlocker || isSaving || !$token) return;
        isSaving = true;
        saveMessage = "";
        try {
            const body = {
                ...JSON.parse(calculatedInput),
                date: tipsDate,
                distribution: { workers: extraWorkers, kitchen: extraKitchen, transport: extraTransport }
            };
            const res = await fetch(`${PUBLIC_API_URL}/api/tips/days`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${$token}` },
                body: JSON.stringify(body)
            });
            const result = await res.json().catch(() => null);

            if (!res.ok) {
                saveOk = false;
                saveMessage = result?.message ?? `Couldn't save (error ${res.status}).`;
                if (res.status === 409) savedState = "saved";
                return;
            }

            saveOk = true;
            savedState = "saved";
            saveMessage = `Tips for ${tipsDateLabel} are saved.`;
        } catch (error) {
            console.error(error);
            saveOk = false;
            saveMessage = "Couldn't reach the server. Try again.";
        } finally {
            isSaving = false;
        }
    }

    // --- переход из графика: /admin/tips?date=2026-12-16 ---
    // подставляем всех, у кого в этот день смена в зале, со временем прихода
    // кто из графика переносится в калькулятор чаевых: все блоки, кроме Shibui (у них свои чаевые)
    const TIPS_SECTIONS = ["managers", "sommelier", "waiters", "runners", "hostess", "bartenders"];
    const tipsRoles = SCHEDULE_SECTIONS.filter((s) => TIPS_SECTIONS.includes(s.id)).flatMap((s) => s.roles);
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

    {#if !scheduleDate}
        <div class="tips-date">
            <label>
                <span>Date</span>
                <input type="date" bind:value={pickedDate} />
            </label>
            {#if !pickedDate}
                <span class="tips-date__hint">choose the day you are counting</span>
            {/if}
        </div>
    {/if}

    {#if savedState === "saved" && !saveOk}
        <div class="already-saved">
            Tips for {tipsDateLabel} are already saved —
            <a href={`/admin/tips/history?date=${tipsDate}`}>view</a>
        </div>
    {/if}

    <TipsPeriodCard bind:periods bind:totalTips bind:transportFund title={scheduleDate ? `Tips for ${scheduleDateLabel}` : ""} />
    <WorkerPicker workers={workersState.workers.filter(isTipsWorker)} bind:selectedWorkers />
    <TimeSlotAssigner workers={workersState.workers.filter(isTipsWorker)} {periods} {selectedWorkers} bind:slots />

    {#if slots.length !== 0}
        <button
            type="button"
            class="submit-btn"
            onclick={sendTips}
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

    {#if tipsError}
        <div class="tips-error" role="alert">{tipsError}</div>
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

                <div class="leftover-bar" class:done={remaining < 5}>
                    Leftover to distribute: <b>{remaining.toFixed(2)} €</b>
                    <span class="leftover-bar__of">of {leftover.toFixed(2)} €</span>
                    {#if remaining < 5 && remaining > 0}
                        <span class="leftover-bar__note">— {remaining.toFixed(2)} € goes to transport</span>
                    {/if}
                </div>

                {#each totalPerWorker as w}
                    {@const extra = extraWorkers[w.worker] ?? 0}
                    <div class="worker-row">
                        <div class="name">
                            {getWorkerById(w.worker)?.name}
                            {getWorkerById(w.worker)?.surname}
                        </div>
                        <div class="extra">
                            <button aria-label="Minus 5" disabled={!canTake(w.totalPayout, extra)} onclick={() => addToWorker(w.worker, -5)}>−5</button>
                            <button aria-label="Plus 5" disabled={remaining < 5} onclick={() => addToWorker(w.worker, 5)}>+5</button>
                        </div>
                        <div class="payout">
                            {w.totalPayout + extra}€
                            {#if extra > 0}<span class="plus">+{extra}</span>{:else if extra < 0}<span class="minus">{extra}</span>{/if}
                        </div>
                    </div>
                {/each}

                <div class="worker-row fund">
                    <div class="name">Kitchen</div>
                    <div class="extra">
                        <button aria-label="Minus 5" disabled={!canTake(meta?.totalKitchenTips ?? 0, extraKitchen)} onclick={() => addToKitchen(-5)}>−5</button>
                        <button aria-label="Plus 5" disabled={remaining < 5} onclick={() => addToKitchen(5)}>+5</button>
                    </div>
                    <div class="payout">
                        {round2((meta?.totalKitchenTips ?? 0) + extraKitchen).toFixed(2)}€
                        {#if extraKitchen > 0}<span class="plus">+{extraKitchen}</span>{:else if extraKitchen < 0}<span class="minus">{extraKitchen}</span>{/if}
                    </div>
                </div>

                <div class="worker-row fund">
                    <div class="name">Transport</div>
                    <div class="extra">
                        <button aria-label="Minus 5" disabled={!canTake(meta?.transportFund ?? 0, extraTransport)} onclick={() => addToTransport(-5)}>−5</button>
                        <button aria-label="Plus 5" disabled={remaining < 5} onclick={() => addToTransport(5)}>+5</button>
                    </div>
                    <div class="payout">
                        {round2((meta?.transportFund ?? 0) + extraTransport + (remaining < 5 ? remaining : 0)).toFixed(2)}€
                        {#if extraTransport > 0}<span class="plus">+{extraTransport}</span>{:else if extraTransport < 0}<span class="minus">{extraTransport}</span>{/if}
                    </div>
                </div>
            </div>
        {/if}

        <div class="save-block">
            <button
                type="button"
                class="save-btn"
                disabled={!!saveBlocker || isSaving || saveOk}
                onclick={saveDay}
            >
                {#if isSaving}
                    SAVING...
                {:else if saveOk}
                    SAVED ✓
                {:else}
                    SAVE{tipsDateLabel ? ` TIPS FOR ${tipsDateLabel}` : ""}
                {/if}
            </button>

            {#if saveMessage}
                <div class="save-message" class:ok={saveOk}>
                    {saveMessage}
                    {#if saveOk}
                        <a href={`/admin/tips/history?date=${tipsDate}`}>View in tips history</a>
                    {/if}
                </div>
            {:else if saveBlocker && !saveOk}
                <div class="save-hint">{saveBlocker}</div>
            {/if}
        </div>
    {/if}
</div>

<style>
    .tips-date {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 10px;
        margin-bottom: 20px;
        font-size: 14px;
    }

    .tips-date label {
        display: flex;
        align-items: center;
        gap: 8px;
        font-weight: 600;
    }

    .tips-date input {
        height: 36px;
        border: 1px solid #d1d5db;
        border-radius: 10px;
        padding: 0 10px;
        font-size: 15px;
    }

    .tips-date__hint {
        color: #b45309;
        font-size: 13px;
    }

    .already-saved {
        margin: -8px 0 20px;
        padding: 8px 12px;
        border: 1px solid #fde68a;
        background: #fffbeb;
        border-radius: 10px;
        font-size: 14px;
        color: #92400e;
    }

    .already-saved a {
        color: #1d4ed8;
    }

    .leftover-bar {
        margin: 6px 0 12px;
        padding: 8px 12px;
        border-radius: 10px;
        background: #fef3c7;
        color: #92400e;
        font-size: 14px;
    }

    .leftover-bar.done {
        background: #ecfdf5;
        color: #047857;
    }

    .leftover-bar__of,
    .leftover-bar__note {
        font-size: 12px;
        opacity: 0.8;
        margin-left: 4px;
    }

    .worker-row .extra {
        display: flex;
        gap: 4px;
    }

    .worker-row .extra button {
        min-width: 36px;
        height: 28px;
        border: 1px solid #d1d5db;
        background: white;
        border-radius: 8px;
        font-size: 13px;
        cursor: pointer;
    }

    .worker-row .extra button:hover:not(:disabled) {
        border-color: #93c5fd;
        color: #1d4ed8;
    }

    .worker-row .extra button:disabled {
        opacity: 0.35;
        cursor: default;
    }

    .worker-row .plus {
        font-size: 11px;
        color: #047857;
        margin-left: 4px;
    }
    .worker-row .minus {
        font-size: 11px;
        color: #b91c1c;
        margin-left: 4px;
    }

    .worker-row.fund .name {
        color: #6b7280;
        font-style: italic;
    }

    .save-block {
        margin: 30px auto 60px;
        text-align: center;
    }

    .save-btn {
        padding: 0 40px;
        height: 48px;
        border: none;
        border-radius: 12px;
        background: #047857;
        color: white;
        font-size: 16px;
        font-weight: 600;
        cursor: pointer;
    }

    .save-btn:hover:not(:disabled) {
        background: #065f46;
    }

    .save-btn:disabled {
        opacity: 0.45;
        cursor: not-allowed;
    }

    .save-hint {
        margin-top: 8px;
        font-size: 13px;
        color: #6b7280;
    }

    .save-message {
        margin-top: 8px;
        font-size: 14px;
        color: #b91c1c;
    }

    .save-message.ok {
        color: #047857;
    }

    .save-message a {
        margin-left: 6px;
        color: #1d4ed8;
    }

    .tips-error {
        margin: -30px auto 30px;
        max-width: 480px;
        padding: 10px 14px;
        border: 1px solid #fecaca;
        background: #fef2f2;
        color: #b91c1c;
        border-radius: 10px;
        font-size: 14px;
        text-align: center;
    }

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




    @media (max-width: 580px) {
        .tips {
            padding: 0 20px;
        }
    }
</style>