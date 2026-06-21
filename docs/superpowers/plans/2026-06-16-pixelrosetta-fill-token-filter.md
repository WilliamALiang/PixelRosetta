# PixelRosetta Fill Token Filter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prevent non-color fills such as CSS gradients and image URLs from being emitted as color design tokens.

**Architecture:** `collectColorTokens()` currently treats every `styles.fills` entry as a color token. This task keeps visual fill preservation unchanged while filtering color token extraction to hex color values only, so gradients and image fills remain layout styles but do not pollute `tokens.colors`.

**Tech Stack:** Node.js ESM, `node:test`, PixelRosetta token extraction, Sketch fixtures.

---

### Task 1: Add RED Tests For Non-Color Fills

**Files:**
- Modify: `tests/tokens.test.js`

- [x] **Step 1: Add Sketch fixture imports and filesystem helpers**

Add imports for `mkdtemp`, `writeFile`, `tmpdir`, `join`, `sketchArchiveWithGradientFill`, and `sketchArchiveWithImageFill`.

- [x] **Step 2: Add gradient-token RED coverage**

Add:

```js
test('exportPageSpec does not emit gradient fills as color tokens', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-token-gradient-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithGradientFill());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });

  assert.equal(
    spec.tokens.colors.some((token) => token.value.includes('gradient(')),
    false
  );
});
```

- [x] **Step 3: Add image-fill-token RED coverage**

Add:

```js
test('exportPageSpec does not emit image fills as color tokens', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-token-image-fill-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithImageFill());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });

  assert.equal(
    spec.tokens.colors.some((token) => token.value.startsWith('url(')),
    false
  );
});
```

- [x] **Step 4: Run RED verification**

Run: `pnpm test`

Expected: the new token tests fail because `collectColorTokens()` currently turns every fill string into a color token.

### Task 2: Filter Color Tokens To Hex Colors

**Files:**
- Modify: `src/core/pipeline.js`
- Modify: `README.md`

- [x] **Step 1: Add a hex color guard**

In `src/core/pipeline.js`, add:

```js
function isColorTokenValue(value) {
  return /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value);
}
```

- [x] **Step 2: Apply the guard in color token extraction**

Update `collectColorTokens()` so it skips any fill where `isColorTokenValue(color)` is false before lowercasing and pushing the token.

- [x] **Step 3: Document token behavior**

In `README.md`, add a note near the design token scope:

```markdown
  Non-color fills such as gradients and image URLs remain layout styles and are
  not emitted as color tokens.
```

- [x] **Step 4: Run GREEN verification**

Run: `pnpm test`

Expected: all tests pass, including the new gradient and image fill token-filter tests.

### Task 3: Final Verification And Plan Update

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-fill-token-filter.md`

- [x] **Step 1: Run syntax checks**

Run:

```bash
node --check src/core/pipeline.js
node --check tests/tokens.test.js
```

Expected: each command exits 0.

- [x] **Step 2: Run full tests**

Run: `pnpm test`

Expected: full test suite exits 0.

- [x] **Step 3: Confirm plan checkboxes are complete**

Run:

```bash
rg -n -- "^- \[ \]" docs/superpowers/plans/2026-06-16-pixelrosetta-fill-token-filter.md
rg -n -- "^- \[ \]" docs/superpowers/plans
```

Expected: no unchecked tasks remain in the new plan; the repository-wide scan should not show unchecked plan items.

- [x] **Step 4: Summarize without commit or push**

Run: `git status --short`

Expected: working tree shows local changes only. Do not commit or push in this session.
