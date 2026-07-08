# PixelRosetta Sketch Plugin

This directory contains a minimal Sketch plugin wrapper for local testing. The
plugin calls `pixelrosetta native-pack` for the current Sketch document and
writes a portable native pack next to the `.sketch` file.

Install from this repository:

```bash
node scripts/install-sketch-plugin.mjs
```

Generate an installable `.sketchplugin` directory bundle without immediately
copying it into Sketch:

```bash
node scripts/package-sketch-plugin.mjs
```

The default bundle is written to `dist/PixelRosettaNativePack.sketchplugin` and
includes a repo-local `pixelrosetta-cli.json` for this machine. To create a
PATH-based package for a machine that already has `pixelrosetta` installed, run:

```bash
node scripts/package-sketch-plugin.mjs --portable
```

Then open Sketch and run:

```text
Plugins -> PixelRosetta -> Export Native Pack
```

The installer writes `pixelrosetta-cli.json` into the installed plugin resources
with the current Node executable and this repository's `src/cli.js` path. A
future packaged release can replace that config with a bundled PixelRosetta CLI
binary, but the plugin command boundary stays the same.
