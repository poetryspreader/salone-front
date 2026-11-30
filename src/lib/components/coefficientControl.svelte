
<script lang="ts">
    let {
        value,
        onChange
    }: {
        value: number;
        onChange: (value: string) => void;
    } = $props();

    function changeValue(amount: number) {
        const newValue = Number((Number(value) + amount).toFixed(2));
        onChange(String(newValue));
    }
</script>

<div class="coef">
    <div class="coef__control">
        <button
                class="coef__btn"
                onclick={() => changeValue(-0.1)}
        >
            −
        </button>

        <input
                class="coef__input"
                type="text"
                inputmode="decimal"
                value={value}
                oninput={(e) => {
                const newValue = e.currentTarget.value.replace(",", ".");
                onChange(newValue);
            }}
        />

        <button
                class="coef__btn"
                onclick={() => changeValue(0.1)}
        >
            +
        </button>
    </div>
</div>
<style>

    .coef {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 14px;
    }

    .coef__control {
        display: flex;
        align-items: center;
        gap: 4px;
    }

    .coef__btn {
        width: 28px;
        height: 28px;
        display: flex;
        align-items: center;
        justify-content: center;
        border: 1px solid #d1d5db;
        border-radius: 6px;
        background: white;
        color: #333;
        font-size: 18px;
        cursor: pointer;
        transition: background 0.15s, border-color 0.15s;
    }

    .coef__btn:hover {
        background: #f3f4f6;
        border-color: #9ca3af;
    }

    .coef__btn:active {
        background: #e5e7eb;
    }

    .coef__input {
        width: 32px;
        height: 28px;
        box-sizing: border-box;
        padding: 4px;
        border: 1px solid #d1d5db;
        border-radius: 6px;
        text-align: center;
        font-size: 14px;
        outline: none;
    }

    .coef__input:focus {
        border-color: #6366f1;
        box-shadow: 0 0 0 2px rgb(99 102 241 / 15%);
    }

</style>
