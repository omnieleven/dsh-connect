# DSH Connect 0.8.0

English · [简体中文](RELEASE.zh-CN.md)

## Register a host with one private address

- Paste the whole `dsh-relay:` address into **Plugins → DSH Connect → Settings**. Review the public destinations and confirm. **More options** includes manual key entry and a local-only copy action on configured hosts. A phone still uses a one-time invitation. [Get the address](README.md#get-a-private-relay-address).
- Existing hosts keep their identity and devices. The plugin accepts 0.7.x setup codes and works with the original relay. A deployment can configure an empty Desktop profile with a fresh host identity on request. Headless users can pipe a verified address into `node manage.js init --relay-address`.
- Upgrade the service separately for WebSocket limits. Standard Cloudflare deployments add `UPGRADES`. Node uses an in-memory window. See [security and quotas](SECURITY.md).

## Compatibility

The plugin accepts `0.3.0-rc.5 || >=0.4.0-rc.1 <0.5.0-0`. Web uses the official rc.2 frontend. Desktop workspaces continue to run only locally installed official modules.

| DSH | Build | Support |
| --- | --- | --- |
| 0.4.0-rc.2 | `327753d` | Desktop and Web, including connections to rc.1 |
| 0.4.0-rc.1 | `ffc697b` | Desktop and Web, including connections to rc.2 |
| 0.3.0-rc.5 | `2166715` | Legacy Web host |

Later 0.4.x builds can install the plugin. Authenticated hosts must supply compatible workspace modules. New builds need a live connection to open a workspace until their offline code has been verified. The 0.5 series, including prereleases, requires a separate review.

## Session continuity

- A background return probes the existing link. A lost link can reauthenticate in place. The DSH workspace, editor and scroll position stay mounted when the trusted host and graph still match.
- **Hosts → On reopen → Chats & reading positions** saves text from up to eight visited sessions, sharing 80 messages per host. Reopen into native DSH and select another saved chat from the sidebar. Each session keeps its reading position. A title with a cloud loads its contents once the host is available.
- Upgraded peers can reuse an authenticated manifest and transmit only changes to a known opening page. Existing v1 clients and host plugins fall back to complete frames. No relay migration is required.

## Installed app and reconnect

- If WebKit discards Cache Storage, Connect verifies its versioned backup of the four public startup files. On network failure it allows a slow local read to finish. A cancelled request for the native offline modules can retry twice with the same URL and SRI.
- The one-minute startup deadline restarts as the client accepts the host manifest, loads verified modules and finishes registration. Slow layout on a large transcript can continue without reconnecting while the loader is still advancing.
- A silent paired WebSocket gets a second same-route attempt after 550 ms on wake. Whichever authenticates and proves liveness first keeps the application stream. This can briefly occupy one additional relay slot.
- The visible page detects a closing socket even if the browser delays the close event. It checks locally before input and once a second while visible. An unanswered heartbeat can also trigger recovery without a wake event.
- In a narrow installed window, swipe inward from either edge for sessions or tools. The right panel requires an active DSH target. Ordinary browser navigation, text editing, selection, horizontal scrolling and open dialogs take precedence.
- A fresh app window opens the last selection and reauthenticates in the background. The native composer waits for the host. Archived or removed sessions drop out on synchronization.
- Startup uses the published DSH modules listed in `web/pins.json`. The browser checks the combined script against a fixed integrity hash. The live handoff requires a matching host manifest. On the first visit after this upgrade, open the workspace online once to initialize the encrypted index.

## Upgrade and rollback

Back up the DSH and Connect directories. Use one package variant per profile. For a scoped bundle, enter the updated package spec or verified bundle path in **Install a third-party plugin**, then enable it. A rollback to 0.7.1 requires an explicit `CONNECT_DIR` and the management CLI.

## Reading size

In the Web app open **Hosts → Reading size on this device** or **Settings → General**. Automatic keeps mobile text at least 16 px and code at least 14 px. Select the host preference or set 14–22 px locally. This follows you across hosts in the same browser storage. An installed app may have different storage from a browser tab.

## Installation files

- `dsh-connect-0.8.0.zip` contains the source and lockfile for the [Cloudflare and Node setup](README.md).
- `dsh-connect-0.8.0.tgz` contains the host plugin and compiled settings UI. Use it as a file dependency in [Desktop](DESKTOP.md) or a separate standalone DSH project. The package is marked private to prevent unintended registry publication.
- `dsh-connect-web-0.8.0.zip` contains only the static Web deployment. Serve its contents at the root of a dedicated HTTPS site. The relay and host are separate services.

Obtain `SHA256SUMS` from a trusted release. With all three files in one directory, use `sha256sum -c SHA256SUMS` on Linux or `shasum -a 256 -c SHA256SUMS` on macOS. For a single file, compare its SHA-256 to the matching line.

## Online and offline compatibility

Online access checks the version range, known build identifiers, the Connect plugin and required modules. An existing Desktop installation manages devices in its own profile. Keep a single DSH process for that profile.

Offline startup additionally requires a previous successful connection at the same origin, a saved index and a complete match to one pinned set of 21 client modules. This release includes the npm and macOS Apple silicon Desktop sets for all three listed builds. Other builds may be usable online. An unknown or mixed set waits for the host. Browser storage eviction and expiration can require an online visit. Text caching is opt-in. A device offline during revocation may still display previously saved text until expiry.

The [verification guide](CONTRIBUTING.md) covers isolated browser tests with multiple host versions and checks against packaged Desktop client files. WebKit and Chromium emulation do not exercise a physical phone, native Electron window, OS suspension or every network path. Check your deployment on the target devices before relying on mobile access.
