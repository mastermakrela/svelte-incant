import { expect, it, onTestFinished } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Palette from '../palette.svelte';

it('lets a :root rule of the host app override the defaults, even when it loads first', async () => {
	const host = document.createElement('style');
	host.textContent = ':root { --incant-colors-primary: rgb(1, 2, 3); }';
	document.head.prepend(host);
	onTestFinished(() => host.remove());

	const palette = await render(Palette);

	await expect
		.element(palette.getByRole('button', { name: 'Open shortcut palette' }))
		.toHaveStyle({ backgroundColor: 'rgb(1, 2, 3)' });
});
