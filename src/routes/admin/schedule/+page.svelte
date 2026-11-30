<script lang="ts">
    import { mockSchedule, mockPeriod } from "$lib/schedule/mockSchedule";
    import type { Cell } from "$lib/schedule/mockSchedule";

    const { days, weekdays, gmDays } = mockPeriod;

    function pad(h: number) {
        return `${String(h).padStart(2, "0")}:00`;
    }

    function cellTitle(cell: Cell): string {
        if (cell.kind === "off") return "Выходной";
        if (cell.kind !== "shift") return "";
        const time = cell.end !== null ? `${pad(cell.start)}–${pad(cell.end)}` : `с ${pad(cell.start)}`;
        const mark =
            cell.mark === "opensAlone" ? " · открывается один" :
            cell.mark === "senior" ? " · старший" :
            cell.mark === "gm" ? " · ген. менеджер" : "";
        return time + mark;
    }
</script>

<div class="schedule-page">
    <div class="period">
        <span class="period-title">16–30</span>
        <span class="period-note">макет на тестовых данных</span>
    </div>

    <div class="table-wrap">
        <table class="schedule">
            <thead>
                <tr>
                    <th class="name-col corner"></th>
                    {#each days as day, i}
                        <th class:gm-day={gmDays.includes(day)}>
                            <div class="day-num">{day}</div>
                            <div class="day-week">{weekdays[i]}</div>
                        </th>
                    {/each}
                </tr>
            </thead>
            <tbody>
                {#each mockSchedule as department}
                    {#if department.title}
                        <tr class="dept-row">
                            <td class="name-col">{department.title}</td>
                            <td colspan={days.length}></td>
                        </tr>
                    {/if}
                    {#each department.rows as row}
                        <tr>
                            <td class="name-col">{row.name}</td>
                            {#each row.cells as cell}
                                <td
                                    class="cell"
                                    class:off={cell.kind === "off"}
                                    class:opens-alone={cell.kind === "shift" && cell.mark === "opensAlone"}
                                    class:senior={cell.kind === "shift" && cell.mark === "senior"}
                                    class:gm={cell.kind === "shift" && cell.mark === "gm"}
                                    title={cellTitle(cell)}
                                >
                                    {cell.kind === "shift" ? cell.label : ""}
                                </td>
                            {/each}
                        </tr>
                    {/each}
                {/each}
            </tbody>
        </table>
    </div>

    <div class="legend">
        <span><i class="swatch opens-alone"></i>открывается один</span>
        <span><i class="swatch senior"></i>старший / админ</span>
        <span><i class="swatch gm"></i>ген. менеджер за админа</span>
        <span><i class="swatch off"></i>выходной</span>
    </div>
</div>

<style>
    .schedule-page {
        padding: 0 12px;
        font-family: "Roboto", sans-serif;
    }

    .period {
        display: flex;
        align-items: baseline;
        gap: 10px;
        margin-bottom: 12px;
    }

    .period-title {
        font-size: 20px;
        font-weight: 600;
    }

    .period-note {
        font-size: 13px;
        color: #9ca3af;
    }

    .table-wrap {
        overflow-x: auto;
        max-width: 100%;
        border: 1px solid #9ca3af;
        -webkit-overflow-scrolling: touch;
    }

    .schedule {
        border-collapse: separate;
        border-spacing: 0;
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

    .day-week {
        font-size: 11px;
        color: #374151;
    }

    th.gm-day {
        background: #00e000 !important;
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

    .off {
        background: #000;
    }

    .opens-alone {
        background: #00ffff;
    }

    .senior {
        background: #ffff00;
    }

    .gm {
        background: #00e000;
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

    @media (max-width: 500px) {
        .name-col {
            min-width: 110px;
            max-width: 110px;
            font-size: 12px;
        }
    }
</style>
