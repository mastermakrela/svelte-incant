import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import { Chord, Shortcut, shortcuts } from '../index.js';
import Fixture from './shortcut-fixture.svelte';

const button = () => page.getByRole('button', { name: 'Bookmark' });

describe('<Shortcut>', () => {
	it('calls the action with the matched keys', async () => {
		const action = vi.fn();
		await render(Shortcut, { keys: 'Control+Y', description: 'Redo', action });

		await userEvent.keyboard('{Control>}y{/Control}');
		expect(action).toHaveBeenCalledExactlyOnceWith(['control', 'y']);
	});

	it('does not fire while its palette row is disabled', async () => {
		const action = vi.fn();
		await render(Shortcut, { keys: 'Control+Y', description: 'Redo', action });
		const row = () => shortcuts.current.find((item) => item.description === 'Redo');

		row()?.toggle();
		await vi.waitFor(() => expect(row()?.enabled).toBe(false));
		await userEvent.keyboard('{Control>}y{/Control}');
		expect(action).not.toHaveBeenCalled();

		row()?.toggle();
	});
});

describe('<Chord>', () => {
	it('runs its action after the last step, and is listed after plain shortcuts', async () => {
		const action = vi.fn();
		const single = vi.fn();
		await render(Chord, { steps: ['Control+Y', 'Q'], description: 'Chord', action });
		await render(Shortcut, { keys: 'Control+Y', description: 'Single', action: single });
		expect(shortcuts.current.map((item) => item.description)).toStrictEqual(['Single', 'Chord']);

		await userEvent.keyboard('{Control>}y{/Control}');
		expect(action).not.toHaveBeenCalled();
		await userEvent.keyboard('q');
		expect(action).toHaveBeenCalledOnce();
		// The chord owns its first step, so the shortcut on the same combo stands down.
		expect(single).not.toHaveBeenCalled();
	});
});

describe('shortcut()', () => {
	afterEach(() => userEvent.keyboard('{/Alt}'));

	it('focuses and clicks the element', async () => {
		const onclick = vi.fn();
		await render(Fixture, { keys: 'Control+Y', onclick });

		await userEvent.keyboard('{Control>}y{/Control}');
		await expect.element(button()).toHaveFocus();
		expect(onclick).toHaveBeenCalledOnce();
	});

	it('only focuses the element with `click: false`', async () => {
		const onclick = vi.fn();
		await render(Fixture, { keys: 'Control+Y', click: false, onclick });

		await userEvent.keyboard('{Control>}y{/Control}');
		await expect.element(button()).toHaveFocus();
		expect(onclick).not.toHaveBeenCalled();
	});

	it('does not type the key into the field it focuses', async () => {
		await render(Fixture, { keys: 'Y', kind: 'input' });

		await userEvent.keyboard('y');
		await expect.element(page.getByRole('textbox')).toHaveFocus();
		await expect.element(page.getByRole('textbox')).toHaveValue('');
	});

	it('shows the hint over an input that moved after it was mounted', async () => {
		const { container } = await render(Fixture, { keys: 'Control+Y', kind: 'input' });
		container.style.paddingTop = '100px';

		await userEvent.keyboard('{Alt>}');

		const input = page.getByRole('textbox').element().getBoundingClientRect();
		await expect.element(page.getByText(/Y$/)).toBeInTheDocument();
		const anchor = container.querySelector('.incant-overlay-component')?.parentElement;
		expect(anchor?.getBoundingClientRect().top).toBeCloseTo(input.top, 0);
	});
});
