# DSH Connect

English · [简体中文](README.zh-CN.md)

DSH Connect is an unofficial, self-hosted project under the [MIT license](LICENSE).

Use **Hosts** at the bottom of the DSH Desktop sidebar to connect to another computer or let trusted devices connect to this one. The Web App uses the same host picker on phones and in browsers.

**0.8.0** lets you register a host with one private relay address. Existing 0.7.x relays and setup codes work without redeployment or re-pairing. Desktop supports DSH 0.4.0-rc.1 and rc.2. Web also connects to 0.3.0-rc.5 hosts. Later 0.4.x builds undergo compatibility checks when connecting.

The relay can run on Cloudflare or your own server. Deploy the Web client with the relay, at a separate trusted HTTPS origin or omit Web for Desktop-only use.

> An invite grants full DSH owner access, including files and terminal commands. Trust the Web publisher, all paired hosts and all loaded plugins. Start with an isolated host. [Read the security model](SECURITY.md).

> **Desktop users** can install the [scoped npm bundle](DESKTOP.md) in Plugins. The original GitHub Release package uses a local path and manual patch. The unscoped registry name `dsh-connect` belongs to a different project.

## Choose your host

- **Existing DeepSeek Harness Desktop**. Follow the [Desktop guide](DESKTOP.md). Receiving an invitation needs no relay configuration. Skip the standalone host commands.
- **Standalone DSH Web**. Follow the steps below or [install the packaged plugin](#use-the-packaged-host-plugin) with an existing relay.

See the [version and installation notes](RELEASE.md) for archive checksums, online compatibility and offline support. A plugin archive is installable from a file. This project does not require a Connect package on the npm registry.

### Pick the simplest route

| Situation | Set up on the host | How to pair |
| --- | --- | --- |
| Two DSH Desktop computers on a trusted IPv4 subnet | Enable LAN access in **Hosts → Connect to this computer**. No relay or Web site needed. | Paste a one-time code into Desktop. |
| A phone or another network | Configure an optional private relay in **Plugins → DSH Connect → Settings**. | Open your trusted HTTPS Web App and scan the code in **Add host**. Desktop clients can paste it. |
| A directly reachable server with TLS | Point a dedicated WSS path to the Connect loopback listener. No relay registration needed. | Use Desktop or a separate trusted HTTPS Web App. |

The Web App address is only needed in an invitation if you want the system camera to open a particular site. A phone still needs a Web App to run the client. Browsers skip the Desktop-only LAN path. HTTPS pages cannot reliably reach plain WebSockets on a private network.

### Get a private relay address

Only a computer that will **host** DSH needs this address. In **Plugins → DSH Connect → Settings**, paste the entire line starting with `dsh-relay:`. Check the relay and any Web destination, then confirm. The field shows just the public relay origin. A public URL alone cannot authorize a host. No Connect account is required.

- **On an existing Desktop host**, open **More options → Copy private relay address** and confirm. The local process writes directly to the system clipboard. Use a private clipboard without history or synchronization and clear it after use.
- **In the original deployment directory**, run `node manage.js relay-address --copy` with the original `CONNECT_DIR`. macOS and Windows use system clipboard tools. Linux needs `wl-copy`, `xclip` or `xsel`. For a headless deployment, use a private file in a trusted directory, e.g. `(umask 077 && set -C && node manage.js relay-address > relay-access.txt)`. Transfer it securely and delete it after use. The CLI refuses to display the secret on a terminal.
- **For 0.7.x**, run `node manage.js relay-code | pbcopy` on macOS. Paste the entire legacy code into the relay field on either version. Only 0.8.0 and later understand the new `dsh-relay://` form. If you have a separate key, use **More options**.
- **On first deployment**, the terminal can configure a new local Desktop host after you press Enter. Restart Desktop to activate it. This requires an installed scoped plugin in the current user's default Desktop profile with no existing host or overrides. It creates its own keys, room and empty device list. Use `node manage.js connect-desktop` later or `npm run deploy -- --connect-desktop` to request this explicitly. Use `--copy` instead to copy the address. Without an explicit option, non-interactive deployments only print public destinations and instructions.

This address grants long-lived permission to register hosts. Never open it in a browser or put it in chat, a QR code, command arguments or CI logs. A phone uses the single-use invitation in **Hosts → Connect to this computer**. If every host and backup has lost the registration key, the public site and the server hash cannot recover it. Rotate the relay credential and update the hosts. [Read the security model](SECURITY.md).

## Cloudflare and a standalone host

Use Node.js 24.22.3 or newer in the 24.x line, or Node.js 26.13.1 or later, plus npm and a supported DSH release. From the root of the source archive, run the following. Skip the global install if a supported version of dsh is already on PATH.

```sh
npm install -g @deepseek-ai/dsh@0.4.0-rc.2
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

The deployment script creates the `UPGRADES` Rate Limiting binding, the `ROOM` Durable Object and `HOST_HASH`. Custom Worker deployments should provide a unique numeric namespace for `UPGRADES` with a simple limit of 60 requests per 60 seconds. Upgrading only the script keeps a fallback limit per Worker isolate. See [resource limits](SECURITY.md).

For a custom domain, add it to the Worker in Cloudflare. To move both services, set `node manage.js set relay https://dsh.example.org` and `node manage.js set url https://dsh.example.org` and restart. Changing `url` alone leaves the relay unchanged. The first combined deployment replaces the loopback placeholder. Subsequent deployments preserve an HTTPS origin. Use `RELAY_NAME` for a stable custom Worker name.

### Use the packaged host plugin

To register a fresh standalone host with a verified address, install the file package in a separate project. Set `CONNECT_DIR` to a new, private absolute directory outside `node_modules`. Pass the address on stdin from a private file. Keep an existing host's directory unchanged. The older `RELAY_SECRET` and `init --relay` options remain available for managed setups.

```sh
npm install ./dsh-connect-0.8.0.tgz
node node_modules/dsh-connect/manage.js init --relay-address Studio < relay-access.txt
node node_modules/dsh-connect/start.js
```

## Pair and switch

1. On the computer you want to reach, choose **Hosts → Connect to this computer**. A standalone host or the original file package uses **Settings → DSH Connect → Create invite**. The CLI equivalent is `node manage.js invite --no-print`. It writes `invite.txt` and, when the invitation supports Web and fits a QR code, `pair.png`.
2. In **Add host**, scan with the Web App, choose an image, or paste the code or full invite link. Compare the fingerprint with the host before confirming. Codes expire after ten minutes by default and work once. Reopening a pending invitation never reveals its secret. Creating a replacement invalidates the previous one.
3. Select **Hosts** or the active computer’s name at the bottom of the sidebar to add, switch or remove a host. The first click opens the invitation field when the list is empty. Only the local owner can manage sharing.
4. Desktop opens on Local and remembers the selected session per pairing. The Web App reopens the last successfully loaded host unless explicitly disconnected. Web drafts are scoped per host. Save work before switching, especially attachments, remote terminal work and unsent Desktop drafts.

### Language

Before pairing, use the globe next to **Add host** to choose the browser default, 中文 or English. The choice stays in this browser. Once connected, an explicit **Settings → General → Language** preference on the host takes priority. Language changes apply live. Other DSH language packs fall back to English for Connect. The CLI uses the system locale or `DSH_CONNECT_LANG=zh` or `en`. Run `node manage.js --help` to see the commands.

### Home Screen

Install from the clean HTTPS home page. On iPhone or iPad, use Safari **Share → Add to Home Screen**, then open the icon and scan or paste an unused invite into the app. Safari and the standalone app may keep separate pairings. With Chromium, use **Install app** or **Add to Home screen** if available. Launching from the icon always opens the site root. The standalone window respects screen insets and adjusts for the on-screen keyboard.

- **Reading size on this device** is available in **Hosts** and in **Settings → General**. Automatic uses at least 16 px for text and 14 px for code on phones. Wider screens use the host preference. Choose **Use host size** or select 14–22 px. The choice applies across hosts within this Web app. It leaves desktop settings and pinch zoom intact. The mobile input stays at least 16 px.
- **Offline reading** is opt-in. Choose **Chats & reading positions** when first pairing or in **Hosts → On reopen**. Visit the chats online first. On reopening the app, use the same DSH sidebar while the encrypted connection is established. A check indicates saved text. A cloud indicates an entry whose messages will load when connected. You can switch again at any time.
- **Edge gestures** work in the installed app when DSH uses its narrow drawer layout. Swipe inward from the left for the session list. With an active session, swipe inward from the right for its tools. Swipe back toward the left to close the session list, or right from the left edge to dismiss full-screen tools. Browser tabs keep their own navigation. Use the DSH buttons if the operating system reserves an edge.
- **Returning to the app** probes the current link first. On a lost connection DSH retains its mounted workspace, editor and reading position while Connect reauthenticates the device. Sending resumes only on a verified link. In-flight operations are never replayed.
- **Silent WebSocket after wake**. After 550 ms without an authenticated response, Connect can open one temporary socket to the same host on the same route. If the original responds first, it stays in use. The second socket can take over only after authentication and a matching manifest. Only one carries application requests. The probe times out after 3.5 seconds. Invitations and WebRTC sessions are excluded from this parallel attempt.
- **While using the app** the visible workspace checks local transport state once a second and before input. This check sends no packets and stops when hidden. If a link still reports open but the 20-second heartbeat receives no authenticated reply for 5 seconds, the foreground app also runs the wake probe. With no network or lifecycle event, detecting a silent link can therefore take about 25 seconds before recovery starts.
- **After a restart** select **Hosts → On reopen → Chats & reading positions** and visit the chats you want to keep while online. Reopen from the same browser or installed app. DSH restores the last selection and the message in view. Open a checked row in the sidebar to read saved text. A cloud means only the title is available. Select it to load the conversation automatically when the host connects. Sending resumes after synchronization. If you left the chat at its end, DSH follows the latest messages. When the saved excerpt precedes the newest messages, Connect can request DSH’s 200-message jump window for the selected chat. For earlier messages it uses DSH’s own history loader. The reader can scroll during synchronization. Changes in fonts or screen size can reflow text.
- **Several windows** can share a host. When they share browser storage, the last window you use to navigate or scroll keeps the reading position. A late reconnect in an older tab cannot take that choice away.
- **Local retention** defaults to five recent titles. Existing preferences carry over. **Titles and five messages** adds the latest five messages in the current session, up to 700 characters each. **Chats & reading positions** saves up to 48 titles and text from eight opened sessions. These share a per-host limit of 80 messages and about 240 KiB, with up to 16,000 characters per message. Text near the reading position has priority. Each chat expires after 24 hours. Offline navigation and scrolling never extend this period. **Host only** clears the saved chats across all hosts. An offline device learns about revocation when it reconnects.
- After upgrading, open the new app online once and wait for the workspace to load. A first visit, evicted browser storage or missing verified startup modules requires a connection. See [Security](SECURITY.md) for the local storage trust model.

### Access management

View or revoke an unused invitation or device locally. The CLI supports `node manage.js list`, `node manage.js revoke <device-public-key>`, `node manage.js revoke invite` and `node manage.js revoke all`. Removing a pairing in the browser clears its local record and drafts. Revoke that device on the host to invalidate its identity. Desktop and each Web origin hold separate device keys. Old shortcuts have no device key. Pair once to use that host within Desktop.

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
| `node manage.js set url https://app.example.org` | Optional site for new invitations. Clear with `node manage.js set url ''`. Put `dist/public/` at the root of a dedicated HTTPS origin. Serve `/connect-sw.js` as JavaScript. Cloudflare Pages headers are included. GitHub Pages needs an origin root or a custom domain. Project subpaths are unsupported. |
| `node manage.js set relay wss://relay.example.org` | Public relay for this host. Editing Web never changes it. Set `HOST_RELAY` to override only the host's outbound route. Use `CONNECT_PROXY` for an HTTPS proxy. |
| `node manage.js set direct wss://direct.example.org/socket` | Direct TLS endpoint. Set `DIRECT_PORT` for the separate loopback listener and proxy the indicated path to it. `DIRECT_ONLY=1` disables host registration with the relay. |
| `node manage.js set rtc off` | Disable WebRTC. To supply a STUN server, use `node manage.js set stun stun:stun.example.org:3478`. No external STUN server is configured by default. |

For a new host with **no relay**, use a fresh private directory. Set up a trusted TLS proxy that forwards only `/socket` and its WebSocket upgrade to the loopback port below. Keep the DSH login and HTTP port private.

```sh
node manage.js init --direct wss://direct.example.org/socket Studio
DIRECT_PORT=3010 npm run host
# In another terminal with the same CONNECT_DIR
node manage.js invite --no-print
```

At connection time and after a lost connection, Connect tries the approved Desktop LAN address, configured WSS, then WebRTC signaled through a configured relay, and finally encrypted WebSocket forwarding. It skips unavailable options. WebRTC keeps its signaling socket. A working session stays on its path. The app never scans the LAN or sends an invite down competing paths. Previously saved direct-only and relay-only restrictions stay in effect until you restore automatic selection. A previously selected direct-only policy can still use signaling. There is no bundled TURN server. After CLI address changes, restart the host and issue a fresh invitation per device. Use distinct private directories, ports and profiles for separate hosts.

## How it fits into DSH

- The plugin can connect to other hosts and optionally share the local instance. Each remote Desktop selection gets a separate sandboxed DSH context. The owner retains its keys and native permissions. Only approved locally installed UI modules run in the sandbox. See [isolation and limits](SECURITY.md).
- The Web bundle uses the official version-locked frontend and a startup adapter. One React root, renderer, sidebar and module loader survive host switches. During a restart, `web/core.js` admits a fixed set of pinned DSH bundles. `web/hydrate.js` feeds the saved workspace and message text into DSH’s own session list and native chat display. The authenticated manifest adds the remaining plugins and the host replaces the local display with a real journal. A changed core forces a fresh workspace. Settings can update live.
- A mounted workspace can span multiple links. After a drop, `web/link.js` discards pending requests. `web/runtime.js` checks identity and the module graph before asking DSH to establish a fresh connection generation. Switching hosts disposes the old workspace.
- With both peers upgraded, `history.js` can omit a verified, unchanged record prefix or cached text from a fresh history snapshot. The client rebuilds the complete DSH opening frame before handing it to the native event stream. Changed or missing bases and older hosts use a full snapshot. The relay has no access to the contents.
- The plugin integrates with the DSH host menu, settings and main panel. It adds availability icons via `sidebar.session.row.leading` and connection status via `conversation.composer`. Installing only the plugin cannot change upstream Web startup behavior.

## Upgrading and limits

A paired app starts with its cached shell and checks for updates in the background. It never reloads the editor to apply one. If the previous version is still visible, reopen the window online after the update downloads. For an older browser build, opening `/?v=0.7.3` at the same origin requests the current page directly. Do not clear website data to update. An installed app can have storage separate from its browser.

Keep the private directory and the original browser origin. Save existing work. Update the source, run `npm ci` and `npm run build`, update the same Worker or site, restart the host and reload the tab or reopen the app once. Run `node manage.js init` again after moving the project to refresh the patch path, retaining your original `DOCUMENTS_DIR`. Existing v1 pairings remain usable. Older unscoped drafts stay where they were. If you use your own launcher, pass the private `plugin.yml` to `dsh web --patch` and use HTTP on 127.0.0.1.

Requests are buffered in memory. Keep files below 32 MiB. The in-app workspace supports core chat, file browsing and remote terminals. It excludes remote third-party UI code and native desktop privileges. Streaming APIs, external OAuth, file transfers and real-device mobile lifecycle behavior need separate validation. Dynamic Cordis configuration expressions are disabled in the Web and guest kernels.

[Contributing and tests](CONTRIBUTING.md) · [Security](SECURITY.md) · [Release notes](RELEASE.md) · [Third-party notices](THIRD_PARTY_NOTICES.txt)

DeepSeek and DeepSeek Harness are names of their respective owners. This project has no affiliation with or endorsement from DeepSeek. The Web build includes attribution and license texts at `/licenses.txt`.
