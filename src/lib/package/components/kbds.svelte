<script lang="ts">
	import {
		detectPlatform,
		formatForDisplay,
		type DisplayHotkeyChord
	} from '@tanstack/svelte-hotkeys';
	import * as Kbd from './ui/kbd/index.js';

	let {
		keys,
		isChord = false
	}: {
		/** One combo, the steps of a chord, or alternatives. */
		keys: DisplayHotkeyChord | readonly DisplayHotkeyChord[];
		isChord?: boolean;
	} = $props();

	// `formatForDisplay` space-separates mac symbols (`⌘ J`); incant renders them tight
	// (`⌘J`). Windows/Linux keep the default `+` between text labels (`Ctrl+Shift+S` — an
	// empty separator would concatenate them into `CtrlShiftS`).
	const displayOptions = detectPlatform() === 'mac' ? { separatorToken: '' } : {};
</script>

<Kbd.Group class="incant-kbds-container">
	{#each [keys].flat() as key, index (index)}
		{#if index > 0}
			<span class={isChord ? 'incant-kbds-chord-separator' : 'incant-kbds-separator'}>
				{isChord ? '→' : 'or'}
			</span>
		{/if}
		<Kbd.Root>{formatForDisplay(key, displayOptions)}</Kbd.Root>
	{/each}
</Kbd.Group>

<style>
	.incant-kbds-separator,
	.incant-kbds-chord-separator {
		margin: 0 var(--incant-spacing-1, 0.25rem);
		color: var(--incant-colors-muted-foreground, hsl(240 3.8% 46.1%));
	}
</style>
