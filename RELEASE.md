# DSH Connect 0.7.1

English · [简体中文](RELEASE.zh-CN.md)

## New session

Fixed the unresponsive **New session** button and brand shortcut in a populated chat. Each action uses the active host after reconnecting or switching. DSH still controls creation permissions. Cached chats remain readable offline, and creation resumes when the host reconnects.

Switching hosts no longer waits for a close acknowledgement from the previous connection. A lost reply could block the next workspace even after authentication.

Update the Web client at the same origin. Existing hosts and pairings keep working. Installed apps check for updates in the background when opened online. The page and the activating Service Worker now share one cache write for the startup files. Reopen after the download to use the new client. If the old version is still open, close all tabs and windows for the site and reopen it. Keep website data intact. Private browsing can discard pairings and offline files when the last window closes.

To roll back a static site, restore all files of the previous Web ZIP at the same origin. Reopen online to refresh the installed client. Keep the site data and existing host configuration. Rolling back to 0.7.0 also restores its New session bug.

## Supported hosts

The Web client uses the official DSH 0.4.0-rc.1 runtime. It admits these host releases after authentication and checks the commit as well as the version.

| DSH host | Build | Support |
| --- | --- | --- |
| 0.4.0-rc.1 | `ffc697b` | Current Web release |
| 0.3.0-rc.5 | `2166715` | Compatible host |

Switching between the two keeps the same document, React root, sidebar and module loader. The host still determines the available tools and plugins. Other releases require a compatibility review. Do not edit the version marker to admit an unknown build.

## Session continuity

- A background return probes the existing link. A lost link can reauthenticate in place. The DSH workspace, editor and scroll position stay mounted when the trusted host and graph still match.
- **My hosts → On reopen → Chats & reading positions** saves text from up to eight visited sessions, sharing 80 messages per host. Reopen into native DSH and select another saved chat from the sidebar. Each session keeps its reading position. A title with a cloud loads its contents once the host is available.
- Upgraded peers can reuse an authenticated manifest and transmit only changes to a known opening page. Existing v1 clients and host plugins fall back to complete frames. No relay migration is required.

## Installed app and reconnect

- If WebKit discards Cache Storage, Connect verifies its versioned backup of the four public startup files. On network failure it allows a slow local read to finish. A cancelled request for the native offline modules can retry twice with the same URL and SRI.
- The one-minute startup deadline restarts as the client accepts the host manifest, loads verified modules and finishes registration. Slow layout on a large transcript can continue without reconnecting while the loader is still advancing.
- A silent paired WebSocket gets a second same-route attempt after 550 ms on wake. Whichever authenticates and proves liveness first keeps the application stream. This can briefly occupy one additional relay slot.
- The visible page detects a closing socket even if the browser delays the close event. It checks locally before input and once a second while visible. An unanswered heartbeat can also trigger recovery without a wake event.
- In a narrow installed window, swipe inward from either edge for sessions or tools. The right panel requires an active DSH target. Ordinary browser navigation, text editing, selection, horizontal scrolling and open dialogs take precedence.
- A fresh app window opens the last selection and reauthenticates in the background. The native composer waits for the host. Archived or removed sessions drop out on synchronization.
- Startup uses the published DSH modules listed in `web/pins.json`. The browser checks the combined script against a fixed integrity hash. The live handoff requires a matching host manifest. On the first visit after this upgrade, open the workspace online once to initialize the encrypted index.

## Upgrade

Keep the same browser origin, Worker, private directory and device profile. Save unfinished work. Rebuild with `npm ci` and `npm run build`, then deploy the Web client and reopen it online. The previous Connect 0.4.0-rc.3 host plugin on DSH 0.3.0-rc.5 remains usable while you update the host separately. Restart the host when installing the new plugin. Existing v1 rooms and pairings carry over. A new DSH release may migrate local session data. Back up the DSH profile before upgrading the host.

## Reading size

In the Web app open **My hosts → Reading size on this device** or **Settings → General**. Automatic keeps mobile text at least 16 px and code at least 14 px. Select the host preference or set 14–22 px locally. This follows you across hosts in the same browser storage. An installed app may have different storage from a browser tab.

## Installation files

- `dsh-connect-0.7.1.zip` contains the source and lockfile for the [Cloudflare and Node setup](README.md).
- `dsh-connect-0.7.1.tgz` contains the host plugin and compiled settings UI. Use it as a file dependency in [Desktop](DESKTOP.md) or a separate standalone DSH project. The package is marked private to prevent unintended registry publication.
- `dsh-connect-web-0.7.1.zip` contains only the static Web deployment. Serve its contents at the root of a dedicated HTTPS site. The relay and host are separate services.

Obtain `SHA256SUMS` from a trusted release. With all three files in one directory, use `sha256sum -c SHA256SUMS` on Linux or `shasum -a 256 -c SHA256SUMS` on macOS. For a single file, compare its SHA-256 to the matching line.

## Online and offline compatibility

Online access requires the exact host release and commit listed above, a compatible profile and the Connect plugin. An existing Desktop installation uses its own profile and the local command line for device management. Keep a single DSH process for that profile.

Offline startup additionally requires a previous successful connection at the same origin, a saved index and a complete match to one pinned set of 21 client modules. This release includes the npm and macOS Apple silicon Desktop sets for both versions. Other builds may be usable online. An unknown or mixed set waits for the host. Browser storage eviction and expiration can require an online visit. Text caching is opt-in. A device offline during revocation may still display previously saved text until expiry.

The [verification guide](CONTRIBUTING.md) covers isolated browser tests with both host versions and checks against packaged Desktop client files. WebKit and Chromium emulation do not exercise a physical phone, native Electron window, OS suspension or every network path. Check your deployment on the target devices before relying on mobile access.
