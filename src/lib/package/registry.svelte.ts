// Not `palette.svelte.ts`: its declarations would land in the same `palette.svelte.d.ts` as those
// of the `Palette` component, and one would replace the other in the published package.
import {
	areHotkeysEqual,
	getHeldKeyCodesMap,
	getHeldKeys,
	getHotkeyRegistrations,
	parseHotkey,
	type CanonicalModifier,
	type HotkeyChord,
	type HotkeyChordOptions,
	type HotkeySequence,
	type HotkeySequenceOptions,
	type HotkeySequenceRegistrationView
} from '@tanstack/svelte-hotkeys';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { toSequence } from './hotkey-utils.js';

/** How long a chord waits for its next step. TanStack's own default is 1000ms. */
export const SEQUENCE_TIMEOUT_MS = 1500;

/**
 * App-wide defaults, shared by every incant surface. `Palette` writes to it, everything
 * else reads — components and the `shortcut()` attachment alike.
 *
 * NOTE: deliberately *not* TanStack's `HotkeysProvider`. Provider defaults are only merged
 * in by `createHotkey`; incant's attachment must call
 * `getHotkeyManager().register()` directly to stay global, and would silently ignore them.
 */
export const incantConfig = $state<{
	revealModifier: CanonicalModifier;
	deriveModifier: CanonicalModifier | null;
	sequenceTimeout: number;
	preventDefault: boolean;
}>({
	revealModifier: 'Alt',
	deriveModifier: 'Control',
	sequenceTimeout: SEQUENCE_TIMEOUT_MS,
	preventDefault: false
});

// ---------------------------------------------------------------------------
// Soft enable/disable
//
// The manager owns `enabled`, but nothing in it remembers a *user* preference,
// so incant keeps the set of hotkeys the palette toggled off and feeds it back
// through `options.enabled` on every registration.
// ---------------------------------------------------------------------------

const disabled = new SvelteSet<string>();

/**
 * `key` is always the *declared* combo — the one written in the markup — so a shortcut
 * keeps its enabled state across a rebind. See {@link rebind}.
 */
export function isEnabled(key: string): boolean {
	return !disabled.has(key);
}

export function toggleEnabled(key: string): void {
	if (!disabled.delete(key)) disabled.add(key);
}

// ---------------------------------------------------------------------------
// Rebinding
//
// Same shape as `disabled`, for the same reason: the manager has no memory of a
// *user* preference, so incant keeps one and applies it at registration time.
// Keyed by the declared combo — not the effective one — so the override survives
// the shortcut being unmounted and re-registered.
//
// In memory only: nothing is persisted, so overrides are lost on reload.
// ---------------------------------------------------------------------------

const overrides = new SvelteMap<string, HotkeySequence>();

/**
 * Overrides are keyed by the *normalized* declared combo — the shape
 * `normalizeHotkey` gives the components — so a raw string from app code
 * (`'Control+L'`, which normalizes to `'Mod+L'` on Windows/Linux) still finds its row.
 */
function normalizeDeclared(declared: string): string {
	return sequenceKey(toSequence(declared));
}

/**
 * Replace what a shortcut listens for. `steps` is one hotkey for a plain shortcut and
 * one per step for a chord; an empty array restores the declared combo.
 */
export function rebind(declared: string, steps: HotkeySequence): void {
	const key = normalizeDeclared(declared);
	if (steps.length === 0) overrides.delete(key);
	else overrides.set(key, toSequence(steps));
}

export function isRebound(declared: string): boolean {
	return overrides.has(declared);
}

/** The combo a plain shortcut should actually register, override applied. */
export function effectiveHotkey(declared: HotkeyChord): HotkeyChord {
	return overrides.get(declared)?.[0] ?? declared;
}

/** The steps a chord should actually register, override applied. */
export function effectiveSequence(declared: HotkeySequence): HotkeySequence {
	return overrides.get(sequenceKey(declared)) ?? declared;
}

// ---------------------------------------------------------------------------
// Registration options
// ---------------------------------------------------------------------------

const TEXT_INPUT_TYPES = new Set([
	'text',
	'password',
	'email',
	'search',
	'tel',
	'url',
	'number',
	'date',
	'datetime-local',
	'month',
	'time',
	'week'
]);

export function isTypingElement(element: EventTarget | null): boolean {
	if (!(element instanceof Element)) return false;

	const tagName = element.tagName.toLowerCase();

	if ((element as HTMLElement).isContentEditable) return true;
	if (tagName === 'textarea' || tagName === 'select') return true;
	if (tagName === 'input') {
		return TEXT_INPUT_TYPES.has((element as HTMLInputElement).type.toLowerCase());
	}

	return false;
}

/**
 * TanStack's `'auto'` lets combos that type nothing (Ctrl/Meta, Escape, function keys)
 * fire inside inputs and skips the rest; incant additionally exempts `Alt+key`, so
 * Alt-derived shortcuts keep working there. Shift-only and unmodified combos ARE typing
 * (a capital letter is `Shift+key`), so the manager ignores them before it applies
 * `preventDefault` — a callback-side guard could not stop the event's default action.
 */
function ignoreInputsFor(hotkey: HotkeyChord | undefined): false | 'auto' {
	return hotkey && parseHotkey(hotkey).alt ? false : 'auto';
}

/**
 * The options the palette mutates at runtime, shared by initial registration and the
 * `setOptions` updates — one definition so the two cannot drift.
 */
export function dynamicHotkeyOptions(
	declared: string,
	preventDefault?: boolean
): { enabled: boolean; preventDefault: boolean } {
	return {
		enabled: isEnabled(declared),
		preventDefault: preventDefault ?? incantConfig.preventDefault
	};
}

/**
 * Registration options are always target-less: incant's shortcuts are global.
 * `declared` is the combo written in the markup, which is what the enable/disable and
 * rebind preferences are keyed by — it travels in `meta` so the palette can find it again.
 * `effective` is what is actually registered (override applied); the typing exemption is
 * computed from it, since that is what the user presses.
 */
export function hotkeyOptions(
	declared: HotkeyChord,
	description?: string,
	preventDefault?: boolean,
	effective: HotkeyChord = declared
): Omit<HotkeyChordOptions, 'target'> {
	return {
		...dynamicHotkeyOptions(declared, preventDefault),
		eventType: 'keydown',
		ignoreInputs: ignoreInputsFor(effective),
		requireReset: true,
		stopPropagation: false,
		meta: { incant: true, description, declared }
	};
}

export function sequenceKey(steps: HotkeySequence): string {
	return steps.join(' ');
}

export function sequenceOptions(
	declared: HotkeySequence,
	description?: string,
	preventDefault?: boolean,
	effective: HotkeySequence = declared
): Omit<HotkeySequenceOptions, 'target'> {
	return {
		...dynamicHotkeyOptions(sequenceKey(declared), preventDefault),
		ignoreInputs: ignoreInputsFor(effective[0]),
		stopPropagation: false,
		timeout: incantConfig.sequenceTimeout,
		meta: { incant: true, description, declared: sequenceKey(declared) }
	};
}

/**
 * A shortcut that is also the first step of an enabled chord must not fire on its own —
 * the chord takes priority. Read imperatively from the callback, so it always sees the
 * current registrations.
 */
export function isSequencePrefix(hotkey: HotkeyChord): boolean {
	return registrations.hotkeys.some(
		(reg) =>
			reg.kind === 'sequence' &&
			reg.status === 'active' &&
			reg.hotkey[0] !== undefined &&
			areHotkeysEqual(reg.hotkey[0], hotkey)
	);
}

// ---------------------------------------------------------------------------
// Reactive views over the manager
// ---------------------------------------------------------------------------

const registrations = getHotkeyRegistrations();
const heldKeys = getHeldKeys();
const heldKeyCodesMap = getHeldKeyCodesMap();

/** True while the hold-to-reveal modifier is down. Held keys are canonical-cased. */
export function isRevealModifierHeld(): boolean {
	const modifier = incantConfig.revealModifier.toLowerCase();
	return heldKeys.keys.some((key) => key.toLowerCase() === modifier);
}

/** Whether a shortcut's outline + badge should currently be shown. */
export function isRevealed(declared: HotkeyChord): boolean {
	return isEnabled(declared) && isRevealModifierHeld();
}

/** Keys currently held down, canonical-cased (`'Control'`, `'A'`, `'Space'`). */
export function heldKeyNames(): string[] {
	return heldKeys.keys;
}

/**
 * Physical `event.code` of every currently held key, keyed by its held (logical) name.
 * Layout-aware: unlike guessing a code's character from its name, this reflects what the
 * active layout actually produces. Used to match a physical-code binding (`[Comma]`, …)
 * against what's held — see `isStepHeld` in `hotkey-utils.ts`.
 */
export function heldKeyCodes(): Record<string, string> {
	return heldKeyCodesMap.codes;
}

export type IncantShortcut = {
	/** The manager's registration id — stable for the lifetime of the registration. */
	id: string;
	/** The combo as written in the markup. Enable/disable and rebind are keyed by it. */
	declared: string;
	/** What it currently listens for: one entry for a plain shortcut, one per chord step. */
	steps: HotkeyChord[];
	/** Whether the markup declares more than one step. Stays the same across a rebind. */
	isChord: boolean;
	description?: string;
	enabled: boolean;
	toggle: () => void;
	/** True while an override is in effect, i.e. `steps` differs from `declared`. */
	rebound: boolean;
	/** Listen for `steps` instead. Pass `[]` to restore the declared combo. */
	rebind: (steps: HotkeySequence) => void;
};

function toRow(
	id: string,
	declared: string,
	steps: HotkeyChord[],
	description?: string
): IncantShortcut {
	return {
		id,
		declared,
		steps,
		isChord: declared.includes(' '),
		description,
		enabled: isEnabled(declared),
		toggle: () => toggleEnabled(declared),
		rebound: isRebound(declared),
		rebind: (next) => rebind(declared, next)
	};
}

/**
 * Rebinding re-registers a shortcut, which appends it to the manager's
 * insertion-ordered registry — so registry order alone would move the row to the
 * bottom of the palette. Rows are sorted by the first time their declared combo was
 * seen instead, which survives any re-registration.
 */
// Plain Map on purpose: `orderOf` fills it while a $derived reads the rows, where a SvelteMap write would throw.
// eslint-disable-next-line svelte/prefer-svelte-reactivity
const rowOrder = new Map<string, number>();

function orderOf(declared: string): number {
	let index = rowOrder.get(declared);
	if (index === undefined) {
		index = rowOrder.size;
		rowOrder.set(declared, index);
	}
	return index;
}

function listIncantShortcuts(): IncantShortcut[] {
	const rows: IncantShortcut[] = [];

	for (const reg of registrations.hotkeys) {
		const meta = reg.options.meta;
		if (!meta?.incant) continue;
		const steps = reg.kind === 'chord' ? [reg.hotkey] : [...reg.hotkey];
		rows.push(toRow(reg.id, meta.declared ?? sequenceKey(steps), steps, meta.description));
	}

	return rows.sort(
		(a, b) => Number(a.isChord) - Number(b.isChord) || orderOf(a.declared) - orderOf(b.declared)
	);
}

/** incant's chords that the user is partway through. The manager resets them on timeout. */
export function pendingChords(): HotkeySequenceRegistrationView[] {
	return registrations.hotkeys.filter(
		(reg): reg is HotkeySequenceRegistrationView =>
			reg.kind === 'sequence' && !!reg.options.meta?.incant && reg.matchedStepCount > 0
	);
}

/**
 * Every shortcut incant knows about, then every chord, each in registration order.
 * Reactive — read `.current` inside an effect, a derived or a template.
 */
export const shortcuts: { readonly current: IncantShortcut[] } = {
	get current() {
		return listIncantShortcuts();
	}
};

// ---------------------------------------------------------------------------
// Palette visibility
// ---------------------------------------------------------------------------

export const paletteState = $state({ open: false });

export function openPalette(): void {
	paletteState.open = true;
}

export function closePalette(): void {
	paletteState.open = false;
}

export function togglePalette(): void {
	paletteState.open = !paletteState.open;
}
