# Changelog

## [Unreleased]

- breaking: Require version 1 of `@tanstack/hotkeys` and `@tanstack/svelte-hotkeys` — incant uses APIs that 0.x does not have
- breaking: TanStack 1.x key names are case-sensitive and have no aliases (`Escape`, not `esc`), and its types reject `Shift` with a symbol: write `{ key: '?', shift: true }` instead of `'Shift+?'`
- breaking: A chord with `preventDefault` prevents the browser default of every step, not only the last one
- feat: Reject a recorded combo that another shortcut already uses; set `detectConflicts={false}` on `Palette` to allow it again
- feat: Add `recordBy` prop to `Palette` (`'auto'` default) to choose whether rebinding records the written combo, the typed character or the physical key
- feat: Add `conflict` and `unsupported` to the `rebindLabels` texts
- fix: Ship the types of `openPalette`, `closePalette`, `togglePalette`, `paletteState`, `shortcuts`, `rebind` and `IncantShortcut`, which were missing from the published package
- fix: Let a `:root` rule of the host app override the `--incant-*` defaults regardless of stylesheet order
- fix: Stop recording when the palette closes, so the next key press is no longer swallowed and bound
- fix: Operate the palette by keyboard: Enter no longer closes it, Shift+Tab moves back one control, and focus returns to the row after rebinding
- fix: Keep the palette inside small viewports by scrolling the dialog and its table
- fix: Give the palette dialog its own text color, so it stays readable on a dark page
- fix: Show the hold-to-reveal hint at the current position of an `<input>` that moved
- fix: Mark the recording state and rejected combos as live regions for screen readers
- fix: Name the icon-only trigger button for screen readers, and keep the shortcut table out of the dialog description
- fix: Keep the default texts that a partial `texts` prop leaves out
- fix: `Focus` clicks its child once instead of also clicking the wrapper
- fix: Remove the claim that matching keys are highlighted from the default palette text
- docs: Install the peer dependencies explicitly — server-side rendering fails when they are only installed automatically
- chore: Publish only the library, without the demo site and test files
- chore: Add the MIT LICENSE file

## [0.9.1] - 2026-08-17

- fix: Style the vendored dialog, table, tooltip and kbd components through `.incant-*` classes instead of `data-slot` attributes, so they no longer restyle a host app's own shadcn components

## [0.9.0] - 2026-07-27

- breaking: Upgrading from 0.8.0 — the props 0.8.0 renamed are renamed back: `<Shortcut hotkey>`, `<Focus hotkey>` and `shortcut({ hotkey })` are `keys` again, and `<Chord sequence>` is `steps` again. The values stay TanStack hotkey strings (`'Mod+K'`, `['Mod+K', 'B']`), so only the prop names change.
- feat: Delegate the hotkey engine to `@tanstack/svelte-hotkeys`, replacing incant's hand-rolled registry, chord matcher and held-key tracker
- feat: Add `revealModifier` prop to `Palette` (`'Alt'` default) to choose the hold-to-reveal modifier
- feat: Style the hold-to-reveal outline with `--incant-outline-*` custom properties instead of inline styles, so it no longer overrides an author outline
- fix: Chord progress now drains and hides on timeout
- fix: Remove the unbounded module-level attachment cache that let two elements with identical config clobber each other
- perf: Toggling a shortcut updates the registration in place instead of re-registering, so palette rows no longer reorder
- breaking: `@tanstack/hotkeys` and `@tanstack/svelte-hotkeys` are now peer dependencies — install both so your app and incant share one registry
- breaking: Require Svelte `^5.42.0` (the TanStack Svelte adapter uses `createContext`)
- breaking: `shortcuts` is now `{ current: IncantShortcut[] }` in registration order, covering shortcuts and chords, instead of a keyed record
- feat: `keys` on `Shortcut`, `Focus` and `shortcut()` is now TanStack's `RegisterableHotkey`, so valid combos autocomplete and a typo like `keys="Comtrol+S"` is a compile error instead of a shortcut that never fires
- feat: `Chord` accepts `steps={['Mod+K', 'B']}` — a `Hotkey[]` with per-step autocomplete; the `"Mod+K B"` string form still works
- breaking: Remove `chordRegistry`, `chords` and `get_current_progress`; add `IncantShortcut`, `ShortcutConfig`, `CanonicalModifier`, `RawHotkey`, `RegisterableHotkey`, `HotkeySequence` and `SequenceInput`
- breaking: Remove `add_shortcut`, `remove_shortcut`, `toggle_shortcut`, `isShortcutEnabled`, `add_chord`, `remove_chord`, `toggle_chord`, `isChordEnabled`, `getIsMac`, `getKeyLabel` and `keyToSymbol` — register through the components or the `shortcut()` attachment
- breaking: Shortcuts no longer call `preventDefault`/`stopPropagation` by default; opt in per shortcut or app-wide via `preventDefault` on `Palette`
- breaking: A held key fires its shortcut once instead of auto-repeating; release the keys to fire again
- fix: Shortcuts and chords without `Ctrl`/`Meta`/`Alt` no longer fire while typing in an input (a capital letter is `Shift+key`), and the ignore happens before `preventDefault` so the keystroke still types
- breaking: Remove the `HotkeyInput` type; use `RegisterableHotkey` (pass a `RawHotkey` object for hotkeys built at runtime)
- feat: Add `showRebinding` prop to `Palette` — users can record a replacement combo per shortcut (`Esc` cancels, `Backspace` restores the default); overrides are in-memory, keyed by the declared combo
- feat: Export `rebind(declared, steps)` so apps can persist and restore user overrides themselves
- feat: Add app-wide `sequenceTimeout` and `preventDefault` defaults to `Palette`, honoured by components and the `shortcut()` attachment alike
- feat: `shortcut()` derives the hotkey from the element's text (or its `<label>`) when `keys` is omitted; the modifier prefix is configurable via `deriveModifier` on `Palette`
- fix: A shortcut that focuses a text field no longer lets its own triggering keystroke get typed into that field
- docs: Canonicalise every example to checked casing (`Control+S`, not `control+s`)
- breaking: Drop the undocumented `enabled` input on shortcuts and chords; enable/disable is the palette's toggle only

## [0.8.0] - 2026-05-11

### Breaking

- Public API moved from array notation (`keys: ['meta', 'k']`, `steps: [['meta','k'],['b']]`) to TanStack hotkey strings (`hotkey: 'Mod+K'`, `sequence: ['Mod+K', 'B']`). Cross-platform `Mod` automatically resolves to `Cmd` on macOS, `Ctrl` elsewhere.
- `<Shortcut>` prop `keys` → `hotkey`; `<Chord>` prop `steps` → `sequence`; `<Focus>` prop `keys` → `hotkey`; `shortcut({ keys })` attachment input → `shortcut({ hotkey })`.
- `add_shortcut`, `remove_shortcut`, `toggle_shortcut` signatures changed to take the new string form.
- `add_chord`, `remove_chord`, `toggle_chord` similarly.
- `formatShortcut` callback signature changed to `(hotkey, sequence, isMac) => string`.
- Removed exports: `chordRegistry`, `chords`, `get_current_progress`, `shortcuts` proxy, `normalizeKeys`, `slugify`, `isArrayOfArrays`, `slugifyChord`, `normalizeChordSteps`, `ChordRegistry`, `isChordInput`.
- Removed the `incant-focus-disabled` CSS class from `<Focus>` (the dotted outline is already gated by `isShortcutEnabled`).

### Changed

- Internal hotkey engine replaced with `@tanstack/svelte-hotkeys`. Brings native key-state tracking (`getHeldKeys`, `getIsKeyHeld`), built-in `ignoreInputs` typing-element guard, `preventDefault`, `conflictBehavior`, type-safe hotkey strings, and an introspection API (`getHotkeyRegistrations()`).
- Chords now register as TanStack sequences (`createHotkeySequence`); in-flight chord progress is read directly from `SequenceRegistrationView.matchedStepCount` + `partialMatchLastKeyTime`. Progress UI invalidates correctly at timeout, even without a subsequent keystroke.
- `Palette` palette-open shortcut is registered with `RawHotkey` form `{ key: '?', shift: true }` to match `Shift+/`.
- Chord timeout is configurable per-chord (`add_chord({ ..., timeout })`); `<CircularProgress>` reads the actual timeout instead of hardcoding the default.

### Fixed

- Bug: `<CircularProgress>` denominator was hardcoded to `CHORD_TIMEOUT_MS`, breaking the progress ring for chords with custom timeouts.

### Tooling

- Dropped `eslint` / `typescript-eslint` / `eslint-config-prettier` / `@eslint/compat` / `@eslint/js` / `globals` / `prettier-plugin-organize-imports`.
- Added `oxlint` and `oxfmt` (see `.oxlintrc.json`, `.oxfmtrc.json`).
- Scripts: `format`, `lint`, `lint:fix` now use `oxfmt`/`oxlint` + `prettier` for `*.svelte` only.
- Dependencies bumped to current minor versions (svelte 5.55, bits-ui 2.18, tailwindcss 4.3, vite 7.3.3, vitest 4.1, svelte-kit 2.59, playwright 1.60, etc.).

## [0.7.1] - 2026-03-27

- fix: Bind `Dialog.Root` directly to `paletteState.open` instead of a derived copy to keep two-way sync working
- fix: Remove `/` from default palette shortcut keys (keep only `?`) to avoid conflicts
- fix: Add cleanup teardown in `startListening` effect so `isListening` resets on destroy; warn if listeners are started twice

## [0.7.0] - 2026-02-17

- feat: Add `formatShortcut` prop to `Palette` for custom keyboard shortcut display formatting
- feat: Add `preventDefault` prop to `Shortcut` component
- feat: Add `getKeyLabel()` utility for platform-aware key labels (⌘ on Mac, Win on Windows)

## [0.6.1] - 2026-02-03

- fix: Dialog max-width changed to `fit-content` to prevent description overflow
- fix: `Shortcut` and `Chord` components now use `$effect` instead of `onMount` for proper reactivity when props change

## [0.6.0] - 2026-02-03

- feat: Add programmatic palette control with `openPalette()`, `closePalette()`, `togglePalette()` functions and `paletteState` reactive object
- feat: Implement shortcut specificity - more specific shortcuts (e.g., `Shift+F`) now take priority over less specific ones (e.g., `F`)
- feat: Add `preventDefault` option to shortcuts for preventing browser default behavior
- fix: Focus hints now stack vertically when space is narrow
- fix: Modifier keys display first in keyboard hints (e.g., `Ctrl+Shift+F` instead of `F+Ctrl+Shift`)

## [0.5.2] - 2026-02-01

- feat: Add CSS variables for z-index customization (`--incant-z-index-trigger`, `--incant-z-index-chord-display`, `--incant-z-index-dialog`, `--incant-z-index-overlay`)

## [0.5.1] - 2026-02-01

- fix: Disable Dialog.Content portal for `Palette` component so dialog renders inline

## [0.5.0] - 2026-01-19

- feat: Add `Chord` component for sequential keyboard shortcuts (e.g. `Cmd+K`, `B`)

## [0.4.1] - 2026-01-05

- chore: Move docs-only dependencies to devDependencies to reduce package install size
- chore: Remove Tailwind CSS, tailwind-animate, and prettier-tailwind plugin from production dependencies

## [0.4.0] - 2026-01-05

- feat: Preserve shortcuts registration order in palette display
- feat: Add optional `showToggles` prop to `Palette` component
- feat: Add full internationalization support for palette dialog
- feat: Add optional `click` property to `Focus` component and `shortcut()` directive
- feat: Export `getIsMac()` and `keyToSymbol()` utilities
- feat: Dynamic key display adapts to user's operating system
- fix: Make focus and attachment behavior consistent
- fix: Improve element selection logic in `Focus` component
