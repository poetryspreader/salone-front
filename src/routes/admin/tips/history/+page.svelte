<script lang="ts">
    import { token } from "$lib/stores/auth";
    import { page } from "$app/state";
    import { goto } from "$app/navigation";
    import { untrack } from "svelte";
    import { listTipsDays, getTipsDay, deleteTipsDay, setTipsPaid } from "$lib/stores/tipsHistory.svelte";
    import type { TipsDaySummary, TipsDayFull } from "$lib/stores/tipsHistory.svelte";
    import { dateKey, todayKey } from "$lib/schedule/period";

    const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
    const isDateKey = (v: string | null | undefined): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
    const money = (n: number | undefined | null) => (n ?? 0).toFixed(2).replace(/\.00$/, "");
    // +10 from leftover / −5 to leftover
    const leftoverNote = (n: number | undefined | null) =>
        !n ? "" : n > 0 ? ` + ${n} from leftover` : ` − ${-n} to leftover`;

    const today = todayKey();
    const linkDate = untrack(() => page.url.searchParams.get("date"));
    const start = isDateKey(linkDate) ? linkDate : today;

    let year = $state(Number(start.slice(0, 4)));
    let month = $state(Number(start.slice(5, 7))); // 1–12
    let selected = $state<string | null>(isDateKey(linkDate) ? linkDate : null);

    let days = $state<TipsDaySummary[]>([]);
    let loading = $state(false);
    let error = $state("");

    const byDate = $derived(new Map(days.map((d) => [d.date, d])));
    const daysInMonth = $derived(new Date(Date.UTC(year, month, 0)).getUTCDate());
    // сколько пустых клеток до 1-го числа (неделя с понедельника)
    const offset = $derived((new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7);
    const monthTotal = $derived(days.reduce((s, d) => s + d.totalTips, 0));

    let lastRequest = 0;
    async function loadMonth() {
        if (!$token) return;
        const id = ++lastRequest;
        loading = true;
        error = "";
        try {
            const from = dateKey(year, month, 1);
            const to = dateKey(year, month, daysInMonth);
            const result = await listTipsDays(from, to, $token);
            if (id === lastRequest) days = result;
        } catch (e) {
            console.error(e);
            if (id === lastRequest) error = "Couldn't load the tips. Try again.";
        } finally {
            if (id === lastRequest) loading = false;
        }
    }

    $effect(() => {
        year;
        month;
        if ($token) loadMonth();
    });

    function shiftMonth(step: -1 | 1) {
        const m = month + step;
        if (m < 1) { month = 12; year -= 1; }
        else if (m > 12) { month = 1; year += 1; }
        else month = m;
        selected = null;
        full = null;
        editPaid = false;
    }

    // --- выбранный день ---
    const selectedSummary = $derived(selected ? byDate.get(selected) : undefined);

    let full = $state<TipsDayFull | null>(null);
    let showMore = $state(false);
    let fullLoading = $state(false);

    function selectDay(date: string) {
        selected = selected === date ? null : date;
        full = null;
        showMore = false;
        editPaid = false;
        paidStatus = "";
    }

    // режим изменения: клик по метке "paid / not paid" переключает её
    let editPaid = $state(false);
    let paidStatus = $state("");

    async function togglePaid(workerId: string) {
        if (!editPaid || !selected || !$token) return;
        const day = days.find((d) => d.date === selected);
        const person = day?.people.find((p) => p.worker === workerId);
        if (!person) return;

        const next = !person.paidOut;
        person.paidOut = next; // сразу на экране
        const fullPerson = full?.people.find((p) => String(p.worker) === workerId);
        if (fullPerson) fullPerson.paidOut = next;
        paidStatus = "saving…";

        try {
            await setTipsPaid(selected, workerId, next, $token);
            paidStatus = "saved";
        } catch (e) {
            console.error(e);
            person.paidOut = !next;
            if (fullPerson) fullPerson.paidOut = !next;
            paidStatus = "Couldn't save. Try again.";
        }
    }

    async function toggleMore() {
        if (showMore) {
            showMore = false;
            return;
        }
        showMore = true;
        if (full || !selected || !$token) return;
        fullLoading = true;
        try {
            full = await getTipsDay(selected, $token);
        } catch (e) {
            console.error(e);
            error = "Couldn't load the day details.";
        } finally {
            fullLoading = false;
        }
    }

    let deleting = $state(false);
    async function removeDay() {
        if (!selected || !$token) return;
        const label = `${Number(selected.slice(8))}.${Number(selected.slice(5, 7))}`;
        if (!confirm(`Delete the saved tips for ${label}? You can count this day again after that.`)) return;
        deleting = true;
        try {
            await deleteTipsDay(selected, $token);
            days = days.filter((d) => d.date !== selected);
            full = null;
            showMore = false;
        } catch (e) {
            console.error(e);
            error = "Couldn't delete. Try again.";
        } finally {
            deleting = false;
        }
    }

    const slotLabel = (s: { start: number | null; end: number | null }) =>
        s.start === null ? `till ${s.end}:00` : s.end === null ? `${s.start}:00 – end` : `${s.start}:00 – ${s.end}:00`;
    const dayTitle = (date: string) => {
        const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(`${date}T00:00:00Z`).getUTCDay()];
        return `${wd} ${Number(date.slice(8))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;
    };
</script>

{#if !$token}
    <p class="hint">Log in to see the tips.</p>
{:else}
<div class="history">
    <div class="month-meta">
        {days.length} day(s) counted{#if days.length} · {money(monthTotal)} € in total{/if}
    </div>

    <div class="header">
        <button class="nav" aria-label="Previous month" onclick={() => shiftMonth(-1)}>‹</button>
        <span class="title">{MONTHS[month - 1]} {year}</span>
        <button class="nav" aria-label="Next month" onclick={() => shiftMonth(1)}>›</button>
        {#if loading}<span class="muted">loading…</span>{/if}
    </div>


    {#if error}<p class="error">{error}</p>{/if}

    <div class="calendar">
        {#each WEEKDAYS as wd}
            <div class="wd">{wd}</div>
        {/each}
        {#each Array(offset) as _}
            <div></div>
        {/each}
        {#each Array.from({ length: daysInMonth }, (_, i) => i + 1) as d}
            {@const date = dateKey(year, month, d)}
            {@const info = byDate.get(date)}
            <button
                class="day"
                class:saved={!!info}
                class:selected={selected === date}
                class:today={date === today}
                disabled={!info}
                onclick={() => selectDay(date)}
                title={info ? "Show tips" : "Not counted"}
            >
                <span class="num">{d}</span>
                {#if info}<span class="sum">{money(info.totalTips)}</span>{/if}
            </button>
        {/each}
    </div>

    {#if selected && selectedSummary}
        <div class="day-card">
            <div class="day-card__head">
                <span class="day-card__title">{dayTitle(selected)}</span>
                <span class="day-card__total">{money(selectedSummary.totalTips)} €</span>
            </div>

            <div class="rows">
                {#each [...selectedSummary.people].sort((a, b) => b.final - a.final) as p}
                    <div class="row">
                        <span class="name">{p.name}</span>
                        {#if editPaid}
                            <button class="paid toggle" class:yes={p.paidOut} onclick={() => togglePaid(p.worker)} title="Tap to change">
                                {p.paidOut ? "paid" : "not paid"}
                            </button>
                        {:else}
                            <span class="paid" class:yes={p.paidOut}>{p.paidOut ? "paid" : "not paid"}</span>
                        {/if}
                        <span class="amount">{money(p.final)} €</span>
                    </div>
                {/each}
                <div class="row fund"><span class="name">Kitchen</span><span></span><span class="amount">{money(selectedSummary.kitchen)} €</span></div>
                <div class="row fund"><span class="name">Transport</span><span></span><span class="amount">{money(selectedSummary.transport)} €</span></div>
            </div>

            {#if editPaid}
                <div class="edit-hint">
                    Tap "not paid" / "paid" to change it.
                    {#if paidStatus}<span class:error-text={paidStatus.startsWith("Couldn't")}>{paidStatus}</span>{/if}
                </div>
            {/if}

            <div class="actions">
                <button class="secondary" class:on={editPaid} onclick={() => { editPaid = !editPaid; paidStatus = ""; }}>
                    {editPaid ? "Done" : "Edit"}
                </button>
                <button class="secondary" onclick={toggleMore}>{showMore ? "Show less" : "Show more"}</button>
                <button class="danger" disabled={deleting} onclick={removeDay}>{deleting ? "Deleting…" : "Delete"}</button>
            </div>

            {#if showMore}
                {#if fullLoading}
                    <p class="muted">loading…</p>
                {:else if full}
                    <div class="more">
                        <div class="more__title">Periods</div>
                        <div class="more__line">
                            {#each full.periods as p}<span class="chip">by {p.till}:00 — {money(p.amount)}</span>{/each}
                            <span class="chip">total — {money(full.totalTips)}</span>
                        </div>

                        <div class="more__title">Time slots</div>
                        {#each full.slots as slot}
                            <div class="slot">
                                <div class="slot__head">
                                    <b>{slotLabel(slot)}</b>
                                    <span class="muted">tips {money(slot.cleanTips)} · kitchen {money(slot.kitchen)} · transport {money(slot.transport)} · to people {money(slot.toWorkers)}</span>
                                </div>
                                {#each slot.workers as w}
                                    <div class="slot__row">
                                        <span>{w.name}</span>
                                        <span class="muted">from {w.shiftStart} · coef {w.coefficient}</span>
                                        <span>{money(w.payout)}</span>
                                    </div>
                                {/each}
                            </div>
                        {/each}

                        <div class="more__title">People — rounding and leftover</div>
                        {#each full.people as p}
                            <div class="slot__row">
                                <span>{p.name}</span>
                                <span class="muted">earned {money(p.earned)} → {money(p.rounded)}{leftoverNote(p.fromLeftover)}</span>
                                <span><b>{money(p.final)}</b></span>
                            </div>
                        {/each}

                        <div class="more__title">Kitchen and transport</div>
                        <div class="slot__row">
                            <span>Kitchen</span>
                            <span class="muted">10% {money(full.kitchen.base)}{leftoverNote(full.kitchen.fromLeftover)}</span>
                            <span><b>{money(full.kitchen.total)}</b></span>
                        </div>
                        <div class="slot__row">
                            <span>Transport</span>
                            <span class="muted">entered {money(full.transport.entered)}{leftoverNote(full.transport.fromLeftover)}{full.transport.tail ? ` + ${money(full.transport.tail)} rest` : ""}</span>
                            <span><b>{money(full.transport.total)}</b></span>
                        </div>
                        <div class="muted small">Leftover after rounding: {money(full.leftover)} €</div>
                    </div>
                {/if}
            {/if}
        </div>
    {:else if selected && !loading}
        <p class="muted">No saved tips for this day. <button class="link" onclick={() => goto(`/admin/tips?date=${selected}`)}>Count tips</button></p>
    {:else if !loading && days.length}
        <p class="muted">Tap a highlighted day to see its tips.</p>
    {/if}
</div>
{/if}

<style>
    .history {
        max-width: 560px;
        margin: 0 auto;
        padding: 0 12px;
        font-family: "Roboto", sans-serif;
    }

    .header {
        display: flex;
        align-items: center;
        gap: 10px;
        margin-bottom: 14px;
    }

    .title {
        font-size: 20px;
        font-weight: 600;
        min-width: 170px;
        text-align: center;
    }

    .nav {
        width: 32px;
        height: 32px;
        border-radius: 999px;
        border: 1px solid #e5e7eb;
        background: #f8fafc;
        font-size: 18px;
        cursor: pointer;
    }

    .nav:hover {
        border-color: #93c5fd;
        color: #1d4ed8;
    }

    .month-meta {
        margin: 0 0 10px;
        font-size: 13px;
        color: #6b7280;
    }

    .calendar {
        display: grid;
        grid-template-columns: repeat(7, minmax(0, 1fr));
        gap: 6px;
    }

    .wd {
        text-align: center;
        font-size: 12px;
        color: #9ca3af;
    }

    .day {
        aspect-ratio: 1 / 1;
        border: 1px solid #f0f0f0;
        border-radius: 10px;
        background: #fafafa;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 2px;
        color: #9ca3af;
        font-size: 14px;
        padding: 0;
    }

    .day.saved {
        background: #ecfdf5;
        border-color: #a7f3d0;
        color: #065f46;
        cursor: pointer;
    }

    .day.saved:hover {
        border-color: #34d399;
    }

    .day.selected {
        background: #047857;
        border-color: #047857;
        color: white;
    }

    .day.today .num {
        text-decoration: underline;
    }

    .num {
        font-weight: 600;
    }

    .sum {
        font-size: 11px;
    }

    .day-card {
        margin-top: 16px;
        border: 1px solid #e5e7eb;
        border-radius: 12px;
        padding: 12px 14px;
        background: white;
    }

    .day-card__head {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        margin-bottom: 8px;
    }

    .day-card__title {
        font-weight: 600;
        font-size: 16px;
    }

    .day-card__total {
        font-weight: 600;
        color: #047857;
    }

    .row {
        display: grid;
        grid-template-columns: 1fr auto 80px;
        gap: 10px;
        align-items: center;
        padding: 5px 0;
        border-bottom: 1px solid #f5f5f5;
        font-size: 14px;
    }

    .row .amount {
        text-align: right;
        font-weight: 500;
    }

    .row.fund .name {
        color: #6b7280;
        font-style: italic;
    }

    .paid {
        font-size: 11px;
        padding: 1px 8px;
        border-radius: 999px;
        background: #fef3c7;
        color: #92400e;
    }

    .paid.yes {
        background: #f3f4f6;
        color: #6b7280;
    }

    .paid.toggle {
        border: 1px dashed currentColor;
        cursor: pointer;
        font-family: inherit;
    }

    .paid.toggle:hover {
        filter: brightness(0.95);
    }

    .edit-hint {
        margin-top: 10px;
        font-size: 12px;
        color: #6b7280;
        display: flex;
        gap: 8px;
    }

    .error-text {
        color: #b91c1c;
    }

    .secondary.on {
        background: #111827;
        border-color: #111827;
        color: white;
    }

    .actions {
        display: flex;
        gap: 8px;
        margin-top: 12px;
    }

    .secondary,
    .danger {
        height: 32px;
        padding: 0 14px;
        border-radius: 8px;
        font-size: 13px;
        cursor: pointer;
        background: white;
    }

    .secondary {
        border: 1px solid #d1d5db;
    }

    .danger {
        border: 1px solid #fecaca;
        color: #b91c1c;
        margin-left: auto;
    }

    .danger:disabled {
        opacity: 0.5;
    }

    .more {
        margin-top: 12px;
        font-size: 13px;
    }

    .more__title {
        margin: 12px 0 6px;
        font-size: 12px;
        color: #6b7280;
        text-transform: uppercase;
        letter-spacing: 0.04em;
    }

    .more__line {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
    }

    .chip {
        background: #f3f4f6;
        border-radius: 6px;
        padding: 2px 8px;
    }

    .slot {
        border: 1px solid #f0f0f0;
        border-radius: 8px;
        padding: 6px 8px;
        margin-bottom: 6px;
    }

    .slot__head {
        display: flex;
        flex-direction: column;
        margin-bottom: 4px;
    }

    .slot__row {
        display: grid;
        grid-template-columns: 1fr auto 70px;
        gap: 8px;
        padding: 3px 0;
    }

    .slot__row > :last-child {
        text-align: right;
    }

    .muted {
        color: #9ca3af;
    }

    .small {
        font-size: 12px;
        margin-top: 8px;
    }

    .hint {
        text-align: center;
        color: #9ca3af;
    }

    .error {
        color: #b91c1c;
        font-size: 14px;
    }

    .link {
        border: none;
        background: none;
        color: #2563eb;
        cursor: pointer;
        padding: 0;
        font-size: inherit;
    }
</style>
