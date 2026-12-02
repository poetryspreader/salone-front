<script lang="ts">
    import { token } from "$lib/stores/auth";
    import { getWorkers } from "$lib/stores/workers.svelte";
    import { settingsState, loadSettings } from "$lib/stores/scheduleSettings.svelte";
    import NormsEditor from "$lib/components/schedule/settings/normsEditor.svelte";
    import RulesEditor from "$lib/components/schedule/settings/rulesEditor.svelte";
    import StaffEditor from "$lib/components/schedule/settings/staffEditor.svelte";

    type Tab = "norms" | "rules" | "staff";
    let tab = $state<Tab>("norms");

    $effect(() => {
        if (!$token) return;
        getWorkers($token);
        if (!settingsState.loaded) loadSettings($token);
    });
</script>

{#if !$token}
    <p class="hint">Log in to see the settings.</p>
{:else}
<div class="settings">
    <div class="header">
        <a class="back" href="/admin/schedule">‹ Schedule</a>
        <span class="title">Generator settings</span>
    </div>

    <div class="tabs">
        <button class="tab" class:active={tab === "norms"} onclick={() => tab = "norms"}>Norms</button>
        <button class="tab" class:active={tab === "rules"} onclick={() => tab = "rules"}>Rules</button>
        <button class="tab" class:active={tab === "staff"} onclick={() => tab = "staff"}>Staff</button>
    </div>

    {#if settingsState.error}
        <p class="error">{settingsState.error}</p>
    {:else if !settingsState.loaded}
        <p class="hint">loading…</p>
    {:else if tab === "norms"}
        <NormsEditor />
    {:else if tab === "rules"}
        <RulesEditor />
    {:else}
        <StaffEditor />
    {/if}
</div>
{/if}

<style>
    .settings {
        max-width: 640px;
        margin: 0 auto;
        padding: 0 12px;
        font-family: "Roboto", sans-serif;
    }

    .header {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 12px;
        margin-bottom: 20px;
    }

    .back {
        color: #6b7280;
        text-decoration: none;
        font-size: 14px;
    }

    .back:hover {
        color: #1d4ed8;
    }

    .title {
        font-size: 20px;
        font-weight: 600;
    }

    .tabs {
        display: flex;
        gap: 4px;
        border-bottom: 1px solid #e5e7eb;
        margin-bottom: 16px;
    }

    .tab {
        border: none;
        background: none;
        padding: 8px 14px;
        font-size: 14px;
        cursor: pointer;
        color: #6b7280;
        border-bottom: 2px solid transparent;
        margin-bottom: -1px;
    }

    .tab.active {
        color: #111827;
        border-bottom-color: #111827;
        font-weight: 500;
    }

    .hint {
        color: #9ca3af;
        font-size: 14px;
    }

    .error {
        color: #b91c1c;
        font-size: 14px;
    }
</style>
