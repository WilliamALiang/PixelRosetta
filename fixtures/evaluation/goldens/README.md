# PixelRosetta Golden Visual Fixtures

Golden screenshots are optional durable visual baselines for the evaluation
manifest. A fixture opts in by adding `referenceScreenshot` to
`fixtures/evaluation/manifest.json`; the path is relative to
`fixtures/evaluation/`.

## Capture Policy

- Use the manifest viewport: `390x844` CSS pixels.
- Use Playwright Chromium, falling back to a local Chrome channel when the
  bundled browser is unavailable.
- Use `deviceScaleFactor: 1` and wait for local fonts and images before
  capturing.
- Keep PNG files small and focused on one behavior.

## Browser-Unavailable Policy

Some agent environments do not ship Playwright or a compatible Chromium binary.
Those runs must emit deterministic diagnostics such as
`visual.playwrightMissing`, `visual.browserUnavailable`, or
`golden.noReferenceScreenshots`; they must not silently mark a visual baseline as
verified.

## Update Policy

Update a `referenceScreenshot` only after confirming that the Agent Page Spec,
preview output, and generated visual change are intentional. The matching diff
report should include clustered analysis data so future repair planning remains
source-traceable.
