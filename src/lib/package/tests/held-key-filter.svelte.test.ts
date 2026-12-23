import { afterEach, describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { userEvent } from 'vitest/browser';
import Palette from '../palette.svelte';
import { isEnabled, paletteState, rebind, toggleEnabled } from '../registry.svelte.js';
import Fixture from './shortcut-fixture.svelte';

/**
 * `filtered_shortcuts` in palette.svelte — the hold-to-reveal filter that narrows the
 * palette's rows to whichever ones contain a currently held key. Covers the
 * `getHeldKeyCodesMap()` swap: a physical-code step (`[Comma]`, from a `recordBy: 'code'`
 * rebind, or declared directly) has no single logical character, so matching it correctly
 * requires comparing physical codes instead of guessing one from the code string — see
 * `isStepHeld` in hotkey-utils.ts.
 *
 * A synthetic `keydown` with no matching `keyup` leaks into TanStack's key-state tracker
 * across tests (it only clears on `window` blur) — every test dispatches a `blur` at the
 * end, and assertions that depend on the key still being held run *before* that.
 */

afterEach(() => {
	paletteState.open = false;
	window.dispatchEvent(new Event('blur'));
});

describe('held-key filtering', () => {
	it('keeps a physical-code shortcut visible while its held key matches by code, not by a guessed token', async () => {
		const palette = await render(Palette);
		render(Fixture, { keys: '[Comma]', description: 'Comma fixture' });
		paletteState.open = true;

		// Nothing held yet: every row, including this one, is visible.
		await expect.element(palette.getByRole('row', { name: /Comma fixture/ })).toBeInTheDocument();

		// On a layout where physical Comma produces a different character, `event.key` would
		// differ from ','; using ',' here still exercises the code-matching path because
		// `isStepHeld` checks `parsed.code` against `heldCodes`, not the pressed key name.
		document.dispatchEvent(
			new KeyboardEvent('keydown', { key: ',', code: 'Comma', bubbles: true })
		);

		// Prove the filter actually ran, rather than every row staying visible regardless:
		// the palette's own `?` row (tokens `['?', 'shift']`) does not contain `','`, so
		// holding Comma alone must filter it out.
		await expect
			.element(palette.getByRole('row', { name: /Open shortcut palette/ }))
			.not.toBeInTheDocument();
		await expect.element(palette.getByRole('row', { name: /Comma fixture/ })).toBeInTheDocument();

		window.dispatchEvent(new Event('blur'));
	});

	it('filters a physical-code shortcut out once an unrelated key is held', async () => {
		const palette = await render(Palette);
		render(Fixture, { keys: '[Comma]', description: 'Comma fixture' });
		paletteState.open = true;

		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', code: 'KeyM', bubbles: true }));

		await expect
			.element(palette.getByRole('row', { name: /Comma fixture/ }))
			.not.toBeInTheDocument();

		window.dispatchEvent(new Event('blur'));
	});
});

/** Real key presses, because what is under test is the browser's default action for the key. */
describe('operating the palette by keyboard', () => {
	afterEach(() => {
		rebind('Control+J', []);
		if (!isEnabled('Control+J')) toggleEnabled('Control+J');
	});

	async function openWithRows() {
		const palette = await render(Palette, { showToggles: true, showRebinding: true });
		render(Fixture, { keys: 'Control+I', description: 'First' });
		render(Fixture, { keys: 'Control+J', description: 'Second' });
		paletteState.open = true;
		const row = (name: string) => palette.getByRole('row', { name, exact: false });
		await expect.element(row('Second')).toBeInTheDocument();
		return row;
	}

	it('toggles the focused row with Enter', async () => {
		const row = await openWithRows();
		(row('Second').getByLabelText('Disable shortcut').element() as HTMLElement).focus();

		await userEvent.keyboard('{Enter}');

		expect(isEnabled('Control+J')).toBe(false);
		expect(paletteState.open).toBe(true);
		await expect.element(row('Second').getByLabelText('Enable shortcut')).toHaveFocus();
	});

	it('moves back one control with Shift+Tab', async () => {
		const row = await openWithRows();
		(row('Second').getByLabelText('Disable shortcut').element() as HTMLElement).focus();

		await userEvent.keyboard('{Shift>}{Tab}{/Shift}');

		await expect.element(row('First').getByLabelText('Record a new key combination')).toHaveFocus();
	});

	it('keeps the rows while a scroll key that no shortcut uses is held', async () => {
		const row = await openWithRows();
		await userEvent.keyboard('{ArrowDown>}');
		await expect.element(row('Second')).toBeInTheDocument();
		await userEvent.keyboard('{/ArrowDown}');
	});

	it('returns the focus to the row after recording, and keeps the row while recording', async () => {
		const row = await openWithRows();
		const record = row('Second').getByLabelText('Record a new key combination');
		(record.element() as HTMLElement).focus();

		await userEvent.keyboard('{Enter}');
		await userEvent.keyboard('{Alt>}');
		await expect.element(row('Second').getByRole('status')).toBeInTheDocument();
		await userEvent.keyboard('p{/Alt}');

		await expect.element(record).toHaveFocus();
	});
});
