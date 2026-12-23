<script lang="ts" module>
	export type PalettePosition =
		| 'top-left'
		| 'top-center'
		| 'top-right'
		| 'bottom-left'
		| 'bottom-center'
		| 'bottom-right'
		| 'none';

	const DEFAULT_TEXTS = {
		shortcutDescription: 'Open shortcut palette',
		tooltipContent: 'Press ?',
		dialogTitle: 'Keyboard Shortcuts',
		descriptionText:
			'Press any key to filter shortcuts containing that key. Matching keys will be highlighted in green.',
		tableHeaders: {
			keys: 'Keys',
			description: 'Description',
			enabled: 'Enabled',
			rebind: 'Rebind'
		},
		toggleLabels: {
			enable: 'Enable shortcut',
			disable: 'Disable shortcut'
		},
		rebindLabels: {
			start: 'Record a new key combination',
			recording: 'Press keys… Esc cancels, ⌫ restores the default',
			recordingChord: 'Press each step… Enter saves, ⌫ undoes, Esc cancels',
			conflict: 'Already used by another shortcut — press a different combination',
			unsupported: 'This key can’t be used — press a different combination'
		},
		emptyState: 'No shortcuts containing'
	};
</script>

<script lang="ts">
	import {
		createHotkeyRecorder,
		type CanonicalModifier,
		type HotkeyConflictOptions,
		type RecorderKeyMode,
		type RecorderRejection
	} from '@tanstack/svelte-hotkeys';
	import Keyboard from '@lucide/svelte/icons/keyboard';
	import Pencil from '@lucide/svelte/icons/pencil';
	import ToggleLeft from '@lucide/svelte/icons/toggle-left';
	import ToggleRight from '@lucide/svelte/icons/toggle-right';
	import CircularProgress from './components/circular-progress.svelte';
	import Kbds from './components/kbds.svelte';
	import * as Dialog from './components/ui/dialog/index.js';
	import * as Kbd from './components/ui/kbd/index.js';
	import * as Table from './components/ui/table/index.js';
	import * as Tooltip from './components/ui/tooltip/index.js';
	import { isStepHeld } from './hotkey-utils.js';
	import {
		heldKeyCodes,
		heldKeyNames,
		incantConfig,
		paletteState,
		pendingChords,
		shortcuts,
		togglePalette,
		SEQUENCE_TIMEOUT_MS,
		type IncantShortcut
	} from './palette.svelte.js';
	import Shortcut from './shortcut.svelte';

	let {
		position = 'bottom-right',
		showToggles = false,
		showRebinding = false,
		revealModifier = 'Alt',
		deriveModifier = 'Control',
		sequenceTimeout = SEQUENCE_TIMEOUT_MS,
		preventDefault = false,
		recordBy = 'auto',
		detectConflicts = true,
		texts = {}
	}: {
		position?: PalettePosition;
		showToggles?: boolean;
		/** Let the user record a replacement combo for any listed shortcut. */
		showRebinding?: boolean;
		/** Modifier the user holds to reveal the outline + badge on every shortcut element. */
		revealModifier?: CanonicalModifier;
		/**
		 * Modifier prefixed to keys derived from element text by `shortcut()` with no `keys`.
		 * `null` derives bare keys, which fire on ordinary typing — rarely what you want.
		 */
		deriveModifier?: CanonicalModifier | null;
		/** App-wide chord step timeout, in ms. */
		sequenceTimeout?: number;
		/** App-wide default for `preventDefault` on every shortcut and chord. */
		preventDefault?: boolean;
		/**
		 * What the rebind recorder captures: `'auto'` writes the combo as you would by hand
		 * (`Alt+S`), `'key'` the character the press produced (`Alt+ß` for macOS Option+S),
		 * `'code'` the physical key (`Alt+[KeyS]`, layout-independent). Defaults to `'auto'`.
		 */
		recordBy?: RecorderKeyMode;
		/**
		 * Reject a recorded combo that's already registered elsewhere in the live registry
		 * (including a sequence-prefix conflict), instead of letting both fire. The row stays
		 * in recording mode and `texts.rebindLabels.conflict` is shown; the previous binding
		 * is untouched. Set `false` to allow it (both fire, TanStack logs a console warning).
		 */
		detectConflicts?: boolean;
		texts?: {
			shortcutDescription?: string;
			tooltipContent?: string;
			dialogTitle?: string;
			descriptionText?: string;
			tableHeaders?: {
				keys?: string;
				description?: string;
				enabled?: string;
				rebind?: string;
			};
			toggleLabels?: {
				enable?: string;
				disable?: string;
			};
			rebindLabels?: {
				start?: string;
				recording?: string;
				recordingChord?: string;
				conflict?: string;
				unsupported?: string;
			};
			emptyState?: string;
		};
	} = $props();

	// `texts` may override any subset, so every level is merged over its defaults.
	const t = $derived({
		...DEFAULT_TEXTS,
		...texts,
		tableHeaders: { ...DEFAULT_TEXTS.tableHeaders, ...texts.tableHeaders },
		toggleLabels: { ...DEFAULT_TEXTS.toggleLabels, ...texts.toggleLabels },
		rebindLabels: { ...DEFAULT_TEXTS.rebindLabels, ...texts.rebindLabels }
	});

	let tooltip_open = $state(false);

	// `deriveModifier` is read once, when an attachment derives its key at mount. Effects run
	// after that, so it has to be written synchronously here or an attachment mounting before
	// this palette would derive against the stale default. Capturing only the initial value is
	// the point here; the effect below keeps it in sync afterwards.
	// svelte-ignore state_referenced_locally
	incantConfig.deriveModifier = deriveModifier;

	// The one place the app-wide defaults are written. Everything else — components and
	// the `shortcut()` attachment alike — reads them back out of `incantConfig`.
	$effect(() => {
		incantConfig.revealModifier = revealModifier;
		incantConfig.deriveModifier = deriveModifier;
		incantConfig.sequenceTimeout = sequenceTimeout;
		incantConfig.preventDefault = preventDefault;
	});

	// Rebinding. The recorder can only be created at component init — hence one for the whole
	// palette, pointed at whichever row is currently recording.
	let recording = $state.raw<IncantShortcut | null>(null);
	// Rejection is surfaced while `recording` stays truthy: `detectConflicts` (and any
	// other rejection reason) leaves the recorder active rather than cancelling it, so the
	// row keeps listening — the message just needs to be shown alongside it.
	let rejection = $state<RecorderRejection | null>(null);
	// The row being recorded, kept until the recorded keys are up again: until then they must
	// not filter the table, and the row's button takes the focus back once it is re-created.
	let settling = $state.raw<string | null>(null);

	function stopRecording() {
		recording = null;
		rejection = null;
	}

	// A row must not conflict with *itself* — recording the combo it already listens for
	// would otherwise be flagged the moment `detectConflicts` sees its own live
	// registration. Excluding by declared combo (rather than registration id) survives the
	// re-registration a successful rebind causes, matching how `rebind`/`isRebound` are
	// keyed elsewhere in this file.
	const conflictOptions = $derived<HotkeyConflictOptions | false>(
		detectConflicts && recording
			? {
					includeDisabled: true,
					exclude: (reg) => reg.options.meta?.declared === recording?.declared
				}
			: false
	);

	// Passing a getter (rather than a plain options object) keeps the options reactive:
	// the adapter re-runs `setOptions` in its own `$effect` whenever the getter's
	// dependencies change, so the recorder never needs to be recreated for a prop change.
	const recorder = createHotkeyRecorder(() => ({
		ignoreInputs: false,
		maxSteps: recording?.isChord ? Infinity : 1,
		recordBy,
		detectConflicts: conflictOptions,
		onRecord: (hotkey) => {
			recording?.rebind(typeof hotkey === 'string' ? [hotkey] : hotkey);
			stopRecording();
		},
		onCancel: stopRecording,
		onClear: () => {
			recording?.rebind([]);
			stopRecording();
		},
		onReject: (next) => (rejection = next)
	}));

	function startRecording(item: IncantShortcut) {
		// Another row may still be recording; its `onCancel` resets `recording`.
		recorder.cancelRecording();
		recording = item;
		settling = item.declared;
		recorder.startRecording();
	}

	// The recorder listens globally: left running, it would swallow the next key the user
	// types on the page and bind it.
	$effect(() => {
		if (!paletteState.open) recorder.cancelRecording();
	});

	$effect(() => {
		if (!recording && heldKeyNames().length === 0) settling = null;
	});

	/** Registration `meta.description` of the shortcut a rejected candidate collides with. */
	function conflictDescription(current: RecorderRejection | null): string | undefined {
		return current?.conflicts?.[0]?.registration.options.meta?.description;
	}

	// Keys that open, close or operate the dialog never filter it: removing the row of the
	// focused button would drop the focus before the key reaches that button.
	const OPERATING_KEYS = ['?', '/', 'space', 'enter', 'escape'];
	const SCROLL_KEYS = ['arrowup', 'arrowdown', 'pageup', 'pagedown', 'home', 'end'];

	let focused_row = $state<string | null>(null);

	const filtered_shortcuts = $derived.by(() => {
		const all = shortcuts.current;
		const pressed = heldKeyNames()
			.map((key) => key.toLowerCase())
			.filter((key) => !OPERATING_KEYS.includes(key));
		if (pressed.length === 0 || pressed.includes('tab') || settling) return all;

		const codes = heldKeyCodes();
		const matching = all.filter(
			(item) =>
				item.steps.some((step) => isStepHeld(step, pressed, codes)) ||
				// Shift may be the start of Shift+Tab, which has to start from the focused row.
				(pressed.join() === 'shift' && item.id === focused_row)
		);
		// Scroll keys filter only when a shortcut uses them; otherwise they scroll the dialog.
		if (matching.length === 0 && pressed.every((key) => SCROLL_KEYS.includes(key))) return all;
		return matching;
	});

	// The manager drops a chord from `pendingChords()` once it completes or times out; the
	// clock only animates the ring in between.
	let now = $state(Date.now());

	$effect(() => {
		if (pendingChords().length === 0) return;

		let frame = requestAnimationFrame(function tick() {
			now = Date.now();
			frame = requestAnimationFrame(tick);
		});

		return () => cancelAnimationFrame(frame);
	});

	const chordDisplays = $derived(
		pendingChords().map((reg) => ({
			id: reg.id,
			completedSteps: reg.hotkey.slice(0, reg.matchedStepCount),
			progress: Math.max(
				0,
				1 - (now - reg.partialMatchLastKeyTime) / (reg.options.timeout ?? SEQUENCE_TIMEOUT_MS)
			)
		}))
	);

	const POSITION_STYLES: Record<PalettePosition, string> = {
		'top-left': 'left: 1rem; top: 1rem;',
		'top-center': 'left: 50%; top: 1rem; transform: translateX(-50%);',
		'top-right': 'right: 1rem; top: 1rem;',
		'bottom-left': 'left: 1rem; bottom: 1rem;',
		'bottom-center': 'left: 50%; bottom: 1rem; transform: translateX(-50%);',
		'bottom-right': 'right: 1rem; bottom: 1rem;',
		none: 'display: none;'
	};

	const positionStyles = $derived(POSITION_STYLES[position]);
</script>

<!-- An object, because `'Shift+?'` is not a valid hotkey string. The combo is part of the
     public contract: a saved `rebind('Shift+?', …)` has to keep finding this shortcut. -->
<Shortcut
	keys={{ key: '?', shift: true }}
	description={t.shortcutDescription}
	action={togglePalette}
/>

<Tooltip.Provider delayDuration={0}>
	<Tooltip.Root bind:open={tooltip_open}>
		<Tooltip.Trigger onclick={togglePalette}>
			{#snippet child({ props })}
				<button
					{...props}
					style={positionStyles}
					class={['incant-palette-trigger']}
					aria-label={t.shortcutDescription}
				>
					<Keyboard />
				</button>
			{/snippet}
		</Tooltip.Trigger>
		<Tooltip.Content>
			{t.tooltipContent}
			<Kbd.Root>?</Kbd.Root>
		</Tooltip.Content>
	</Tooltip.Root>
</Tooltip.Provider>

<Dialog.Root bind:open={paletteState.open}>
	<Dialog.Content portalProps={{ disabled: true }}>
		<Dialog.Header>
			<Dialog.Title>{t.dialogTitle}</Dialog.Title>
			<Dialog.Description class="incant-palette-description">
				{t.descriptionText}
			</Dialog.Description>
		</Dialog.Header>
		<div class="incant-palette-table">
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>{t.tableHeaders.keys}</Table.Head>
						<Table.Head>{t.tableHeaders.description}</Table.Head>
						{#if showToggles}
							<Table.Head class="incant-palette-cell-actions">{t.tableHeaders.enabled}</Table.Head>
						{/if}
						{#if showRebinding}
							<Table.Head class="incant-palette-cell-actions">{t.tableHeaders.rebind}</Table.Head>
						{/if}
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each filtered_shortcuts as item (item.id)}
						<Table.Row
							onfocusin={() => (focused_row = item.id)}
							onfocusout={() => (focused_row = null)}
						>
							<Table.Cell class="incant-palette-cell-keys">
								<Kbds keys={item.steps} isChord={item.isChord} />
							</Table.Cell>
							<Table.Cell>{item.description}</Table.Cell>
							{#if showToggles}
								<Table.Cell class="incant-palette-cell-actions">
									<button
										type="button"
										class="incant-palette-toggle"
										onclick={() => item.toggle()}
										aria-label={item.enabled ? t.toggleLabels.disable : t.toggleLabels.enable}
										tabindex="0"
									>
										{#if item.enabled}
											<ToggleRight class="incant-palette-toggle-icon enabled" />
										{:else}
											<ToggleLeft class="incant-palette-toggle-icon disabled" />
										{/if}
									</button>
								</Table.Cell>
							{/if}
							{#if showRebinding}
								<Table.Cell class="incant-palette-cell-actions">
									{#if recording?.declared === item.declared}
										<span class="incant-palette-recording" role="status">
											{#if item.isChord}
												<Kbds keys={recorder.steps} isChord={true} />
												{t.rebindLabels.recordingChord}
											{:else}
												{t.rebindLabels.recording}
											{/if}
										</span>
										{#if rejection}
											<span class="incant-palette-rebind-conflict" role="alert">
												{#if rejection.reason === 'conflict'}
													{t.rebindLabels.conflict}
													{#if conflictDescription(rejection)}
														({conflictDescription(rejection)})
													{/if}
												{:else}
													{t.rebindLabels.unsupported}
												{/if}
											</span>
										{/if}
									{:else}
										<button
											type="button"
											class={['incant-palette-toggle', { 'incant-palette-rebound': item.rebound }]}
											onclick={() => startRecording(item)}
											aria-label={t.rebindLabels.start}
											tabindex="0"
											{@attach (button) => {
												if (settling === item.declared) button.focus();
											}}
										>
											<Pencil class="incant-palette-toggle-icon" />
										</button>
									{/if}
								</Table.Cell>
							{/if}
						</Table.Row>
					{:else}
						<Table.Row>
							<Table.Cell
								colspan={2 + (showToggles ? 1 : 0) + (showRebinding ? 1 : 0)}
								class="incant-palette-empty-state"
							>
								{t.emptyState}
								<Kbds keys={heldKeyNames().map((key) => ({ key }))} />

								.
							</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</div>
	</Dialog.Content>
</Dialog.Root>

{#if chordDisplays.length > 0}
	<div class="incant-chord-displays">
		{#each chordDisplays as chord (chord.id)}
			<div class="incant-chord-display">
				<Kbds keys={chord.completedSteps} isChord={true} />
				<span class="incant-chord-display-arrow">→</span>
				<div class="incant-chord-display-next">
					<div class="incant-chord-display-progress">
						<CircularProgress progress={chord.progress} />
					</div>
				</div>
			</div>
		{/each}
	</div>
{/if}

<style>
	/* Zero specificity, so a `:root` rule of the host app wins whichever stylesheet loads last. */
	:global(:where(:root)) {
		--incant-colors-primary: oklch(0.205 0 0);
		--incant-colors-primary-foreground: oklch(0.985 0 0);
		--incant-colors-ring: oklch(0.708 0 0);
		--incant-colors-accent: oklch(0.97 0 0);
		--incant-colors-accent-foreground: oklch(0.205 0 0);
		--incant-colors-muted: oklch(0.97 0 0);
		--incant-colors-muted-foreground: oklch(0.556 0 0);
		--incant-colors-border: oklch(0.922 0 0);
		--incant-colors-overlay: hsla(0 0% 0% / 0.8);
		--incant-kbd-bg: #f3f4f6;
		--incant-kbd-color: #6b7280;
		--incant-outline-width: 2px;
		--incant-outline-style: dotted;
		--incant-outline-color: #878787;
		--incant-outline-offset: 2px;
		--incant-spacing-1: 0.25rem;
		--incant-spacing-2: 0.5rem;
		--incant-spacing-3: 0.75rem;
		--incant-spacing-4: 1rem;
		--incant-spacing-6: 1.5rem;
		--incant-font-size-xs: 0.75rem;
		--incant-font-size-sm: 0.875rem;
		--incant-font-size-lg: 1.125rem;
		--incant-radius-sm: 0.25rem;
		--incant-radius-md: 0.375rem;
		--incant-radius-lg: 0.5rem;
		--incant-shadow-xs: 0 1px 2px 0 rgba(0, 0, 0, 0.05);
		--incant-shadow-lg: 0 10px 15px -3px rgba(0, 0, 0, 0.1);
		--incant-z-index-trigger: 40;
		--incant-z-index-chord-display: 1000;
		--incant-z-index-dialog: 50;
		--incant-z-index-overlay: 50;
	}

	/* Palette Trigger Button */
	:global(.incant-palette-trigger) {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
		width: 2.5rem;
		height: 2.5rem;
		border-radius: var(--incant-radius-md, 0.375rem);
		background-color: var(--incant-colors-primary, hsl(240 5.9% 10%));
		color: var(--incant-colors-primary-foreground, hsl(0 0% 98%));
		font-size: var(--incant-font-size-sm, 0.875rem);
		font-weight: 500;
		white-space: nowrap;
		border: none;
		cursor: pointer;
		transition: all 0.2s;
		outline: none;
		box-shadow: var(--incant-shadow-xs, 0 1px 2px 0 rgba(0, 0, 0, 0.05));
		position: fixed;
		z-index: var(--incant-z-index-trigger, 40);
	}

	:global(.incant-palette-trigger:hover) {
		background-color: oklch(from var(--incant-colors-primary) l c h / 0.9);
	}

	:global(.incant-palette-trigger:focus-visible) {
		outline: 2px solid var(--incant-colors-ring, hsl(240 5.9% 10%));
		outline-offset: 2px;
	}

	:global(.incant-palette-trigger:disabled) {
		pointer-events: none;
		opacity: 0.5;
	}

	:global(.incant-palette-trigger svg) {
		pointer-events: none;
		flex-shrink: 0;
		width: 1rem;
		height: 1rem;
	}

	/* Palette Description */
	:global(.incant-palette-description) {
		margin-top: 2rem;
	}

	:global(.incant-palette-table) {
		margin-bottom: 2rem;
		font-size: var(--incant-font-size-sm, 0.875rem);
		color: var(--incant-colors-muted-foreground, hsl(240 3.8% 46.1%));
	}

	@media (max-width: 639.98px) {
		:global(.incant-palette-table) {
			min-width: 0; /* lets the table scroll sideways instead of widening the dialog */
		}
	}

	/* Palette Table Cells */
	:global(.incant-palette-cell-keys) {
		font-weight: 500;
	}

	:global(.incant-palette-cell-actions) {
		text-align: right;
	}

	/* Toggle Button */
	:global(.incant-palette-toggle) {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding: 0.5rem;
		border-radius: var(--incant-radius-md, 0.375rem);
		background-color: transparent;
		border: none;
		cursor: pointer;
		transition: background-color 0.2s;
	}

	:global(.incant-palette-toggle:hover) {
		background-color: var(--incant-colors-accent, hsl(240 4.8% 95.9%));
		color: var(--incant-colors-accent-foreground, hsl(240 5.9% 10%));
	}

	:global(.incant-palette-toggle:focus-visible) {
		outline: 2px solid var(--incant-colors-ring, hsl(240 5.9% 10%));
		outline-offset: 2px;
	}

	:global(.incant-palette-toggle-icon) {
		width: 1.25rem;
		height: 1.25rem;
	}

	:global(.incant-palette-toggle-icon.enabled) {
		color: #10b981; /* green-500 */
	}

	:global(.incant-palette-toggle-icon.disabled) {
		color: var(--incant-colors-muted-foreground, hsl(240 3.8% 46.1%));
	}

	/* Rebinding */
	:global(.incant-palette-rebound) {
		color: #10b981; /* green-500 — this row is no longer on its declared combo */
	}

	/*
	 * The hint wraps rather than forcing the cell wide: it is the widest thing in the
	 * Rebind column, and `nowrap` pushed the whole table past the dialog on narrow
	 * screens (~605px of table in a 358px dialog at 390px wide). `flex-wrap` keeps the
	 * chord `Kbds` intact while the text beside it reflows.
	 */
	:global(.incant-palette-recording) {
		display: inline-flex;
		align-items: center;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: var(--incant-spacing-2, 0.5rem);
		font-size: var(--incant-font-size-xs, 0.75rem);
		color: var(--incant-colors-muted-foreground, hsl(240 3.8% 46.1%));
		white-space: normal;
		text-align: right;
	}

	:global(.incant-palette-rebind-conflict) {
		display: block;
		margin-top: var(--incant-spacing-1, 0.25rem);
		font-size: var(--incant-font-size-xs, 0.75rem);
		color: #ef4444; /* red-500 */
		white-space: normal;
		text-align: right;
	}

	/* Empty State */
	:global(.incant-palette-empty-state) {
		text-align: center;
		padding: 1rem 0;
		font-size: var(--incant-font-size-sm, 0.875rem);
		color: var(--incant-colors-muted-foreground, hsl(240 3.8% 46.1%));
	}

	/* Chord Display — one panel per chord currently mid-match */
	:global(.incant-chord-displays) {
		display: flex;
		flex-direction: column-reverse;
		align-items: flex-start;
		gap: 0.5rem;
		position: fixed;
		left: 1rem;
		bottom: 1rem;
		z-index: var(--incant-z-index-chord-display, 1000);
	}

	:global(.incant-chord-display) {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.5rem;
		border-radius: var(--incant-radius-md, 0.375rem);
		background-color: var(--incant-colors-primary, hsl(240 5.9% 10%));
		color: var(--incant-colors-primary-foreground, hsl(0 0% 98%));
		font-size: var(--incant-font-size-sm, 0.875rem);
		font-weight: 500;
		white-space: nowrap;
		box-shadow: var(--incant-shadow-xs, 0 1px 2px 0 rgba(0, 0, 0, 0.05));
	}

	:global(.incant-chord-display-arrow) {
		font-weight: 500;
	}

	:global(.incant-chord-display-next) {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		position: relative;
		min-width: 1.25rem;
		height: 1.25rem;
	}

	:global(.incant-chord-display-progress) {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 0.85rem;
		opacity: 0.8;
	}
</style>
