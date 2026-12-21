# Cloudflare Pages — Random Daily News

Configure a separate Pages preview for Random Daily News with framework None, build command `npm test && npm run build`, and output directory `dist`. Use isolated fixtures, not production credentials or records. The draft middleware currently reads from the existing project's `articles` path and only renders documents explicitly marked published. It never uses URL title/date as truth. That draft data path is **not approved for deployment**; tests mock Firestore.

## Public data cutover: release gate

- Verify the deployed Firebase rules and `publishArticle` callable. Select a sanitized published projection (for example, `publicArticles/{id}`) that contains only approved public title, body, tagline, date and promoted image fields. Unauthenticated Firestore reads are document-level: omitting fields in HTML does not protect originals, draft image options, owner or moderation data in that document. Keep source documents private.
- Keep writes to the public projection server-only. Create or replace the projection after authorized publication; remove it on unpublish or restriction. Verify direct reads deny private source records and public projection writes, even outside Pages. Never use private service-account credentials in client assets.
- Audit and backfill consented, published legacy records while preserving article IDs. Missing or ambiguous status requires review, not a weaker public read. Verify approved hosted images and use a text-only or branded fallback if no public image is suitable.
- Update the Random Daily News homepage to read only the sanitized projection and serve its curated content without requiring JavaScript. Today `js/home.js` still loads cards from the original collection by ID. Stage and verify the homepage and share routes together before restricting the existing path; do not leave a second browser-side route that exposes the source documents.

## Verify in isolated staging before release

- With JavaScript disabled, fetch the canonical, title-only and title/date legacy query variants and the `/article.html` and `/article/` aliases. Verify 200, article body, canonical URL and Open Graph metadata in the initial response. Validate HEAD status/header parity with no body and verify 404 on drafts, removed articles and unknown IDs; simulate a Firestore outage for 503.
- Verify the promoted image returns 200 to anonymous clients with a supported image type and clear parody labeling. Try a fresh synthetic URL in iMessage; old previews can remain cached. Test the report/removal link against a working intake.
- Do not use the current draft against production Firestore or deploy to the production domain. Complete isolated staging, confirm real schema compatibility without widening access, and obtain production approval first.
