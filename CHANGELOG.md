# Changelog

## 0.3.1

- Docs: clarify that `dsh plugin --profile web add ...` installs only into the `web` profile, while DSH Desktop uses its separately managed `desktop` profile and should install, update, and remove the plugin through the **Plugins** page.
- Docs: document the `$env:DSH_PROFILE` check, add a FAQ for a successful CLI install that is not visible after restarting Desktop, add a FAQ for `dsh` not being found, and explain how to add the bundled DSH CLI directory to `PATH`.
- Docs: scope the update and remove commands to the matching profile and clarify the legacy local-package migration.

## 0.3.0

- Packaging: rename the package from the private local name `@local/dsh-plugin-starter` to the public npm package `@ricemaster/dsh-session-cost`, add `publishConfig.access: "public"`, and run the full check before publishing.
- Installation: document and support `dsh plugin --profile web add @ricemaster/dsh-session-cost`; keep local-directory installation as the development workflow.
- Compatibility: update the bundle patch module name, Client factory and Remote contribution identifiers, and the Host plugin ID to the new package name. Keep the plugin row id, CSS/DOM prefixes, storage keys, Remote namespace/service, and `starter_hello` tool name so existing configuration and cached weekly data continue to work.
- Migration: existing local/link installations under `@local/dsh-plugin-starter` must be removed and reinstalled from npm or the local directory.
- Tests/docs: update the README quick start, update/remove commands, configuration examples, and package assertions.

## 0.2.13

- Client: rename the weekly popup section heading from “本周统计” / “Weekly stats” to “本周全局花费” / “Weekly overall spend” to clarify that the daily breakdown covers every session in the current profile. The “本周总花费” / “Weekly total” section is unchanged.
- Docs/tests: update the README usage, FAQ and boundary descriptions and the client assertions to match the new heading.

## 0.2.12

- Plugin listing: rename the visible plugin from “插件脚手架” / “Plugin starter” to “会话费用与本周统计” / “Session cost & weekly stats”; update the README title and package description to match.
- Compatibility: retain the internal package name, plugin row id, CSS/DOM prefixes, and storage keys so existing installations, configuration, and the weekly cost cache continue to work.

## 0.2.11

- Client: replace the embedded color wallet PNG with an inline monochrome outline wallet icon using `currentColor`, a 16px viewBox, 1px regular stroke, and `non-scaling-stroke`, matching the host's “会话统计” / “Token用量” icon language in both the status strip and popup title.
- Tooling: remove the unused `assets/wallet.png` from the package and validation inputs; update tests to assert the inline SVG instead of a base64 image.
- Docs: rewrite the README opening with a quick start, usage guidance, FAQ, privacy notes, update/uninstall steps, and clearer navigation.

## 0.2.10

- Client: add a 0.5px theme-token divider and top spacing above the final “本周总花费” / “Weekly total” row so the total forms its own section.

## 0.2.9

- Host: include the Monday-through-today weekly total (`amount`, `pricedTokens`, `unpricedTokens`) in each weekly snapshot as the sum of the displayed day buckets.
- Client: add a final “本周总花费” / “Weekly total” row below the “本周统计” daily rows, rendered in the emphasized total style without adding a divider.

## 0.2.8

- Client: rename the weekly section title from "本周每日估算（所有会话）" to "本周统计" (English: "Weekly stats").
- Client: remove the final "按配置的 token 价格估算，不是账单" footnote from the popup and the separator line above it; the closed strip keeps its native cost tooltip.

## 0.2.7

- Host: add a cross-session weekly cost aggregator that reuses the `starterCost` sample fold, attributes every usage sample to a Beijing calendar day, includes subagent Sessions, and skips fork-inherited event prefixes so parent spend is not charged twice.
- Host/storage: persist a reconstructable 14-day cache through DSH's built-in `storage-json` backend; load and reconcile on startup, subscribe to live `session/event` updates, debounce writes, flush at turn end, and rebuild when the cost/pricing fingerprint changes.
- Host/Remote: expose the Monday-through-today snapshot through a plain-JavaScript source-mode Remote (`starterCost/week`) without adding Zod, generated artifacts, or a build step.
- Client: turn the closed status strip into a button while preserving its existing icon, labels, colors, typography, and two metrics. Clicking opens a trigger-anchored popup in the body portal: the title row shows the current-session estimate, followed by account total, recharge, bonus, and each day from Monday through today across all Sessions. Escape and outside clicks close it.
- Client: split the account balance into total/recharge/bonus while retaining the original combined balance text for the closed strip; refresh the weekly snapshot when the popup opens and every four seconds while it stays open.
- Tests/docs: add Host aggregation, fork deduplication, cross-midnight replacement, startup buffering, restart idempotency, pricing invalidation, deleted-session/ahead-checkpoint rebuilds, storage-adapter, and source-mode Remote tests; document the new data flow and boundaries.

## 0.2.6

- Client: replace the ancient coin icon with the user-provided wallet PNG, stored at `assets/wallet.png` and embedded in `client.js` as a data URL for direct rendering at 16px.
- Tooling/docs: include the asset in packaging and validation, verify the embedded base64 matches the source PNG, and update icon documentation.

## 0.2.5

- Client: align label, value, and separator colors with the composer conversation statistics (`--dsw-alias-label-tertiary` and `--dsw-alias-separator-primary`), rename the labels to "会话" / "Session" and "余额" / "Balance", and replace the wallet icon with a minimalist ancient round coin with a square hole.
- Docs/tests: update the label references, icon assertions, and color assertions.

## 0.2.4

- Client: remove the capsule background and border from the status strip so it sits transparently in the composer statistics row, and replace the coin icon with a minimalist blue wallet icon with a gold clasp.
- Docs/tests: update the icon assertions and document the transparent status presentation.

## 0.2.3

- Client: remove the approximation sign and bold weight from displayed amounts, and simplify the status icon to a flat gold coin with a dark ¥ glyph.
- Docs/tests: update the icon and typography assertions and document the estimate and regular-weight presentation.

## 0.2.2

- Client: replace the status dot with a colored coin icon representing spending, rename the cost label to "当前会话" / "Current chat", and match the composer statistics and token-usage font size and line height through the same host CSS variables.
- Docs/tests: update the label references and add coverage for the colored icon and host typography variables.

## 0.2.1

- Client: removed the fixed "Plugin starter UI loaded" title and the `starter_hello` tool hint from the composer status strip; it now shows only the estimated conversation cost and account balance.

## 0.2.0

- Host: add the `starterCost` session projection, estimating conversation spend from durable model usage, model route, Beijing peak/off-peak windows, and configurable per-million-token pricing.
- Client: the composer status strip now shows the estimated conversation cost and the signed-in DeepSeek account balance, with loading, signed-out, unpriced, and unavailable states. Labels always stay visible, numeric truncation keeps a full-text tooltip, and balance refreshes on mount, sign-in/reset changes, explicit account refreshes, window focus, and after new model usage while stale responses are ignored.
- Config: add `cost.currency`, `cost.pricing`, `cost.peakMultiplier`, and `cost.holidays` with default CNY/USD DeepSeek price tables and the 2026-2027 weekday holiday schedule.
- Tests/docs: expand the test suite to 13 tests, document the cost projection and balance flow, and update the architecture notes.

## 0.1.0

- Initial dual-face DSH plugin scaffold.
- Host: `starter_hello` agent tool with configurable greeting, signature, target, and timestamp display.
- Client: localized status strip in `conversation.composer.dock`, theme-token styling, original icon.
- Tooling: bundle validation, Node built-in test suite, architecture documentation.
