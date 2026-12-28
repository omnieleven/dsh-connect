# DSH Connect

English · [简体中文](README.zh-CN.md)

DSH Connect is an unofficial, self-hosted project under the [MIT license](LICENSE).

Use the same DeepSeek Harness Web interface on a phone or computer. Pair a trusted host, switch workspaces across machines without a page reload, and prefer a direct encrypted connection when available.

**0.7.2** uses the **DeepSeek Harness 0.4.0-rc.1** Web UI. It accepts hosts running the official 0.4.0-rc.1 or 0.3.0-rc.5 builds and can switch between them in one tab. The host runs DSH and keeps its model configuration. The server can run on Cloudflare or your own machine. The Web client can share the server origin or live at a separate HTTPS origin.

> An invite grants full DSH owner access, including files and terminal commands. Trust the Web publisher, all paired hosts and all loaded plugins. Start with an isolated host. [Read the security model](SECURITY.md).

> **Desktop users** can install the [scoped npm bundle](DESKTOP.md) in Plugins. The original GitHub Release package uses a local path and manual patch. The unscoped registry name `dsh-connect` belongs to a different project.

## Choose your host

- **Existing DeepSeek Harness Desktop**. Follow the [Desktop guide](DESKTOP.md) to keep your sessions and devices. Use the Cloudflare or [Node server](#self-hosting-and-connectivity) steps below for a new Web deployment. Skip the standalone host commands. Desktop runs the plugin inside the existing profile.
- **Standalone DSH Web**. Follow the steps below or [install the packaged plugin](#use-the-packaged-host-plugin) with an existing relay.

See the [version and installation notes](RELEASE.md) for archive checksums, online compatibility and offline support. A plugin archive is installable from a file. This project does not require a Connect package on the npm registry.

## Cloudflare and a standalone host

Use Node.js 24.22.3 or newer in the 24.x line, or Node.js 26.13.1 or later, plus npm and a supported DSH release. From the root of the source archive, run the following. Skip the global install if a supported version of dsh is already on PATH.

```sh
npm install -g @deepseek-ai/dsh@0.4.0-rc.1
npm ci
node manage.js init
npm run deploy
# Standalone host only
npm run host
```

1. Initialization creates a host identity, a private registration credential and a DSH patch. Keep the private directory and back it up securely. The default is `.private/`. Set `CONNECT_DIR` consistently in all commands to use another directory.
2. Cloudflare deployment uses the official `cf` CLI. Sign in and enable workers.dev in your account. It provisions a Worker with static files, a WebSocket endpoint and a SQLite-backed Durable Object. It saves the resulting HTTPS address on first deployment. No custom domain is required. Use `CLOUDFLARE_ACCOUNT_ID` to select an account. The free allowance is shared by the account. Monitor requests and Durable Object duration, especially on a paid plan.
3. The host runs `dsh web` with the generated patch on loopback. Open the local login URL printed by DSH on the host. Keep the URL private. Configure your model in DSH if needed. The host must stay awake and online for remote access.

On macOS, `deploy.command` installs dependencies and starts deployment. On Windows use `deploy.cmd`. Start the host separately after deployment. For a build preview with no login or changes to a real host, run `npm run deploy -- --dry-run`.

To use a custom domain, add it to the Worker in Cloudflare, run `node manage.js set url https://dsh.example.org` with your real origin and restart the host. Deployment preserves an existing HTTPS origin. You can also set the URL manually if the CLI output changes. A new Worker gets a random name independent of the host room. Existing installations keep their earlier naming scheme. Use `RELAY_NAME` consistently for a custom Worker name.

### Use the packaged host plugin

These commands launch a standalone DSH Web host. If you already have a matching Web deployment and relay, install the provided tarball in a dedicated Node project. Set `CONNECT_DIR` to an absolute private directory outside `node_modules`. For a shared relay, supply the matching `RELAY_SECRET` securely during initialization. Replace the example origin with your Web site. The tarball already contains the compiled UI.

```sh
npm install ./dsh-connect-0.7.2.tgz
node node_modules/dsh-connect/manage.js init https://app.example.org Studio
node node_modules/dsh-connect/start.js
```

## Pair and switch

1. On the host open **Hosts & devices → Local access** at the bottom of the DSH sidebar. Create an invite. Alternatively, run `npm run invite`. The CLI writes `invite.txt` and `pair.png` inside the private directory. Use `node manage.js invite --no-print` to omit the link from terminal output.
2. Scan the QR code or open the HTTPS site and paste the complete invite link. Compare the host fingerprint with the local owner panel before confirming. An invite is valid once for 10 minutes by default. Its holder needs no second approval. Regenerating or revoking the invite invalidates it.
3. Open the host name in the sidebar or the computer icon next to the workspace on a new chat. Add another host or switch between paired hosts. You can also use **Settings → DSH Connect**. The same plugin supplies both the local and remote controls. Only the local owner sees the authorization panel.
4. A new visit reconnects to the last successfully loaded host. An explicit disconnect keeps the pairing but disables automatic selection. Text drafts and workspace choices are separated by host. Save attachments, terminal work and unfinished operations before switching.

### Language

Before pairing, use the globe next to **Add host** to choose the browser default, 中文 or English. The choice stays in this browser. Once connected, an explicit **Settings → General → Language** preference on the host takes priority. Language changes apply live. Other DSH language packs fall back to English for Connect. The CLI uses the system locale or `DSH_CONNECT_LANG=zh` or `en`. Run `node manage.js --help` to see the commands.

### Home Screen

Install from the clean HTTPS home page. On iPhone or iPad, use Safari **Share → Add to Home Screen**, then open the icon and paste an unused invite into the app. Safari and the standalone app may keep separate pairings. With Chromium, use **Install app** or **Add to Home screen** if available. Launching from the icon always opens the site root. The standalone window respects screen insets and adjusts for the on-screen keyboard.

- **Reading size on this device** is available in **My hosts** and in **Settings → General**. Automatic uses at least 16 px for text and 14 px for code on phones. Wider screens use the host preference. Choose **Use host size** or select 14–22 px. The choice applies across hosts within this Web app. It leaves desktop settings and pinch zoom intact. The mobile input stays at least 16 px.
- **Offline reading** is opt-in. Choose **Chats & reading positions** when first pairing or in **My hosts → On reopen**. Visit the chats online first. On reopening the app, use the same DSH sidebar while the encrypted connection is established. A check indicates saved text. A cloud indicates an entry whose messages will load when connected. You can switch again at any time.
- **Edge gestures** work in the installed app when DSH uses its narrow drawer layout. Swipe inward from the left for the session list. With an active session, swipe inward from the right for its tools. Swipe back toward the left to close the session list, or right from the left edge to dismiss full-screen tools. Browser tabs keep their own navigation. Use the DSH buttons if the operating system reserves an edge.
- **Returning to the app** probes the current link first. On a lost connection DSH retains its mounted workspace, editor and reading position while Connect reauthenticates the device. Sending resumes only on a verified link. In-flight operations are never replayed.
- **Silent WebSocket after wake**. After 550 ms without an authenticated response, Connect can open one temporary socket to the same host on the same route. If the original responds first, it stays in use. The second socket can take over only after authentication and a matching manifest. Only one carries application requests. The probe times out after 3.5 seconds. Invitations and WebRTC sessions are excluded from this parallel attempt.
- **While using the app** the visible workspace checks local transport state once a second and before input. This check sends no packets and stops when hidden. If a link still reports open but the 20-second heartbeat receives no authenticated reply for 5 seconds, the foreground app also runs the wake probe. With no network or lifecycle event, detecting a silent link can therefore take about 25 seconds before recovery starts.
- **After a restart** select **My hosts → On reopen → Chats & reading positions** and visit the chats you want to keep while online. Reopen from the same browser or installed app. DSH restores the last selection and the message in view. Open a checked row in the sidebar to read saved text. A cloud means only the title is available. Select it to load the conversation automatically when the host connects. Sending resumes after synchronization. If you left the chat at its end, DSH follows the latest messages. When the saved excerpt precedes the newest messages, Connect can request DSH’s 200-message jump window for the selected chat. For earlier messages it uses DSH’s own history loader. The reader can scroll during synchronization. Changes in fonts or screen size can reflow text.
- **Several windows** can share a host. When they share browser storage, the last window you use to navigate or scroll keeps the reading position. A late reconnect in an older tab cannot take that choice away.
- **Local retention** defaults to five recent titles. Existing preferences carry over. **Titles and five messages** adds the latest five messages in the current session, up to 700 characters each. **Chats & reading positions** saves up to 48 titles and text from eight opened sessions. These share a per-host limit of 80 messages and about 240 KiB, with up to 16,000 characters per message. Text near the reading position has priority. Each chat expires after 24 hours. Offline navigation and scrolling never extend this period. **Host only** clears the saved chats across all hosts. An offline device learns about revocation when it reconnects.
- After upgrading, open the new app online once and wait for the workspace to load. A first visit, evicted browser storage or missing verified startup modules requires a connection. See [Security](SECURITY.md) for the local storage trust model.

### Access management

View or revoke an unused invitation or device locally. The CLI supports `node manage.js list`, `node manage.js revoke <device-public-key>`, `node manage.js revoke invite` and `node manage.js revoke all`. Removing a pairing in the browser clears its local record and drafts. Revoke that device on the host to invalidate its identity. Local DSH shortcuts contain host metadata and open the configured Web app. Pairings live separately in the Web app's browser origin.

## Self-hosting and connectivity

For local development run `npm run build && npm start` after initialization, and `npm run host` in another terminal. The Connect server listens on loopback port 3000 by default. For remote use, proxy HTTPS and WebSocket traffic to the Connect server, configure the public URL and restart DSH. Keep DSH's own login and port private.

For a fresh self-hosted setup on one computer, substitute your HTTPS site and run the following from the extracted source. The first initialization creates the private directory. Keep the same path for subsequent commands. A separate relay machine needs just the public build and `HOST_HASH` from `server.json`. Keep the private host directory on the DSH computer.

```sh
npm ci
node manage.js init https://app.example.org Studio
npm run build
npm start
```

Forward the site root and WebSocket upgrades for `/v1/` to the Connect listener. Preserve `Authorization`, use a long WebSocket idle timeout and avoid logging credentials. Confirm `/health` returns `{"protocol":1}`. Start Desktop with the [installed plugin](DESKTOP.md) or use `npm run host` in another terminal for a standalone host.

The container serves the relay and Web client. Build the assets first. Only the deployment credential digest is needed in this container.

```sh
npm run build
docker build -t dsh-connect .
docker run --rm -p 127.0.0.1:3000:3000 -e HOST_HASH="$(node -p "require('./.private/server.json').hash")" dsh-connect
```

| Setting | Use |
| --- | --- |
| `DSH_BIN`, `DSH_PORT`, `PROJECT` | DSH executable, local port (default 3080), and launch directory. Set `DOCUMENTS_DIR` before initialization when no system documents directory is available. |
| `CONNECT_DIR` | Private directory. Relative paths resolve from the calling directory. Use an absolute path if an external launcher changes directories. |
| `node manage.js set name Studio` | Choose a display name for your host. |
| `node manage.js set url https://app.example.org` | The browser-facing site. Put `dist/public/` at the root of a dedicated HTTPS origin. Serve `/connect-sw.js` as JavaScript. Cloudflare Pages headers are included. GitHub Pages needs an origin root or a custom domain. Project subpaths are unsupported. |
| `node manage.js set relay wss://relay.example.org` | Public relay when served separately. Set `HOST_RELAY` to override only the host's outbound route. Use `CONNECT_PROXY` for an HTTPS proxy. |
| `node manage.js set direct wss://direct.example.org/socket` | Direct TLS endpoint. Set `DIRECT_PORT` for the separate loopback listener and proxy the indicated path to it. `DIRECT_ONLY=1` disables host registration with the relay. |
| `node manage.js set rtc off` | Disable WebRTC. To supply a STUN server, use `node manage.js set stun stun:stun.example.org:3478`. No external STUN server is configured by default. |

Automatic mode tries the configured direct WebSocket, then WebRTC negotiated via the relay, then encrypted WebSocket relay. On automatic opens a recently timed out direct path gets a shorter probe for ten minutes. Manual selection and Direct only use the full budget. Direct-only mode may still use encrypted signaling. Relay-only skips direct attempts. There is no LAN scanning or bundled TURN service. Restart the host after configuration changes. Issue a new invite when addresses change. Use distinct private directories, ports and DSH profiles for different hosts. To share a relay, securely supply the same `RELAY_SECRET` (64 lowercase hexadecimal characters) during each host's first initialization.

## How it fits into DSH

- The host plugin authenticates devices and proxies DSH gateway and HTTP requests over an end-to-end encrypted channel. Browser and host use Noise IK with pinned host keys. The relay sees routing and traffic metadata.
- The Web bundle uses the official version-locked frontend and a startup adapter. One React root, renderer, sidebar and module loader survive host switches. During a restart, `web/core.js` admits a fixed set of pinned DSH bundles. `web/hydrate.js` feeds the saved workspace and message text into DSH’s own session list and native chat display. The authenticated manifest adds the remaining plugins and the host replaces the local display with a real journal. A changed core forces a fresh workspace. Settings can update live.
- A mounted workspace can span multiple links. After a drop, `web/link.js` discards pending requests. `web/runtime.js` checks identity and the module graph before asking DSH to establish a fresh connection generation. Switching hosts disposes the old workspace.
- With both peers upgraded, `history.js` can omit a verified, unchanged record prefix or cached text from a fresh history snapshot. The client rebuilds the complete DSH opening frame before handing it to the native event stream. Changed or missing bases and older hosts use a full snapshot. The relay has no access to the contents.
- The plugin integrates with the DSH host menu, settings and main panel. It adds availability icons via `sidebar.session.row.leading` and connection status via `conversation.composer`. Installing only the plugin cannot change upstream Web startup behavior.

## Upgrading and limits

A paired app starts with its cached shell and checks for updates in the background. It never reloads the editor to apply one. If the previous version is still visible, reopen the window online after the update downloads. For an older browser build, opening `/?v=0.7.2` at the same origin requests the current page directly. Do not clear website data to update. An installed app can have storage separate from its browser.

Keep the private directory and the original browser origin. Save existing work. Update the source, run `npm ci` and `npm run build`, update the same Worker or site, restart the host and reload the tab or reopen the app once. Run `node manage.js init` again after moving the project to refresh the patch path, retaining your original `DOCUMENTS_DIR`. Existing v1 pairings remain usable. Older unscoped drafts stay where they were. If you use your own launcher, pass the private `plugin.yml` to `dsh web --patch` and use HTTP on 127.0.0.1.

Requests are buffered in memory. Keep files below 32 MiB. Some streaming APIs, third-party extensions, external OAuth flows, mobile background behavior and native desktop integration need further validation. The Web build disables dynamic Cordis configuration expressions for the content security policy.

[Contributing and tests](CONTRIBUTING.md) · [Security](SECURITY.md) · [Release notes](RELEASE.md) · [Third-party notices](THIRD_PARTY_NOTICES.txt)

DeepSeek and DeepSeek Harness are names of their respective owners. This project has no affiliation with or endorsement from DeepSeek. The Web build includes attribution and license texts at `/licenses.txt`.
