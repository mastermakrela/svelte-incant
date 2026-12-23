<script lang="ts">
	import type { RegisterableHotkeyChord } from '@tanstack/svelte-hotkeys';
	import { shortcut } from '../attachment.svelte.js';

	let {
		keys,
		text = 'Bookmark',
		kind = 'button',
		description = 'Fixture',
		click,
		onclick
	}: {
		keys?: RegisterableHotkeyChord;
		text?: string;
		kind?: 'button' | 'input';
		description?: string;
		click?: boolean;
		onclick?: () => void;
	} = $props();
</script>

{#if kind === 'input'}
	<label for="incant-fixture">{text}</label>
	<input id="incant-fixture" {@attach shortcut({ keys, description })} />
{:else}
	<button {onclick} {@attach shortcut({ keys, description, click })}>{text}</button>
{/if}
