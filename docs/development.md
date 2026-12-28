# Develop and verify

[Back to the quick start](../README.md)

## Local preview

With Node.js 22 or newer, from this repository's root run `npm start` and open [the local playground](http://127.0.0.1:9520/). The prebuilt interface and scanner run without installing dependencies. Stop the server with Ctrl+C. The downloadable HTML and ZIPs work without this step.

## Build and test

Run `npm ci` and `npm run build` to regenerate the static site and five ZIPs. The shared browser UI lives in `app.js` and `app.css`. Tool modules and tests are in `tools/` and `tests/`. The five independent AI instructions live in `skills/`. Update the source files and rebuild before distributing changes.

Run `npm test` for the rules and examples. With the local server running, `npm run review` uses Chrome for desktop and phone checks, accessibility scans, five guided exercises, downloads and offline tests. Set `COGNIZ_OCR_URL` to the loopback address before `npm test` to include a generated image scan. Use `node scripts/check-portable.mjs` for an additional offline check in Edge on Windows. Review screenshots and reports stay outside the distribution.

Run `npm run review:business` with the local server running. It creates temporary browser profiles with fictional data, blocks external requests, checks the five business workflows and writes screenshots, a sample quote PDF, a fictional backup and `business-results.json` under `review/`. The exercise uses simulated AI responses and no provider accounts. Set `PORT` to the same loopback port for the server and both browser checks. The shared workspace is in `business.js`, `business.css`, `vault.js` and `templates.js`. When changing a snapshot format, update validation, restore and migration tests together.

DM Sans and Lucide notices ship with each build. [Local text recognition components and licences](../assets/ocr/README.md) accompany the receipt tool. Cogniz course lessons, practice environments and account access remain on the course site.

## Publishing the playground

The public [playground](https://cognizonline.github.io/business-automations/) and [invoice challenge](https://cognizonline.github.io/business-automations/challenge/) use GitHub Pages. The source and prebuilt downloads are on `main`. Only the contents of `dist/` go to the root of `gh-pages`. The site uses relative paths so it works under the repository’s URL prefix.

After a reviewed build, the maintainer can publish the committed distribution with `git subtree push --prefix dist origin gh-pages`. Changing the README alone does not require a Pages update. Keep the local `review/` folder out of Git.

The preview cards use screenshots of the example data. The review suite writes their 1200 × 630 captures to `review/`. To refresh the cards, inspect the two `*-preview.png` images, copy them into `docs/` and rebuild.
