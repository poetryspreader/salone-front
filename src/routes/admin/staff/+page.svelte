<script lang="ts">
    import { workersState, getWorkers, createWorker, editWorker, deleteWorker, getArchivedWorkers, restoreWorker, isTipsWorker } from "$lib/stores/workers.svelte";
    import { getRoles, rolesState } from "$lib/stores/roles.svelte";
    import type { Worker } from "$lib/stores/workers.svelte";
    import { token } from "$lib/stores/auth";
    import { PUBLIC_API_URL } from '$env/static/public';
    import CoefficientControl from "$lib/components/coefficientControl.svelte";

    $effect(() => {
        if ($token) {
            getWorkers($token);
            getRoles($token)
        }
    });

    let isCreating = $state(false);

    function createEmptyWorker() {
        return {
            name: "",
            surname: "",
            role: "",
            baseCoefficient: 1
        };
    }

    let newWorker = $state(createEmptyWorker());

    function cancelCreating() {
        isCreating = false;
        newWorker = createEmptyWorker();
    }

    let isSaving = $state(false);
    let saveError = $state("");

    async function saveWorker() {
        if (isSaving || !$token) return;

        if (
            !newWorker.name.trim() ||
            !newWorker.surname.trim() ||
            !newWorker.role.trim()
        ) {
            saveError = "Please fill in all fields";
            return;
        }

        isSaving = true;
        saveError = "";

        try {
            await createWorker({
                ...newWorker,
                name: newWorker.name.trim(),
                surname: newWorker.surname.trim(),
                role: newWorker.role.trim()
            }, $token);

            cancelCreating();

        } catch (error) {
            console.error(error);
            saveError = "Something went wrong. Please try again.";
        } finally {
            isSaving = false;
        }
    }

    async function updateCoefficient(workerId: string, value: string) {
        const coefficient = Number(value);

        if (!Number.isFinite(coefficient) || coefficient <= 0 || !$token) {
            return;
        }

        try {
            await editWorker(workerId, {
                baseCoefficient: coefficient
            }, $token);

        } catch (error) {
            console.error(error);
        }
    }

    let editingWorkerId = $state<string | null>(null);
    let draftCoefficient = $state("");

    function startEditing(worker: Worker) {
        editingWorkerId = worker._id;
        draftCoefficient = String(worker.baseCoefficient);
    }

    function cancelEditing() {
        editingWorkerId = null;
        draftCoefficient = "";
    }

    function confirmEditing() {
        if (editingWorkerId === null) return;

        updateCoefficient(editingWorkerId, String(Number(draftCoefficient)));
        cancelEditing();
    }

    // Shibui не показываем в Staff — у них свои чаевые
    let staffWorkers = $derived(workersState.workers.filter(isTipsWorker));
    let shibuiWorkers = $derived(workersState.workers.filter((w) => !isTipsWorker(w)));
    let archivedWorkers = $derived(workersState.archived);

    let showArchived = $state(false);
    let archivedLoaded = false;

    async function toggleArchived() {
        showArchived = !showArchived;

        if (showArchived && !archivedLoaded && $token) {
            try {
                await getArchivedWorkers($token);
                archivedLoaded = true;
            } catch (error) {
                console.error(error);
            }
        }
    }

    async function handleRestoreWorker(workerId: string) {
        if (!$token) return;

        try {
            await restoreWorker(workerId, $token);
        } catch (error) {
            console.error(error);
        }
    }

    async function handleDeleteWorker(workerId: string) {
        if (!$token) return;

        if (!confirm("Move this worker to the archive? They stay in past schedules and can be restored.")) {
            return;
        }

        try {
            await deleteWorker(workerId, $token);
        } catch (error) {
            console.error(error);
        }
    }
</script>

<div class="staff">
    <div class="staff__header">
        <div class="label">Staff</div>

        <div class="worker-count">
            <span>{staffWorkers.length}</span>
            team members
        </div>
    </div>

    <div class="table-container">
        <table>
            <thead>
            <tr>
                <th>employee</th>
                <th>role</th>
                <th>coef</th>
                <th>actions</th>
            </tr>
            </thead>

            <tbody>
            {#each staffWorkers as worker (worker._id)}
                <tr>
                    <td>
                        <div class="employee">
                            <div class="avatar">
                                {worker.name.charAt(0)}{worker.surname.charAt(0)}
                            </div>
                            <span class="employee-name">
                                {worker.name} {worker.surname}
                            </span>
                        </div>
                    </td>

                    <td>
                        <span class="role">
                            {worker.role || "—"}
                        </span>
                    </td>
                    <td>
                        {#if editingWorkerId === worker._id}
                            <CoefficientControl
                                value={draftCoefficient}
                                onChange={(newValue) => draftCoefficient = newValue}
                            />
                        {:else}
                            {worker.baseCoefficient}
                        {/if}
                    </td>

                    <td class="actions">
                        {#if editingWorkerId === worker._id}
                            <button
                                class="action-button confirm"
                                aria-label="Save changes"
                                onclick={confirmEditing}
                            >
                                ✓
                            </button>

                            <button
                                class="action-button cancel"
                                aria-label="Cancel changes"
                                onclick={cancelEditing}
                            >
                                ×
                            </button>
                        {:else}
                            <button
                                class="action-button"
                                aria-label="Edit worker"
                                onclick={() => startEditing(worker)}
                            >
                                <svg viewBox="0 0 24 24" fill="none">
                                    <path d="M12 20h9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
                                    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4L16.5 3.5Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
                                </svg>
                            </button>

                            <button
                                class="action-button delete"
                                aria-label="Archive worker"
                                title="Archive"
                                onclick={() => handleDeleteWorker(worker._id)}
                            >
                                <svg viewBox="0 0 24 24" fill="none">
                                    <path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
                                </svg>
                            </button>
                        {/if}
                    </td>
                </tr>
            {:else}
                <tr>
                    <td colspan="4">
                        <div class="empty-state">
                            No team members found
                        </div>
                    </td>
                </tr>
            {/each}
<!--            // CREATING NEW EMPLOYEE-->
            {#if isCreating}
                <tr>
                    <td>
                        <div class="name-inputs">
                            <input
                                bind:value={newWorker.name}
                                placeholder="Name"
                            />
                            <input
                                bind:value={newWorker.surname}
                                placeholder="Surname"
                            />
                        </div>
                    </td>

                    <td>
<!--                        <input-->
<!--                            bind:value={newWorker.role}-->
<!--                            placeholder="Role"-->
<!--                        />-->
                        <select bind:value={newWorker.role}>
                            <option value="" disabled>role</option>

                            {#each rolesState.roles as role}
                                <option value={role}>{role}</option>
                            {/each}
                        </select>
                    </td>

                    <td>
                        {#if newWorker.role === "shibui"}
                            <span class="no-coef">—</span>
                        {:else}
                            <input
                                class="new-worker__coef"
                                type="number"
                                step="0.1"
                                bind:value={newWorker.baseCoefficient}
                            />
                        {/if}
                    </td>

                    <td>
                        <div class="adding">
                            <button onclick={saveWorker}>
                                ✓
                            </button>

                            <button onclick={cancelCreating}>
                                ✕
                            </button>
                        </div>
                    </td>
                </tr>
            {/if}
            </tbody>
        </table>
    </div>
    {#if !isCreating}
    <button
            class="add-worker"
            onclick={() => isCreating = true}
            disabled={isCreating}
    >
        + Add employee
    </button>
    {/if}
    {#if saveError}
        <p class="error">{saveError}</p>
    {/if}

    {#if shibuiWorkers.length > 0}
        <div class="shibui">
            <div class="shibui-title">Shibui</div>
            {#each shibuiWorkers as worker (worker._id)}
                <div class="archive-row shibui-row">
                    <span class="archive-name">{worker.name} {worker.surname}</span>
                    <button
                        class="action-button delete"
                        aria-label="Archive worker"
                        title="Archive"
                        onclick={() => handleDeleteWorker(worker._id)}
                    >
                        <svg viewBox="0 0 24 24" fill="none">
                            <path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
                        </svg>
                    </button>
                </div>
            {/each}
        </div>
    {/if}

    <button class="archive-toggle" onclick={toggleArchived}>
        {showArchived ? "Hide archive" : "Show archive"}
    </button>

    {#if showArchived}
        <div class="archive">
            {#each archivedWorkers as worker (worker._id)}
                <div class="archive-row">
                    <span class="archive-name">{worker.name} {worker.surname}</span>
                    <span class="role">{worker.role || "—"}</span>
                    <button class="restore" onclick={() => handleRestoreWorker(worker._id)}>
                        Restore
                    </button>
                </div>
            {:else}
                <div class="empty-state">Archive is empty</div>
            {/each}
        </div>
    {/if}
</div>

<style>
    .shibui {
        margin-top: 24px;
        border: 1px solid #ebebeb;
        border-radius: 12px;
        background: white;
        padding: 8px 0;
    }

    .shibui-title {
        padding: 6px 16px 8px;
        font-weight: 600;
        border-bottom: 1px solid #f0f0f0;
    }

    .shibui-row {
        color: #222 !important;
    }

    .no-coef {
        color: #aaa;
    }

    .archive-toggle {
        display: block;
        margin: 24px auto 0;
        background: none;
        border: none;
        color: #888;
        font-size: 13px;
        cursor: pointer;
        text-decoration: underline;
    }

    .archive {
        margin-top: 12px;
        border: 1px solid #ebebeb;
        border-radius: 12px;
        background: #fafafa;
        padding: 8px 0;
    }

    .archive-row {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 8px 16px;
        color: #888;
    }

    .archive-name {
        flex: 1;
    }

    .restore {
        border: 1px solid #d1d5db;
        background: white;
        border-radius: 8px;
        padding: 4px 10px;
        font-size: 13px;
        cursor: pointer;
    }

    .restore:hover {
        border-color: #93c5fd;
        color: #1d4ed8;
    }

    .staff {
        margin: 0 auto;
        width: fit-content;
        font-family: Roboto, serif;
    }

    .staff__header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 28px;
    }

    .label {
        font-size: 27px;
        font-weight: 600;
        letter-spacing: -0.7px;
    }

    .worker-count {
        color: #888;
        font-size: 13px;
        background: #f6f6f6;
        border: 1px solid #ededed;
        padding: 9px 13px;
        border-radius: 8px;
    }

    .worker-count span {
        color: #222;
        font-weight: 600;
    }

    .table-container {
        border: 1px solid #ebebeb;
        border-radius: 12px;
        overflow: hidden;
        background: white;
    }

    table {
        width: 100%;
        border-collapse: collapse;
        text-align: left;
    }

    thead {
        background: #fafafa;
    }

    th {
        padding: 13px 13px;
        color: #2e2e2e;
        font-size: 12px;
        font-weight: 900;
        letter-spacing: 0.7px;
        border-bottom: 1px solid #ededed;
        font-family: "Roboto", sans-serif;
        opacity: 0.7;
    }

    td {
        padding: 7px 13px;
        border-bottom: 1px solid #f0f0f0;
        font-size: 15px;
    }

    tbody tr:last-child td {
        border-bottom: none;
    }

    tbody tr {
        transition: background 0.15s ease;
    }

    tbody tr:hover {
        background: #fafafa;
    }

    .employee {
        display: flex;
        align-items: center;
        gap: 12px;
    }

    .avatar {
        width: 37px;
        height: 37px;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 50%;
        background: #f1f1f1;
        color: #555;
        font-size: 11px;
        font-weight: 600;
        flex-shrink: 0;
    }

    .role {
        color: #777;
    }

    /*.coefficient {*/
    /*    padding: 5px 9px;*/
    /*    background: #f5f5f5;*/
    /*    border-radius: 6px;*/
    /*    font-size: 12px;*/
    /*    font-weight: 600;*/
    /*    font-family: Roboto, sans-serif;*/
    /*}*/

    .actions {
        text-align: right;
        white-space: nowrap;
    }

    .action-button {
        width: 32px;
        height: 32px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border: none;
        border-radius: 7px;
        background: transparent;
        color: #888;
        cursor: pointer;
        transition: all 0.15s ease;
    }

    .action-button svg {
        width: 15px;
        height: 15px;
    }

    .action-button:hover {
        background: #f0f0f0;
        color: #222;
    }

    .action-button.delete:hover {
        background: #fff0f0;
        color: #d44;
    }

    .empty-state {
        padding: 50px 20px;
        text-align: center;
        color: #999;
    }
    /* creating new employee styles */

    .name-inputs {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
    }

    td input {
        max-width: 80px;
        padding: 0 8px;
        height: 35px;
        border: 1px solid #ddd;
        border-radius: 6px;
        font: inherit;
    }

    .new-worker__coef {
        width: 50px;
    }

    .adding {
        display: flex;
        align-items: center;
        gap: 8px;
    }

    .adding button {
        cursor: pointer;
        border: none;
        background: transparent;
        font-size: 18px;
    }

    .add-worker {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;

        margin: 16px auto;
        padding: 10px 16px;

        background: white;
        border: 1px solid #e2e2e2;
        border-radius: 8px;

        color: #333;
        font-size: 14px;
        font-weight: 500;

        cursor: pointer;
        transition: all 0.2s ease;
    }

    select {
        max-width: 70px;
        padding: 0 8px;
        height: 35px;
        color: #777;
        border: 1px solid #ddd;
        border-radius: 6px;
        font-size: 14px;
        outline: none;
        cursor: pointer;
        transition: border-color 0.2s ease;

        appearance: none;
        -webkit-appearance: none;

        background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23000000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
        background-repeat: no-repeat;
        background-position: right 4px center;
    }

    select:focus {
        border-color: #888;
    }

    select option {
        background: #1e1e1e;
        color: #fff;
    }

    select:invalid {
        color: #888;
    }

    @media (max-width: 450px) {
        .table-container {
            border-radius: 0;
        }
    }

    @media (max-width: 510px) {
        td {
            padding: 5px 7px;
        }

        th {
            padding: 10px 7px;
        }

        .avatar {
            display: none;
        }

        .staff__header {
            padding: 0 15px;
        }
    }
</style>
