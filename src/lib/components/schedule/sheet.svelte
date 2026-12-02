<script lang="ts">
    // Окно поверх страницы: на телефоне выезжает снизу, на компьютере — по центру.
    import type { Snippet } from "svelte";

    let { title, onClose, children }: { title: string; onClose: () => void; children: Snippet } = $props();

    function onKeydown(event: KeyboardEvent) {
        if (event.key === "Escape") onClose();
    }
</script>

<svelte:window onkeydown={onKeydown} />

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="overlay" onclick={onClose}>
    <div class="sheet" role="dialog" tabindex="-1" aria-modal="true" aria-label={title} onclick={(e) => e.stopPropagation()}>
        <div class="sheet-header">
            <span class="sheet-title">{title}</span>
            <button class="close" aria-label="Close" onclick={onClose}>×</button>
        </div>
        {@render children()}
    </div>
</div>

<style>
    .overlay {
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.35);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 50;
    }

    .sheet {
        background: white;
        border-radius: 14px;
        padding: 14px 16px 18px;
        width: 320px;
        max-width: calc(100vw - 24px);
        max-height: 85vh;
        overflow-y: auto;
        font-family: "Roboto", sans-serif;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.15);
    }

    .sheet-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 6px;
    }

    .sheet-title {
        font-weight: 600;
        font-size: 15px;
    }

    .close {
        border: none;
        background: none;
        font-size: 22px;
        line-height: 1;
        cursor: pointer;
        color: #6b7280;
    }

    @media (max-width: 500px) {
        .overlay {
            align-items: flex-end;
        }

        .sheet {
            width: 100%;
            max-width: 100%;
            border-radius: 14px 14px 0 0;
        }
    }
</style>
