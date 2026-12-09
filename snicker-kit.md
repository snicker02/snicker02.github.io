# snicker-kit

Shared desktop controls for the snicker02 apps (MIT, Brad Stefanov). Version 0.3.0.

Apps load these two files from the site root, so one commit here changes every app:

```html
<link rel="stylesheet" href="https://snicker02.github.io/snicker-kit.css">
<script src="https://snicker02.github.io/snicker-kit.js"></script>
```

Load them before the app's own scripts; the app then calls `SnickerKit.create({...})` (see the comment at the top of `snicker-kit.js`).

Phones get the existing standard (docked view, tabs under it). Desktop gets the section rail, floating palettes, fade-on-drag, drag-to-change fields, the starred strip, search, the standard top bar and the Export panel.

## Changing it

Test every change on the test bench first: **/Deigma/** (not an app; `?kit=local` loads a copy next to its index.html). Bump the version in the header comment and `VERSION`, then commit here. Only add to the API; never rename or remove an option.
