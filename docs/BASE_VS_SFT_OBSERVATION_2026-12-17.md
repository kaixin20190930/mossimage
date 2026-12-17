# Base vs SFT — 28-day observation

## Release record

- Page: https://mossimage.run/compare/base-vs-sft/
- Release date: December 17, 2026, Asia/Shanghai. Commit time: 22:48:06 +08:00; this is the commit timestamp, not an exact deployment timestamp.
- Source: `fd0d132992d6baba6138439a8e8ba639eece9d2e`.
- Production Worker version: `6154d89b-fed2-430b-89d5-c5c0dd0ad9a8`.
- Title: `MOSS Image Base vs SFT — Which Model Should You Use?`.
- Description/H1/OG/Twitter aligned with model selection. Use cases and SFT online/Base local CTAs moved earlier. Existing stripe troubleshooting text, section anchors, URL and canonical preserved. Obsolete fal.ai hosting statement replaced with the official MOSS API statement.
- Production build and focused HTML checks passed. Live comparison page, Studio and local-install destinations returned HTTP 200. No generation or payment was performed for acceptance.

## Freeze and review

Keep the current page, other pages, functionality and configuration unchanged during observation. This record and its scheduled review do not authorize new development, deployment or paid testing. The existing PrintableMenu weekly review remains separate and unchanged.

Review after 28 days, January 14, 2027 at 23:00 Asia/Shanghai. GSC final data may arrive later; do not treat absent or preliminary dates as zero. If the full window is not final, report the cutoff and defer the final comparison using the same fixed windows, rather than rolling them forward.

For GSC, use its own reporting dates (Pacific time), exclude the mixed December 17 release date, and compare equal complete windows:

- Before: November 19–December 16, 2026, inclusive (28 days).
- After: December 18, 2026–January 14, 2027, inclusive (28 days).

## User-provided baseline (reference only)

The original export date bounds and filters were not provided. These numbers must not be presented as a verified fixed-window baseline; retrieve both comparison windows with identical filters at review time.

| Query | Impressions | Clicks | Average position |
|---|---:|---:|---:|
| moss image base vs sft | 103 | 0 | 8.50 |
| moss image sft vs base | 94 | 0 | 7.60 |
| moss base vs sft | 86 | 0 | 7.13 |
| moss sft vs base | 92 | 1 | 6.36 |

Total: 375 impressions, 1 click, CTR 0.27%. Do not average the four average positions directly.

## Review definitions and data limits

1. Filter to the canonical comparison page, search type web, and the same country/device/search-appearance scope in both windows. Report the four exact queries above and their combined results. List other Base/SFT variants separately; do not silently change the cluster definition. Paginate available GSC rows and state any query suppression or missing days.
2. Report clicks, impressions, CTR (total clicks / total impressions), average position (GSC aggregate or impression-weighted positions), absolute changes and percentage changes where meaningful. Separate position/device changes from possible snippet effects; this observation is not a controlled experiment.
3. Studio follow-through: inspect existing data for attributable comparison-page visits → Studio visits → generation submissions → confirmed successes, with failures/unresolved separate and deduplicated tasks where available. Never infer task success from submission alone.
4. Current product events contain source buckets `default`, `example`, `quick_start`, `shared`, `manual`, but no comparison-page referral dimension. The SFT CTA uses `/?model=sft#studio`, which is not a unique source tag. Exact comparison-page → Studio → generation attribution is therefore not established. Unless an existing independent data source can prove that link, mark it unavailable. Aggregate Studio activity is background context only, not this page's conversion rate. Do not add tracking or run new generations to fill the gap.
5. Use existing read-only GSC/admin access. If access or data is unavailable, state the blocker and cutoff; do not expose credentials, bypass access controls, or substitute unavailable data with zeros.
6. Deliver one concise before/after table, the Studio attribution status, limitations and a recommendation: keep observing or one narrowly justified next action. Do not implement that next action automatically.
