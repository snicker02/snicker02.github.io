# App previews

Thumbnails for the cards on the index page.

- `auto/` — screenshots taken by `tools/previews.mjs` (run by the **App previews** GitHub Action). Don't edit these by hand; they get replaced.
- `manual/` — your own images. Drop `<AppName>.webp`, `.png` or `.jpg` here (name must match `apps.json`, e.g. `Gnarl-Studio.png`). A manual image always wins and is never overwritten. 4:3 looks best (800×600).
- `index.json` — which image each card uses. Rebuilt by the script; run the Action (or `node tools/previews.mjs __none__`) after adding a manual image.

New apps get a screenshot automatically: the Action runs whenever `apps.json` changes and every Monday, and only shoots apps that don't have a preview yet. To re-shoot: GitHub → Actions → App previews → Run workflow → tick **all**, or type app names.
