# snicker-kit

Shared desktop controls for the snicker02 apps (MIT, Brad Stefanov). Version 0.7.1.

Apps load these two files from the site root, so one commit here changes every app:

```html
<link rel="stylesheet" href="https://snicker02.github.io/snicker-kit.css">
<script src="https://snicker02.github.io/snicker-kit.js"></script>
```

Load them before the app's own scripts; the app then calls `SnickerKit.create({...})` (the comment at the top of `snicker-kit.js` lists every option).

Phones get the existing standard (docked view, tabs under it). Desktop gets the section rail, floating palettes, fade-on-drag, drag-to-change fields, the starred strip, search, the standard top bar and the Export panel.

## Two ways to put an app on it

- **Schema**: the app describes its settings (`sections: [{ id, title, icon, params: [...] }]`). Used by Deigma.
- **Adopt** (for existing apps): `sections: [{ id, title, icon, el: existingPanelElement }]`. The kit turns every range, checkbox, select and color input inside into a kit field that drives the original input, so the app's own code keeps working. Used by Strata and Aperture Bench.

Apps with their own undo, presets or export hand them to the kit through `history`, `presets` / `presetFiles: false`, and `export: { run, source, square, extra }`.

## Changing it

Test every change on the test bench first: **/Deigma/** (not an app; `?kit=local` loads a copy next to its index.html). Bump the version in the header comment and `VERSION`, then commit here. Only add to the API; never rename or remove an option.

## Changelog

- 0.7.1: inside the browser of Facebook, Messenger, Instagram and Threads, which blocks downloads, the kit loads `shared/outside.js`: a bar that opens the app in the visitor's own browser. `?fbtest=android` or `?fbtest=ios` shows it anywhere.
- 0.7.0: **Simple / My setup / Full.** Three setups in the top bar, for apps that pass `opts.levels`: Simple shows a short list the app picks, My setup the visitor's own list (**Add or remove**), Full everything. They only hide and show; no value changes. Apps that don't pass `levels` look and work as before. New: `kit.level`, `kit.setLevel()`, `kit.itemShown()`. This is the version many apps carry in their own `kit/` folder (0.6.0+setups.4), now shared.
- 0.6.0: **pop-out windows.** A new button in each palette's header (↗) moves that section into its own browser window, which can go on another screen. The section's own elements move, so everything keeps working: fields, the app's own controls and lists, rebuilds. Lookups by id or selector on the main page also search the open windows. Theme and text size follow; the window's columns fit its width; the main window's shortcuts work from it. ↗ in the window (or closing it) puts the section back as a palette; closing the section closes its window. Desktop only (phones bring popped sections home). `kit.popOut(id)`.
- 0.5.2: a palette taller than the view scrolls again. Palettes re-fit when their contents grow after opening (lists filled later, a picture loaded), and the scroll height accounts for Text size (it was multiplied by it, so a zoomed palette ran off the bottom).
- 0.5.1: **Text size** (A− / A+ in the rail, 85–175%): scales everything the kit draws (top bar, rail, palettes and the app controls in them, menus, Export, search, strip, phone tabs); the picture is never scaled. **Hide the sections bar**: a button at the left end of the top bar; while hidden, a **Sections** menu there opens palettes and holds Arrange, Close all and text size. Both are remembered per app. The **theme menu** now opens in front of palettes (snicker-ui stops its button's click, so 0.4.10's fix never ran).
- 0.5.0: phone splitter. A bar between the view and the tools (under the view in portrait, beside it in landscape). Drag it to resize, or tap its arrows to snap between tools big / middle (default) / view big, where the tools tuck away and only the tab bar stays. Tapping a tab brings tucked-away tools back to the middle. Double-tap the bar to return to the middle. Remembered per app and per orientation (`<App>.split`). Apps can call `kit.split('tools'|'mid'|'view')`. Desktop is unchanged.
- 0.4.10: narrow windows. The top bar (on desktop too) and the phone tab bar scroll sideways with the mouse wheel or by dragging, and show a shade at an edge with more past it. Search results and the theme menu hang from the page, so the scrolling bar can't clip them.
- 0.4.9: every app shows "Created with help from Claude AI" under the rail's buttons (below Close all). `credit: false` hides it; a string replaces the text.
- 0.4.8: search finds more. Abbreviations match ("var." finds "variation", "prob." finds "probability"); UK and US spellings find each other (colour / color, grey / gray, centre / center); labels, headings and buttons the kit leaves as they are (custom pickers, lists, tables) are searchable and jump to their palette; a section's name brings up an Open row for it. Settings whose own name matches come before ones found through their section's name.
- 0.4.1: the Export panel always has width × height and a preset list (Campfire's). Apps with a fixed shape link width and height, and the presets keep the shape: full / 50% / 2× of the picture, or the long edge.
- 0.4.0: adopt existing panel markup (`el` sections); app history, preset and export hooks; square / full-resolution sizes and extra buttons in the Export panel; search finds adopted fields; one history step per drag; more icons.
- 0.3.0: app-built sections, header rows, app state in Undo / presets.
- 0.2.0: Export panel, Iris gradient field.
- 0.1.0: first version.
