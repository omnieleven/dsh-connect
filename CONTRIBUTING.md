# Development and verification

English · [简体中文](CONTRIBUTING.zh-CN.md)

Run the following from a clean source tree with Node.js 24.22.3+ on 24.x or 26.13.1+ and npm. The Cloudflare dry run uses a disposable registration hash. It needs no login and does not create or open a host directory.

```sh
npm ci
npm test
npm audit
npm run deploy -- --dry-run
npm run test:worker
npm run check:release
```

The Worker test starts Miniflare with a random loopback port and an ephemeral credential. The same checks then run against the self-hosted Node server. The release check inspects tracked files when Git is available, the npm file list, the Worker bundle when present, and the public directory. It checks for private paths, recognizable credentials and stale assets. Review the actual archives before distribution.

Before distributing files, run `npm run check:release -- --history --deny-file /path/outside/checkout/deny.txt` on a complete checkout. Use a private text file with one local marker per line. Include private domains, user and device names, machine-specific identifiers and deployment names. Keep credentials and the file itself out of the project. The history check includes refs and Git objects, even unreachable ones. Inspect the actual exported tree, package contents and generated Web assets as well. Compare downloaded archives with the release checksums.

## Browser suite

Check the homepage deployment path on a clean checkout after `npm ci`. Run `npx --no-install cf build`, `npx --no-install cf deploy --prebuilt --dry-run` and `npm run test:setup`. Repeat with `RELAY_ONLY=1` for the smaller Worker. The setup test uses a local Worker, a simulated dashboard update and a browser clipboard stub. No Cloudflare credentials are needed.

Use `npm run test:browser -- scripts/split-test.js` for one static Web origin, two isolated browser profiles and two relay-only hosts. It checks invitation links and QR images, the WebSocket destinations, message replies, reload and the requests to the static site. Set `TEST_ENGINE=webkit` to run these two browser checks with Playwright WebKit.

Install the matching DSH version and a Chromium browser. The suite uses CHROMIUM when set, then searches PATH, then uses Playwright’s browser. Set DSH_BIN to the executable if dsh is outside PATH. When using a Playwright installation with a shared browser directory, pass its absolute path in PLAYWRIGHT_BROWSERS_PATH. Run from a clean checkout with no user profile in the test directory.

```sh
npm install -g @deepseek-ai/dsh@0.4.0-rc.2
npm run test:browser
```

For a smaller run, select named scripts from the suite.

```sh
npm run test:browser -- scripts/app-test.js scripts/language-test.js scripts/continuity-test.js
```

The runner starts two real DSH instances with temporary home directories, workspaces, identities, and loopback ports. It checks pairing, direct WebSocket and WebRTC transports, encrypted relay, host switching without navigation, script reuse, isolated drafts, version mismatch, cancellation, authorization, revocation, and stale connection URLs. The app checks cover the manifest, icon decoding, bilingual UI, safe areas, simulated keyboard and background events, and offline recovery. The reopen test checks standalone edge gestures and exclusions, offline startup, encrypted records, byte counts on a warm connection and cleanup. Chromium uses CDP touch input. WebKit and Firefox use synthetic touch events. These do not test the OS gesture recognizer.

For in-app connections, point `DSH_BIN` and `SECOND_DESKTOP_DSH_BIN` to official 0.4.0-rc.2 and rc.1 executables. Run `node scripts/e2e.js scripts/desktop-session-test.js`, then swap the paths.

For the older Web archive, set `DSH_BIN` and `SECOND_DSH_BIN` to separate official 0.4.0-rc.1 and 0.3.0-rc.5 executables. Run `node scripts/e2e.js switch-test.js`, then swap the paths. After a build, `TEST_ENGINE=webkit node scripts/e2e.js scripts/library-test.js scripts/resume-test.js scripts/continuity-test.js` exercises the reopen test with Playwright WebKit. Substitute `firefox` for Gecko. Install the selected Playwright engine and its system libraries first.

Run `npm run test:browser -- scripts/session-test.js` for mobile session creation. A separate pair of temporary hosts uses a deterministic local model. The test starts in a populated chat and checks the first reply, offline recovery, host switches and persisted history. It simulates an installed app by default. Set `TEST_WEB_MODE=browser` for a browser tab or `TEST_ENGINE=webkit` for WebKit. Swap `DSH_BIN` and `SECOND_DSH_BIN` to reverse the host versions. Check a physical iPhone separately.

The individual browser scripts may issue invites, revoke devices and update DSH settings. Run them through the runner to keep these changes in temporary profiles. No external model account or API key is needed.

Run `TEST_ENGINE=webkit node scripts/e2e.js plugin-test.js` after a build to check local relay edits, the native device list and two-tab sign-out over WebRTC when available. The fixture has its own credentials and relay servers.

## Changing the UI or DSH version

- Add both languages in `ui/messages.js` with matching named placeholders. Use DSH's locale slot in the plugin. Keep transport and model states independent of language. Keep user-supplied device and host names intact.
- Keep all DSH client packages on the same version. Check the release identifier and bootstrap in `web/releases.js` and `scripts/native.js`, service contracts in `web/renderer.js` and `web/stable.js`, module loading, integrity and disposal order in `web/runtime.js`, and host-specific keys in `web/storage.js`. Update third-party notices.
- Changes to the Web start URL, scope, service worker or virtual URL handling need an upgrade test with a real prior pairing. Keep invitations and private responses out of Cache Storage. Test expiry, refusal, removal and the local preview preference.
- Keep the shared UI in `ui/`. Include tests and both language guides for new settings. List any files intended for the plugin archive explicitly in package.json. Never commit credentials, private host state, personal domains, machine paths or screenshots containing private data.

## Checking startup modules

Run `node scripts/check-native.js PATH_A PATH_B PATH_C` with the `node_modules/@deepseek-ai` directories from clean, version-locked installations of DSH 0.4.0-rc.2, 0.4.0-rc.1 and 0.3.0-rc.5. The check reads their published browser bundles. To support a new release, review the service contracts, native message keys, slot registrations, source map trailer and startup module list. The online range comes from `engines.dsh` in `package.json`. Only add audited builds to `reviewedReleases` in `web/releases.js` and regenerate offline digests with `--write`. Never derive pins from a running host.

For the Desktop variants, verify the vendor archives and extract their bundled packages away from user data. Supply each `@deepseek-ai` directory separately.

```sh
node scripts/check-native.js NPM_A NPM_B NPM_C --mac-arm64 DESKTOP_A --mac-arm64 DESKTOP_B --mac-arm64 DESKTOP_C
```

The verifier compares the Desktop files against the corresponding npm sources, allowing only a one-to-one substitution of generated CSS prefixes. It tests the combined script, its compressed cache and rejection of mixed builds. Supply all four roots when writing new pins. Browser verification always uses exact bytes.

## Measuring recovery

Run `npm run test:browser -- scripts/reading-test.js` with two temporary hosts. Check automatic size, host preference, offline edits, host switches and reconnection. The narrow fixture covers 320 px, 22 px text, a long title and URL, code, lists, keyboard viewport changes, the message anchor and wide layout. Set `TEST_ENGINE=webkit` for the chat tests with a compatible Playwright WebKit installation. Use a real phone separately to check OS behaviors.

Run `npm run test:browser -- scripts/library-test.js` to open two of seven synthetic chats, evict Cache Storage, switch in the sidebar on both cold and warm starts, restart offline, then interrupt the first authenticated handoff. It checks that DSH keeps its session service and scroll element. A final launch with the browser online holds the first reply, measures time to the first cached conversation and verifies that the sidebar works before authentication.

Run `npm run test:browser -- scripts/paging-test.js` to open a 116-turn import, read near the start, scroll offline, reconnect and restart offline. The saved row must survive automatic paging, the jump loader and the final plugin layout.

Run `npm run test:browser -- scripts/continuity-test.js` for a synthetic multi-turn DSH import with no model. It checks a live probe, transport loss, retained editor and draft, two offline launches, reading position changes, both forms of incremental history and revocation. Inspect the Performance API entries named `dsh-connect:boot`, `cache-index`, `cache-verified`, `cache-modules`, `cached`, `cache-position`, `dial`, `socket`, `handshake`, `authorized`, `manifest`, `modules`, `plugins`, `generation`, `history`, `restored`, `live` and `resumed` (all prefixed with `dsh-connect:`). They are local timing marks and contain no session identifiers. A generation can establish before the current history window arrives. Measure those milestones separately.

The same test holds frames on both sockets to exercise a late original and a silent one. The marks `probe-slow`, `probe-kept` and `probe-replaced` distinguish a delayed probe, cancellation of the replacement, and a successful handoff.

## GitHub Pages

The [public Web App](https://omnieleven.github.io/dsh-connect/) is served from the root of [`gh-pages`](https://github.com/omnieleven/dsh-connect/tree/gh-pages) over HTTPS. The [live manifest](https://omnieleven.github.io/dsh-connect/version.json) identifies the source commit. Compare it with an independent build.

The public site serves the release’s `welcome.html` verbatim as `index.html` and copies 13 other runtime files. On first visit, only the introduction, icons and web manifest are requested. Choosing **Connect to a host** loads the integrity-checked DSH resources. Self-hosted sites and offline launches keep the direct entry. Both entries use the same pairing, host selection, workspace and transport code.

Run `TEST_WEB_MODE=pages npm run test:browser -- scripts/split-test.js` to exercise a project URL without a root fallback or custom HTTP headers. Run with `TEST_ENGINE=webkit` for WebKit. Use an isolated account or a dedicated hostname for the public site. Other Pages projects on the same origin can access browser credentials.

To check the live site without publishing, run [Public Web](https://github.com/omnieleven/dsh-connect/actions/workflows/pages.yml) with the deployed tag, leave `deploy_sha256` blank and select `audit_live`. The audit reads the site URL from GitHub and checks the files against a fresh build of the tag.

**Publish from a branch**

1. Run [Public Web](.github/workflows/pages.yml) with only the tag. Follow the independent build steps below. Match the Web ZIP and manifest digests to the Release and Public Web summaries.
2. In a clean, separate checkout of the publishing branch, replace the site with exactly the prepared directory contents and an empty `.nojekyll`. Review the diff, push without force, wait for Pages to finish and audit the live URL.
3. Pin the reviewed manifest in `publishedSites` in `scripts/release-safety.js` using `git hash-object version.json` and `openssl dgst -sha256 -binary version.json | openssl base64`. This lets the full Git history check recognize the published icons and generated script.

**Publish with GitHub Actions as the source**

1. In **Settings → Pages**, select **GitHub Actions**. Verify a dedicated custom domain before pointing DNS to Pages. Enable HTTPS enforcement. Restrict the `github-pages` environment to the default branch and protect workflow edits.
2. Run [Public Web](.github/workflows/pages.yml) from the default branch with a published stable release tag. Leave `deploy_sha256` empty to verify only. Review the source commit, the Web ZIP digest and the independent `version.json` digest in the summary.
3. Enter the reviewed **Web ZIP** digest in `deploy_sha256` to publish that exact release. Deployment permissions are limited to the artifact publishing job. The site contains 14 public files from the archive plus `version.json`. The relay health file, hosting metadata, credentials and setup code stay off Pages. For rollback, repeat with a previously audited, project-compatible release.

To audit independently, check out the exact release tag, install dependencies using `npm ci --ignore-scripts`, and run `npm run build`. Place the published Web ZIP and `SHA256SUMS` in a separate directory. Run these commands from that clean checkout with the release tag and the final HTTPS address in `TAG` and `SITE`. The first command requires a new output directory. Supply the resulting `manifest_sha256` from your build to the second command.

```sh
python3 .github/pages/verify.py prepare "$TAG" ../assets ../reviewed-site
python3 .github/pages/verify.py audit "$SITE" "$MANIFEST_SHA256"
```

Compare the results to the job summaries of both the Release and Public Web builds. The live audit checks the entry point, static files and versioned URLs requested by browsers. It cannot guarantee future responses or the code delivered to a different browser. Builds through 0.8.0 only support a site root and cannot be published by this workflow.

## GitHub Releases

Set the matching version in the package and lockfile. Update `.github/release/notes.md` and start it with `# DSH Connect vMAJOR.MINOR.PATCH`.

The **Release** workflow rehearses the build and browser tests on pull requests with read-only access. It runs them again for the exact tag before a public release. The build checks the source, tests the Worker and self-hosted relay, and packages the plugin, source ZIP, static Web ZIP and `SHA256SUMS`. Two jobs download that same artifact, verify the checksum manifest against the build output and compare every file in the Web ZIP with a clean build.

Each browser uses a fresh profile in a temporary directory. The browser exits and reopens with that same profile at upgrade and rollback. It starts with a published Web ZIP (0.7.3 for WebKit and 0.7.0 for Chromium) at a loopback origin. It pairs with a disposable host, imports a populated chat and upgrades the site in place. WebKit on macOS simulates a standalone app and Chromium on Linux simulates a browser tab. The two runs reverse the 0.3 and 0.4 hosts. A tap must reach the selected host once, display the returned session and show the first reply from its local model. The tests verify refresh, switching hosts, unchanged device pairings and reading old and new conversations after rollback. They never clear storage to force an update. The previous Web ZIP has a pinned SHA-256. A fork without that release can set the repository variable `BASELINE_REPOSITORY` to the upstream `owner/repository`.

To reproduce, use a clean checkout at the tested commit and a new output directory. Set `DSH_BIN` and `SECOND_DSH_BIN` as described above. Download both Web ZIPs from the 0.7.3 and 0.7.0 releases. You can also use an unpacked Actions artifact for the last two commands.

```sh
npm ci --ignore-scripts
npm run build
export PLAYWRIGHT_BROWSERS_PATH="$PWD/../browsers"
node node_modules/playwright-core/cli.js install chromium webkit
python3 .github/release/package.py v0.10.0 ../assets
(cd ../assets && sha256sum -c SHA256SUMS)
TEST_ENGINE=webkit TEST_WEB_MODE=standalone npm run test:web-archive -- ../dsh-connect-web-0.7.3.zip ../assets
first="$DSH_BIN"
TEST_ENGINE=chromium TEST_WEB_MODE=browser DSH_BIN="$SECOND_DSH_BIN" SECOND_DSH_BIN="$first" npm run test:web-archive -- ../dsh-connect-web-0.7.0.zip ../assets
```

After review, push the matching Git tag. Both browser jobs must pass before the publication job gains write access. It verifies the tag and files, uploads them to a draft, downloads them again and publishes only after verification. This workflow never deploys a site or publishes to npm.

To retry an existing tag that supports these tests, use **Actions → Release → Run workflow** on the default branch. Supply the SHA-256 of a reviewed `SHA256SUMS` to require byte-for-byte agreement. Retries leave published assets untouched. Mismatched drafts or attachments stop publication.

## Desktop first-run regression

Use disposable keys only. Test both private address formats and a plain URL. A public origin alone cannot authorize registration. On a provisioned host, confirm clipboard export on the local Desktop, cancel it once, and check simulated clipboard failure. The address must stay out of rendered text, storage, invitation payloads, logs and package contents. Test the script against new and old Worker bindings and the Node relay. Verify that request limits leave existing sessions and authenticated reconnects available.

In isolated profiles, install the scoped archive through the official third-party plugin dialog. Check both a clean install and an upgrade from 0.7.3. **Enable now** must expose one sidebar **Hosts** entry and one optional relay input. Opening the picker must not start a LAN listener or mint an invitation. With synthetic data, test two Desktop profiles on the same private subnet, restart the host, add a temporary relay, update the pairing without duplicating the device, then disable LAN and verify recovery. Verify that remote clients cannot offer the local computer. Use `node scripts/e2e.js scripts/route-test.js scripts/desktop-session-test.js` to cover a relay-free Web client with QR and an in-app session over relay only. Verify the native installer and window separately.

`npm test` runs local authorization, concurrent setup, cancellation and file preservation checks in an isolated process. The npm workflow also runs `.github/npm/check-desktop.mjs` against the installed host entry and compiled client registrations under a simulated Desktop origin. Run the separate Desktop interaction check above as well.

## npm distribution

The GitHub tarball keeps its original package ID for existing file-based installations. The unscoped npm registry name belongs to a different project. Never resolve that name from the registry. The **npm bundle** workflow derives a separate scoped package from the GitHub repository owner and the reviewed release tarball. The profile layer points to a local module with the original DSH client ID. There is no dependency on the unscoped registry package.

1. In **Actions → npm bundle**, select the default branch, enter a published tag and leave `publish_sha256` empty. Review the artifact and checksum. The two Web profile jobs verify install, bundle activation, removal and preservation of user overrides. This run has no npm publish permission.
2. Configure [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/) on the scoped package for your repository and the filename `publish.yml`. No GitHub environment or stored npm token is required by the workflow. If an initial publication is required to create the package, the scope owner can use an authenticated npm CLI to publish the verified scoped tarball with `npm publish ./OWNER-dsh-connect-VERSION.tgz --access public --ignore-scripts`. Check the identity and digest first. Never send a token or one-time code to another person.
3. For a trusted publication, run the same workflow with the exact SHA-256 of the scoped tarball in `publish_sha256`. Only the final job can request an OIDC token. It rejects a digest mismatch and checks the npm registry integrity before completing. A matching version already on npm is left alone.

npm publication and DSH Discover catalog listings are independent. A registry package is installable by its full scoped name after publication. Discover reads separately configured indexes.
