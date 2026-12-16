# PrintableMenu daily specials handoff

PrintableMenu's existing editor now offers a collapsed specials-poster action after digital publishing. Select 1–3 named, available dishes and edit a headline. The handoff includes only restaurant name, headline, selected names and formatted prices. It excludes descriptions, allergen notes, publication IDs and edit keys. English and Spanish editor labels are supported.

The existing MossImage Studio receives the generated prompt through the URL fragment. Menu text is absent from the initial HTTP request and HTTP referrer. The fragment remains in browser history and can be copied with the URL. The source menu stays in the original browser draft. The return link preserves the locale and template without transmitting the draft or edit key.

Studio presets SFT, square, 50 steps, CFG 3 and a fresh seed. It imports the prompt without submitting a generation. Existing preview limits, starter credits, payment, Queue, private R2 storage and downloads apply. The existing analytics source is `shared`; the import's studio_view includes example `printablemenu-specials`.

The first release uses a cream-and-green flat poster design. Outputs still require proofreading. There is no promise of automatic price synchronization in generated images. PrintableMenu's structured menu, PDF and QR workflows remain independent.

## Validation

- Both production builds and MossImage TypeScript checks passed.
- A browser pass followed the sample menu's two selected dishes into Studio and confirmed the full imported prompt and explicit Generate action. It used the local receiver build.
- Targeted checks covered the two applications' fragment round trip, accented/CJK text and currency formatting, selection limits, invalid prices, prompt length, return to a template draft, and rejection of external return destinations.
- No paid image was generated and no Checkout/payment was exercised for this frontend handoff. The official generation backend was accepted separately earlier on December 16.

PrintableMenu changes are in the sibling project `../Menu/src/app.js` and `../Menu/src/menu-poster.js`. That repository has no initial commit or remote, so its existing project files are not included in the MossImage commit.

## Production release

- MossImage source commit `207b93d`, Worker version `8a331e57-7f0d-4790-b786-cf56aedc5957`.
- PrintableMenu Worker version `7a875c59-d548-4309-b739-4de42d17f3e5`.
- Live browser acceptance followed `/?template=classic` → two selected dishes → MossImage. Restaurant name and the $5.50/$4.50 prices were present in the prompt; Generate free preview was enabled. No generation request was submitted.
- Clicking Return to PrintableMenu reopened `/?template=classic#menu-editor` with the Juniper Café draft intact.
- Production config remained generation enabled, payments enabled, provider moss, anonymous limit one.
