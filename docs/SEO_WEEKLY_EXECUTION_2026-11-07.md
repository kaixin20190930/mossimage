# SEO weekly execution — November 7, 2026

## GSC baseline

Latest complete Search Console data available on November 7 still ends on November 4. The report covers October 20 through November 4 and shows 122 clicks, 4,169 impressions, 2.9% CTR, and average position 7.8.

| Page | Clicks | Impressions | CTR | This release |
| --- | ---: | ---: | ---: | --- |
| `/guide/prompt/` | 35 | 762 | 4.6% | Frozen except for one contextual link to the non-brand landing page |
| `/comfyui/mossimagehfloader/` | 26 | 143 | 18.2% | Frozen |
| `/guide/local-deploy/` | 6 | 287 | 2.1% | Search snippet and first decision block revised |
| `/workflows/` | 4 | 163 | 2.5% | Two-download selector added |
| `/comfyui/` | 3 | 195 | 1.5% | Replaced generic article with a dedicated decision hub |
| `/text-in-image-generator/` | 0 | 11 | 0% | Above-the-fold generator CTA and three contextual links added |

The legacy `/guide/base-vs-sft/` redirect, `/comfyui/mossimagehfloader/`, and HTTP-to-HTTPS behavior were intentionally not changed. The current repository and exported site contain no `http://mossimage.run` business links; the sitemap and canonicals remain HTTPS.

## Implemented scope

- `/guide/local-deploy/`: Title and description now match install intent. The first section accurately distinguishes separate native model components from a complete Diffusers directory and avoids universal VRAM claims.
- `/comfyui/`: A dedicated static page now routes users to native setup, MOSSImageHFLoader help, matching downloads, and settings without duplicating the full installation guide.
- `/workflows/`: The first content block names the only two downloadable files, their loaders, and their checkpoints.
- `/text-in-image-generator/`: A direct studio CTA appears before the examples. Contextual links now come from the homepage, Chinese text guide, and prompt guide.
- Sitemap content dates and visible/structured modification dates were advanced to November 7 for materially changed pages.

## Validation completed

- All 40 automated tests pass.
- Web and Worker TypeScript checks pass.
- Next.js static export succeeds for all 55 generated pages.
- The content-date consistency check and `git diff --check` pass.
- Exported HTML has the expected Title, description, canonical, H1, update dates, and contextual links.
- Exported files contain no `http://mossimage.run` reference.
- Desktop and 390 × 844 mobile checks confirm the ComfyUI decision table follows the introduction and the text-in-image CTA is visible above the examples.

## Measurement rules

Freeze the changed search copy for at least 14 days. Compare complete post-release data instead of mixing pre-release days into the evaluation window.

- Local Deploy: evaluate after at least 200 new impressions; target 3.2–3.5% CTR or a 50% relative lift.
- ComfyUI: evaluate after at least 150 new impressions; target 2.5–3.0% CTR.
- Workflows: evaluate after at least 150 new HTTPS impressions; target at least 3.5% CTR.
- Text-in-image: use 30–50 impressions after 14 days as initial traction and 100 as a 28-day goal.
- Legacy Base/SFT and HTTP URLs: judge the direction of new seven-day impressions, not whether the rolling 28-day history instantly reaches zero.

Do not purchase backlinks during this measurement window. Reconsider only after the non-brand page reaches 100–200 impressions and its target queries stabilize between positions 6 and 15.

## November 19 follow-up release

The November 4–10 (72 clicks / 1,880 impressions) and November 11–17 (46 / 1,620) comparisons are user-supplied, not independently re-fetched in this release. Average positions and a single SERP snapshot do not establish the cause of the decline. The requested “301 not done” claim was contradicted by production: `/guide/base-vs-sft/` already permanently redirects (308) to `/compare/base-vs-sft/`. Preserve that existing consolidation and its internal links rather than reverse it.

Implemented scope:

- Keep the prompt title and builder; add focused revision tips and an official-enhancer explanation. Add contextual, varied-anchor backlinks from settings, turbo, examples, and presets. Do not create redundant near-identical H2 sections just to repeat keywords.
- Permanently redirect the JSON blog article, with and without trailing slash, to `/guide/json-layout/` using 301 and preserving query strings. Retain product and bilingual copyable examples on the destination. Point discovery links directly to the guide and remove the old article from sitemap. Keep `/json-layout/` a visual bbox editor.
- Add original-versus-HQ selection and exact v5 format/folder/conditioning mapping to the edit guide. Follow the current model-card recommendation, not a larger version number; do not claim measured quality superiority.
- Publish `/guide/prompt-enhancer/` and `/guide/lora-training/`, with source links, guide-index entries, sitemap entries, and contextual discovery links. The rewrite example is explicitly illustrative; no image generation or training benchmark is claimed. Explain cached/offloaded 6 GB training, architecture-specific precision, and untested Arc support.
- No generator, billing, provider, training service, new client interaction, 2K page, or portrait page changes. Turbo recipes and Base/SFT destination remain unchanged.
- Build prerequisite: patch Next.js 16.4.2 to 16.4.5 for GHSA-mfr8-8qww-v76h and GHSA-vc7v-qv4w-wrv8. The project does not use the affected cache APIs and deploys static assets, but its build security check blocks the old dependency. No framework-major upgrade or cache redesign.

Observation plan (GSC report dates, not converted Beijing calendar days): freeze the content until one complete post-release week exists. Use November 20–26 as the first full seven-day window; review on November 29 Beijing time, only if complete data through November 26 is available. If not, defer the comparison. Compare November 13–19 for the adjacent baseline, explicitly marking the release day as mixed; retain November 11–17 only as historical context, not the adjacent control.

| Metric | Scope and decision rule |
| --- | --- |
| Prompt clicks | Exact `/guide/prompt/` page filter, all queries; aspirational seven-day target ≥30. Also show impressions, CTR and impression-weighted query positions for the three specified guide variants. |
| JSON family | Fixed case-insensitive query filter `json.*(bbox|layout)|(bbox|layout).*json`; page breakdown across former blog, guide, and tool. Target ≥100 guide impressions per complete week, but do not add page-impressions and call them unique searches. Tool-intent impressions remain valid on `/json-layout/`; they need not migrate. |
| Edit traction | Exact `/moss-image-edit/`, first post-release click, impressions and query breakdown. Zero clicks with very few impressions is inconclusive. |
| New-page discovery | Each new URL separately: impressions and first impression date; if none, inspect index status, last crawl, selected canonical and internal discovery before suggesting another content change. |

Treat all numbers as targets, not promised outcomes. Historical redirected-URL impressions need not instantly vanish. This release does not create or change a scheduled automation; the dates above are the measurement protocol, not a claim that a reminder was scheduled.

## November 22 control-LoRA follow-up

### Verified scope and corrections

The supplied November 11–19 GSC figures (58 clicks / 1,960 impressions; loader page 2 clicks; troubleshooting 5 clicks; edit no clicks) are reference data from the user, not a fresh authenticated GSC read. Nine-day totals must not be described as seven-day baselines. Query positions and a small two-day sample do not establish why clicks changed.

Production checks on November 22 Beijing time found `/guide/control-lora/` returning 404 and `/guide/base-vs-sft/` already returning a permanent 308 to `/compare/base-vs-sft/`. Retain that destination and existing links; there is no outstanding Base/SFT redirect implementation, and no reason to change 308 to 301 for appearance.

Implemented content scope:

- Three setup pages distinguish official native text-to-image templates (0.42.0+) from Image Edit / Color-Depth templates (0.43.0+). Do not present these as a universal HFLoader plugin minimum. Loader search copy emphasizes install, folders, and fixes without changing its actual loading behavior.
- Publish the only new page, `/guide/control-lora/`, covering all seven thedeoxen repositories, map appearance and preprocessors, exact filenames/folders, SFT components, both ai-toolkit encode branches, and the authors' 30-step / CFG 4 / Euler-simple recipe. Approximate 5.4 GB and 7.3 GB download sizes were checked using the Comfy-Org tree API; they are not VRAM measurements. Distinguish the official MoGe/color-depth workflow from community edit-conditioning adapters.
- Add five short troubleshooting sections: saved-image blur versus previews, valid resolution, checkpoint-specific CFG, matching sampler/scheduler, and inspecting prompt expansion. Failure symptoms suggest checks; they do not identify a unique cause without logs.
- Explain control-as-edit conditioning on the edit page without conflating ai-toolkit and chinoll formats. Add contextual links from ComfyUI, Turbo, training, and Edit, plus guide-directory and sitemap discovery. Training anchor says “control LoRA workflows,” not “train your own control LoRA,” because the destination does not teach a verified training recipe.
- Do not publish a guaranteed 12 GB requirement, universal INT8/Turbo incompatibility, or an unsupported two-control strength-0.6 recipe. No inference benchmark is claimed. No prompt-page, provider, billing, generator behavior, or Base/SFT redirect changes.

Primary references checked November 22: the seven `https://huggingface.co/thedeoxen/MOSS-Image-<map>-control-lora` model cards; `https://docs.comfy.org/tutorials/image/moss-image/moss-image`; OpenMOSS `USERGUIDE.md`; Comfy-Org model-file tree.

Minimal validation: 11 content tests passed; web/Worker type checks passed; static export generated 60 pages. Exported HTML checks cover the new page's self-canonical, single H1, seven repository links, valid JSON-LD, contextual discovery links, setup version text, five troubleshooting sections, and sitemap inclusion. No GPU generation, provider requests, or training tests were run. React review kept the changes in static server-rendered content with no new client dependencies or state. Policy dates remain unchanged: adding a guide-directory card in the shared catch-all source does not constitute a privacy/terms content update.

### Observation protocol (not a new scheduled automation)

Preserve the existing November 29 review and its four November 19-release metrics. This follow-up does not silently replace that automation. Mark November 22 as an additional edit/training/Turbo release in that review; changes inside the November 20–26 window prevent clean attribution to the earlier release alone.

Additional release boundary: the November 24 targeted follow-up below changes Control, troubleshooting, Settings search description and SD3 content. Both scheduled reviews must annotate this date; their fixed windows remain unchanged, but are mixed-release observations rather than isolated experiments.

For this follow-up, use complete GSC report dates November 23–29, compared with November 15–21. Read on or after December 2 Beijing time only when final data through November 29 is available; otherwise defer. Use the same property, Web search, country/device scope, exact canonical page URLs, and final-data status in both windows. Retain the supplied nine-day figures only as context. Record latest final date and sync timestamp; missing data is unavailable, not zero.

| Requested metric | Seven-day read and target |
| --- | --- |
| Loader clicks | Exact `/comfyui/mossimagehfloader/` page, all queries; target ≥4. Report `mossimagehfloader` query separately, not added to page clicks. |
| Control discovery | Exact `/guide/control-lora/`: ≥1 impression, first impression date, queries, clicks. If none, inspect index verdict/coverage, last crawl and Google-selected canonical before changing content. |
| Troubleshooting clicks | Exact `/troubleshooting/`, all queries; target ≥8, alongside impressions, CTR and average position. |
| Edit traction | Exact `/moss-image-edit/`, first click and its date; show impressions and query breakdown. Low exposure with zero clicks is inconclusive, not proof of technical failure. |

These are review targets, not promised ranking or traffic outcomes. No automatic request-indexing, code edits, or deployment is authorized by this read-only observation protocol. Keep normal or incomplete-data observations quiet; notify only for a technical anomaly or required access/user action.

## November 24 targeted follow-up

The user's latest request authorizes a narrow content follow-up to the earlier freeze, not ongoing development. On completion, resume the freeze. Pricing, upgrade UI, provider behavior and billing remain out of scope. The proposed monetization gate remains a full seven-day cohort with at least 30 successful users and at least 60% request-level success; neither a rolling 30-day visitor count nor resolved-only success establishes that gate.

### Evidence and corrections

- Authenticated analytics and the existing read-only summary endpoint were read on November 24. Successful GSC sync: `2026-11-24T02:17:40.744Z` (10:17 Beijing), latest final report date November 21. The user's November 11–22 query/page figures have not been independently re-fetched as final-data totals; do not label them independently verified or use missing November 22 as zero.
- Latest URL Inspection snapshot: Control is `NEUTRAL / Discovered - currently not indexed`, with no last-crawl or Google-selected canonical field. This is discovery without a recorded crawl, not evidence of a crawl rejecting its headings. The new page was published November 22; available final data predates that release. Zero impressions therefore cannot diagnose missing keywords.
- Among the 48 inspected URLs, four currently show that coverage state: `/guide/control-lora/`, `/guide/lora-training/`, `/guide/prompt-enhancer/`, `/image-editing-early-access/`. This is not a claim that those are the only unindexed URLs in the whole GSC property. Sitemap errors/warnings are zero; last download `2026-11-22T16:44:15.909Z` (November 23 00:44 Beijing).
- Production `/guide/base-vs-sft/` remains a permanent **308**, not a newly implemented 301. No legacy destination was found in app/components/lib/public links; Turbo's stripe-fix link already targets compare. Preserve it. The supplied 124/129 summed filter impressions are not 100% coverage, and overlapping query filters are not a deduplicated family total.
- Control already has contextual inbound links from ComfyUI, Turbo, Edit and training, plus its guide card and sitemap entry. Prompt already links to JSON, Turbo and Settings and has a system-prompt section and real prompt examples. Do not duplicate these or replace useful varied anchors merely to repeat an exact string.
- One click in 77 impressions, or zero in eight, cannot establish intent mismatch. Unequal nested date windows do not establish an improvement or decline caused by a release. Neither H3s nor internal links promise a two-position gain or doubled traffic.

### Implemented narrow scope

1. Keep the seven-map navigation table and add four useful H3 explanations (pose, canny, depth, segmentation), with exact weight names, folder, SFT scope, preprocessor checks and common pitfalls. Move fragment targets to those details and keep IDs unique. No guaranteed 12 GB VRAM claim or word-repetition quota.
2. Add one troubleshooting section separating queue/load, encode, sample and decode delays. Explain why quantization may save memory without speeding a particular runtime, and avoid invented timing benchmarks. Preserve the existing title and blur sections.
3. Change Settings description only for search copy, preserving the title and parameter tables. Qualify CFG 3 / Shift 5 / 50 steps / Euler / sgm_uniform as the HF-directory baseline, not universal native/Turbo defaults. Synchronize visible/schema/sitemap content dates.
4. Add an SD3 comparison H2 explaining distinct model families/pipelines and model-card license labels, linking the original publishers. Do not invent a pretraining lineage or imply adapters are interchangeable. Model cards checked November 24.

Keep the November 29 and December 2 schedules and their fixed metrics unchanged. The user's additional targets (Control >=10 weekly impressions, comparison second click, troubleshooting >=3 weekly clicks and CTR >=2.5%, one prompt-guide variant in top5) are secondary observations, not replacements for the previously agreed targets (including troubleshooting >=8). A query family impression target needs a fixed filter and complete query/page data. Report first observable exposure separately from the >=10 threshold, label small samples inconclusive, and never treat discovery without a crawl as proof of a content defect. No new automation is created by this follow-up.

Validation: 12 content tests and both TypeScript checks passed; the static build generated 60 pages. Changes remain static content, with stable map keys and unique fragment targets; the three map types without new H3 detail retain their existing fragments. No new client dependency, runtime feature, GPU test, paid generation, pricing/upgrade copy, or refund action was introduced.
