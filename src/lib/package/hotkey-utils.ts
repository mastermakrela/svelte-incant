import {
	normalizeHotkey,
	parseHotkey,
	type HotkeyChord,
	type HotkeySequence
} from '@tanstack/svelte-hotkeys';

declare module '@tanstack/hotkeys' {
	interface HotkeyMeta {
		/**
		 * Marks a registration as created by incant. The palette lists only its own
		 * registrations, not the ones the host app made against the shared manager.
		 */
		incant?: boolean;
		/**
		 * The combo as written in the markup, before any palette rebind. incant's
		 * per-shortcut preferences (enabled, rebound-to) are keyed by it, so it has to
		 * survive the round trip through the manager.
		 */
		declared?: string;
	}
}

/** A whitespace-separated list of hotkeys forming a chord, e.g. `"Mod+K B"`. */
export type SequenceSpec = string;

/**
 * The steps of a chord. Prefer the array form — every step is a checked hotkey string, so
 * each one gets IntelliSense and a typo is a compile error:
 *
 * ```svelte
 * <Chord steps={['Mod+K', 'B']} … />
 * <Chord steps="Mod+K B" … />   <!-- also accepted, but unchecked -->
 * ```
 */
export type SequenceInput = HotkeySequence | SequenceSpec;

/**
 * A physical-code binding (`code` set, `key` undefined) has no
 * logical character of its own, so this is a display/decomposition fallback only — it feeds
 * the `action(keys)` callback token array (see `toHotkeyTokens`), not held-key matching.
 * `KeyS`/`Digit1`-style codes are stripped to their trailing character (`s`/`1`), matching
 * the common QWERTY case; anything else (`Comma`, `BracketLeft`, …) falls back to the
 * lower-cased code itself. This never claims to reflect the active layout: for held-key
 * matching against a physical binding, {@link isStepHeld} uses `getHeldKeyCodesMap()`
 * instead, which compares physical codes directly and is layout-aware.
 */
function codeToToken(code: string): string {
	if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
	if (/^Digit[0-9]$/.test(code)) return code.slice(5);
	return code.toLowerCase();
}

/** Lower-cased, sorted tokens of a hotkey — used for matching against held keys. */
export function toHotkeyTokens(hotkey: HotkeyChord): string[] {
	const parsed = parseHotkey(hotkey);
	const keyToken = parsed.code !== undefined ? codeToToken(parsed.code) : parsed.key;
	const tokens = [...parsed.modifiers, keyToken].map((token) => token.toLowerCase());
	return Array.from(new Set(tokens)).sort((a, b) => a.localeCompare(b));
}

/** Both accepted chord shapes, narrowed to canonical steps. Blank input yields `[]`. */
export function toSequence(steps: SequenceInput): HotkeySequence {
	const list = typeof steps === 'string' ? steps.split(/\s+/).filter(Boolean) : steps;
	return list.map((step) => normalizeHotkey(step));
}

/**
 * Whether `step` is currently held, given the palette's held-key snapshot. Modifiers are
 * always logical (`heldKeyNames()` reports canonical names like `'Control'`), so they're
 * matched by lower-cased name regardless of the step's binding kind. The main key follows
 * suit for a logical (`key`) binding, but a physical (`code`) binding instead compares
 * against the physical codes of currently held keys (`getHeldKeyCodesMap()` from
 * `@tanstack/svelte-hotkeys`) — layout-aware, unlike {@link codeToToken}'s guess.
 */
export function isStepHeld(
	step: HotkeyChord,
	pressedKeyNames: string[],
	heldCodes: Record<string, string>
): boolean {
	const parsed = parseHotkey(step);
	if (parsed.modifiers.some((modifier) => pressedKeyNames.includes(modifier.toLowerCase()))) {
		return true;
	}
	if (parsed.code !== undefined) return Object.values(heldCodes).includes(parsed.code);
	return pressedKeyNames.includes(parsed.key.toLowerCase());
}
