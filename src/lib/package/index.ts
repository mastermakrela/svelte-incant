export { default as Chord } from './chord.svelte';
export { default as Focus } from './focus.svelte';
export { default as Palette } from './palette.svelte';
export type { PalettePosition } from './palette.svelte';
export { default as Shortcut } from './shortcut.svelte';

// TanStack 1.x widened `Hotkey` and `RegisterableHotkey` to sequences and per-platform
// objects, which incant's `keys` does not take. These names keep meaning one combo.
export type {
	CanonicalModifier,
	HotkeyChord as Hotkey,
	HotkeySequence,
	RawHotkeyChord as RawHotkey,
	RegisterableHotkeyChord as RegisterableHotkey
} from '@tanstack/svelte-hotkeys';
export type { SequenceInput, SequenceSpec } from './hotkey-utils.js';

export { shortcut, type ShortcutConfig } from './attachment.svelte.js';
export {
	closePalette,
	openPalette,
	paletteState,
	rebind,
	shortcuts,
	togglePalette,
	type IncantShortcut
} from './registry.svelte.js';
