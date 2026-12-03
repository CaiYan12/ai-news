# Reader experience checks

Run `pnpm install --frozen-lockfile`, `pnpm check`, and `pnpm build` first. `pnpm test:experience` exercises the production browser interface at desktop and narrow widths; `pnpm test:motion` records route state, animation events, browser errors and Chromium screencast frames for normal, reduced-motion and unsupported View Transitions paths. Both use the bundled feed and a controlled substitute for remote images. They do not test the availability or appearance of remote media.

`pnpm test:visual` records the eight current styles (`folio`, `y2k`, `pop`, `newsprint90s`, `synthwave`, `nocturne`, `editorial`, `wabi`), both registered variants per style, two color schemes, and list/detail views at 1280×900 and 390×844 (64 rendered views). The current mode checks visible list and issue anchors, overview jumps that land below the sticky header, outbound source links in the article body, decoded bundled-substitute images, narrow-page overflow, reduced-motion decorations, browser errors and per-view layout/image metrics. It runs against the current production build with no historical target. Historical five-style comparison remains separate and uses its original five styles (`card`, `y2k`, `pop`, `newsprint90s`, `dreamcore`); it only accepts a pair: `AI_NEWS_OLD_DIST` must point to an old site dist containing `ai-news/` and `AI_NEWS_PRE_THEME_DIST` must point to an independent AI News web dist built from pre-theme commit `616762f47cdda11a82e03142462564db462846b9`. The new themed build is never used as the historical comparison target.

`pnpm test:juya-folio` also exercises keyboard navigation, unresolved overview titles, source links in new tabs, late-loading images above the jump target, and a single browser Back after multiple jumps.

`pnpm test:calendar-dates` runs the pure date logic of the reading-page issue calendar under Node's test runner: Juya-labelled issue dates, the device-local today, the Monday-first month grid with padded weeks, the month range shared by the device month and the collected issues, the five date-cell states, and the range and clamping when the device date is still in the previous month while the next month's issues are already collected. It needs no browser or build.

`pnpm test:widget-state` runs the pure open/close logic of the floating widget under Node's test runner: the saved wide preference with its first-read default, the unmeasured first paint that stays collapsed, the narrow layout that only reads the temporary expansion, the button that writes the preference on a wide page but only the temporary state on a narrow one, and the outside click, issue switch, zoom and window resize that must never rewrite the wide preference. It needs no browser or build.

`pnpm test:reading-history` runs the reading records' place in browser history under Node's test runner: the subscription page at depth 0, one level per issue opened in the app, the key that keeps the same issue apart on two history levels, the steps back to the subscription page, the missing marker on a direct link that must not guess where the subscription page is, and the malformed `history.state` values that fall back to no marker. `pnpm test:reader-position` runs the reading-position journal the same way: an issue opened from the list or the calendar starts at the article top while the same issue's earlier record keeps its position, browser Back restores the position the reader left, a missing record lands at the top, a direct page load leaves the scroll untouched, and one-off open intentions never leak into a differently-directed navigation. Both need no browser or build.

`pnpm test:calendar-widget` loads the production reading page in Chromium with a controlled feed, a fixed clock and `Asia/Shanghai`. It checks the floating widget below the double sticky header, the default open/collapsed decision from the right gutter, the same top-right anchor for the card and the three-dot capsule, the device-month calendar, weekday columns, padded weeks, every date-cell state and its computed colours, issue switching from the article top, and the generic appearance in both colour schemes and with a customised Juya style. The T2 month-browsing checks page forward and back one arrow click at a time and verify that an empty middle month still renders its full grid with both arrows, that the first and last months disable the matching arrow, that the title is not clickable, and that the arrows share the title's row. They also verify that paging keeps the article scroll position and the card's top-right anchor even when a six-week month changes the card height, that the browsed month survives collapsing the card and switching issues from the calendar, and that a new reading from the subscription page or a reload returns to the device month. With controlled clocks and `Asia/Shanghai` / `America/Los_Angeles`, the same test covers a device date still in the previous month, an issue dated tomorrow locally being opened, and a device month later than every collected issue. The widget test also verifies the frame reuses the zoom control's card, border and shadow, and that the widget keeps its own size when the body is zoomed. The T3 checks cover a 390px page and a zoomed body: the three-dot entry by default, the reading toolbar and body staying operable, no horizontal overflow, and the temporary expansion collapsed by the collapse button, by a click outside the card and by a successful issue switch. They verify the saved wide preference across issue switches and a real reload, that zooming or narrowing the window never rewrites it, and that returning to a wide window restores it. Open and close share one top-right anchor and the reader's 160ms `--ease-out` rhythm; with reduced motion the global rule turns the transition off, the card no longer scales, and the body neither scrolls nor moves. The same checks cover the icon, month-title, weekday and date-digit centring at 1280px, 390px and after zooming the body. The T4 checks read into the middle of an issue, switch to another month's issue from the calendar and verify the new issue starts at the top, then use browser Back to return to the previous issue at the position the reader left, with the browsed month, the date states and browser Forward intact; the frames sampled across that Back must never show another body position or a collapsed card. They step Back one issue at a time after more than two calendar switches, re-open an issue already in the history and confirm each visit keeps its own position, confirm that selecting the issue being read keeps the body and its position and that the next browser Back still follows the real reading records, and that the reading toolbar's Back returns straight to the subscription page, after which a new reading starts at the device month. A reduced-motion context repeats the cross-issue Back and checks the restored position, the still-open card and the reader column. Screenshots land in `test-results/issue-calendar/`.

The same suite checks the reading-page clock above the calendar. It exercises the device time zone, fractional UTC offsets, a daylight-saving change, and resuming after the floating card or tab becomes visible again. It checks the shared alignment of the clock and calendar, the 32px collapse target on the UTC row and above the scrollable area, the full-width divider and its spacing, the aligned AM/PM and seconds, generic theme inheritance and the static indicator with reduced motion.

## Settings and reader controls

- **Settings review.** For each new control, inspect the existing controls in `SettingsDrawer.tsx` and `ReadingWidgetControls.tsx`. Reuse the matching control or extract the shared rendering and transitions. In the review, name the shared component or identify the interaction the existing component cannot support. For example, the display fields and clock format share `SettingOptionButton` while keeping independent toggles and exclusive selection respectively. Check keyboard behavior for the resulting control.
- **Layout preview.** Before sharing the first preview of a widget layout change, open a reading issue at desktop and narrow widths (390px). Check both widgets enabled, seconds and time zone hidden together, clock only, and calendar only. Verify that the compact clock shares the collapse row, AM/PM stays beside the time with seconds hidden, and removing content closes up the space. Check 10px on each side of the divider and a 14px bottom inset even with only one widget visible. When changing widget settings visibility, verify that switching off a widget collapses its options to zero height, switching off the master collapses both groups, and switching them back on restores saved choices.
- **Motion review.** Trigger both directions of every changed transition in the browser and repeat with reduced motion. For Back to Top, scroll down until the button appears, return to the top by scrolling manually and by clicking the button, then scroll down again after each exit. Confirm that it fades and moves out, cannot receive focus when hidden, and hides immediately with reduced motion. The expanded widget, mini widget, zoom control and Back to Top use a 100ms shadow transition on pointer entry and exit.

After building, run `pnpm test:calendar-widget` for these changes. The existing [Pages CI](../.github/workflows/pages.yml) runs the same suite, which checks settings appearance and keyboard behavior, switch alignment, compact and single-widget spacing, settings collapse, and Back to Top entry and exit.

## Calendar visual acceptance on Windows

For changes to calendar typography or icon alignment, build the checkout under review and run the suite with installed Chrome before signing off. The test uses a separate, headless browser context with a controlled feed.

```powershell
$env:AI_NEWS_CALENDAR_CHROME = '1'
$env:AI_NEWS_EVIDENCE = 'test-results/issue-calendar-chrome'
try {
  pnpm test:calendar-widget
} finally {
  Remove-Item Env:AI_NEWS_CALENDAR_CHROME, Env:AI_NEWS_EVIDENCE
}
```

Inspect `1280-claude-design-dpr-1.75.png` for the filled and outlined date styles. This fixture uses Claude Design and an emulated device pixel ratio of 1.75. The pixel assertion measures visible digits against the centres of their cells. For a reported alignment issue, capture baseline and updated screenshots at the same theme, viewport, browser zoom and device pixel ratio as the report. Check visible digit and icon alignment and keep those screenshots with the browser version and tested commit.

## Theme visual regression

Start with the theme, color scheme and viewport that reproduce the filter bar issue. After building, select cases with `AI_NEWS_CASE`. Separate multiple case IDs with commas.

```powershell
$env:AI_NEWS_CASE = '1280x900-synthwave-light'
pnpm test:visual
Remove-Item Env:AI_NEWS_CASE
```

Compare the pixels in the filter bar's top padding with `.juya-scene` visible and hidden to detect a backdrop painting over the bar. Compare the bottom of the bar with the top of `.juya-root` to detect an external gap below the divider. The visual test checks both.

[Pages CI](../.github/workflows/pages.yml) runs the journey, feed, reading-history and calendar-widget checks. Run the full `pnpm test:visual` suite locally for changes to theme layouts or backgrounds.

## Historical comparison

Build the explicit web baseline in a separate worktree (choose a path that does not already exist):

```powershell
$baseline = 'C:\work\ai-news-pre-theme'
git worktree add $baseline 616762f47cdda11a82e03142462564db462846b9
Push-Location $baseline
pnpm install --frozen-lockfile
pnpm build
Pop-Location
```

Then run the historical pair and pixel comparison from the themed worktree:

```powershell
$env:AI_NEWS_OLD_DIST = 'C:\work\old-site-dist'
$env:AI_NEWS_PRE_THEME_DIST = Join-Path $baseline 'dist'
$env:AI_NEWS_EVIDENCE = 'C:\work\ai-news-historical-evidence'
pnpm test:visual
pnpm exec node tests/compare-matrix.mjs $env:AI_NEWS_EVIDENCE
```

Both comparison commands fail fast unless both distinct dist roots are set. The historical run captures 40 pairs and reports pixel differences, dimensions, text, layout metrics, title and refresh state. It expects the previously approved old-disabled/pre-theme-enabled refresh difference; it does not declare the images pixel-identical. `pnpm test:visual-config` verifies missing-target, identical-target, and missing-compare-input refusals.

`AI_NEWS_EVIDENCE` selects the output directory for each test. These scripts start isolated local servers and browser contexts, use a fixed clock and the same snapshot, and do not use a personal browser profile. `AI_NEWS_MUTATE_FEED=1 pnpm test:experience` deliberately removes one feed item at the external response boundary: the expected ten-item count must fail, demonstrating sensitivity of the count assertion.

`AI_NEWS_HOLD_TRANSITION=1 pnpm test:motion` adds a controlled browser transition timing: delay the first callback, navigate back, release it, and revisit the same detail before the old transition finishes. The visible list and detail are the assertions; trace events and screenshots document the sequence. `AI_NEWS_OLD_DIST` can also be supplied to reproduce the old behavior for comparison.
