# DSH Connect 0.7.2

English · [简体中文](RELEASE.zh-CN.md)

## Desktop connections and optional sharing

- Installing the scoped npm bundle and choosing **Enable now** restores the plugin settings and one **Hosts** entry at the bottom of the sidebar. Use the local row to let other devices connect. Use **Add host** for an incoming invitation.
- With official DSH 0.4.0-rc.1 (`ffc697b`) on both ends, paste a code or old link in **Add host**. Open the remote workspace inside DSH. Desktop starts on Local, saves session selection per pairing and retries the same host after a transient outage. Save drafts before switching.
- Relay setup is optional. Paste a private setup code into **Relay** or enter the address and key separately. The receiving device only needs a one-use invitation. The Web App reads QR codes from a camera or image without a Web origin in the invite. A site address is useful for links opened with the system camera.
- Connect tries authorized Desktop LAN access and configured WSS first. WebRTC signaling and encrypted relay fallback are available with a relay. LAN access is opt-in, requires a trusted IPv4 subnet and is independent of relay registration. Existing direct-only or relay-only restrictions remain until reset.
- Update saved addresses with a new invitation from the same host. Existing authorized devices keep their key. A revoked key cannot be re-enabled with this update.
- Keep the original directory, host identity and Web origin while upgrading the [scoped plugin](DESKTOP.md). Existing links and devices remain valid. An old Web client needs the original link format. Update Web to paste a bare code. Legacy Web shortcuts have no Desktop grant.

## Supported hosts

The Web client uses the official DSH 0.4.0-rc.1 runtime. It admits these host releases after authentication and checks the commit as well as the version.

| DSH host | Build | Support |
| --- | --- | --- |
| 0.4.0-rc.1 | `ffc697b` | Current Web release |
| 0.3.0-rc.5 | `2166715` | Compatible host |

Switching between the two keeps the same document, React root, sidebar and module loader. The host still determines the available tools and plugins. Other releases require a compatibility review. Do not edit the version marker to admit an unknown build.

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

- `dsh-connect-0.7.2.zip` contains the source and lockfile for the [Cloudflare and Node setup](README.md).
- `dsh-connect-0.7.2.tgz` contains the host plugin and compiled settings UI. Use it as a file dependency in [Desktop](DESKTOP.md) or a separate standalone DSH project. The package is marked private to prevent unintended registry publication.
- `dsh-connect-web-0.7.2.zip` contains only the static Web deployment. Serve its contents at the root of a dedicated HTTPS site. The relay and host are separate services.

Obtain `SHA256SUMS` from a trusted release. With all three files in one directory, use `sha256sum -c SHA256SUMS` on Linux or `shasum -a 256 -c SHA256SUMS` on macOS. For a single file, compare its SHA-256 to the matching line.

## Online and offline compatibility

Online access requires the exact host release and commit listed above, a compatible profile and the Connect plugin. An existing Desktop installation manages devices in its own profile. Keep a single DSH process for that profile.

Offline startup additionally requires a previous successful connection at the same origin, a saved index and a complete match to one pinned set of 21 client modules. This release includes the npm and macOS Apple silicon Desktop sets for both versions. Other builds may be usable online. An unknown or mixed set waits for the host. Browser storage eviction and expiration can require an online visit. Text caching is opt-in. A device offline during revocation may still display previously saved text until expiry.

The [verification guide](CONTRIBUTING.md) covers isolated browser tests with both host versions and checks against packaged Desktop client files. WebKit and Chromium emulation do not exercise a physical phone, native Electron window, OS suspension or every network path. Check your deployment on the target devices before relying on mobile access.
