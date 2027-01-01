# Connect and share hosts in DeepSeek Harness Desktop

English · [简体中文](DESKTOP.zh-CN.md)

Connect to trusted DSH hosts and optionally share this computer. The relay and Web App can be deployed separately. Pairing grants owner privileges, including file and terminal access.

> A paired browser has full DSH owner privileges, including files and terminal commands. Follow the [security model](SECURITY.md). Use a dedicated HTTPS site that you trust. A public Web publisher can change the code that handles your keys.

## Install in Desktop

1. Choose **Plugins → Add plugin → Install a third-party plugin**. Enter the full scoped name in the release notes or the absolute path to the verified scoped bundle's `.tgz` file. Keep the archive intact at a stable path. On macOS, select it in Finder and press ⌥⌘C to copy the path.
2. Choose **Enable now**. Open **Hosts** at the bottom of the sidebar. An enabled plugin may resume automatically after an update.

When you install by npm name, use **Plugins → DSH Connect → Version information** to check for updates and confirm an available upgrade in DSH 0.4.0-rc.2. A file installation needs the next verified scoped archive. If 0.7.2 is blocked, install the updated scoped bundle in the same profile. Preserve your existing data and compatibility checks.

### Connect to another computer

Open **Hosts → Add host** and paste the one-time code or invite link from the other computer. For the first host the field is already open. Compare the fingerprint with the one on that computer before confirming. No relay setup or Web App address is required on the receiving device. Desktop starts on Local and remembers your last session per pairing. It pauses input during an outage. Save work before switching to another computer.

DSH 0.4.0-rc.1 and rc.2 can connect in either direction. Later 0.4.x releases can install the plugin and must provide the required workspace modules. It runs official UI modules from the installed DSH in an isolated context. It excludes third-party remote interfaces, remote plugin installation and the native local directory picker. The independent Web App has its own device grants.

### Let another device connect to this computer

1. **On the same trusted LAN**, choose **Hosts → Connect to this computer**, select the private IPv4 network if prompted and enable LAN access. Paste the code into DSH Desktop on a second computer on the same subnet. No relay or Web site is required. Enabling the plugin alone opens no LAN port.
2. **For a phone or a different network**, paste the whole private `dsh-relay:` address in **Plugins → DSH Connect → Settings**. Confirm the public destinations before saving. The plugin checks registration before applying the change. For an older relay, use the original setup code or enter a separate key in **More options**.
3. Open **Hosts → Connect to this computer**. On the phone, open a trusted HTTPS Web App, choose **Add host → Scan QR code**, or choose a QR image. Check the fingerprint before confirming. Only a link that opens a specific Web App from the system camera needs a site address. Existing sites and links are supported. Keep Desktop running. You can turn LAN access off here. The plugin tries the available direct routes on connection and recovery, then uses encrypted relay transport when configured.

### Add another host to the same relay

On an already configured Desktop, choose **More options → Copy private relay address** in the plugin settings and confirm. Alternatively, in the original deployment directory run `node manage.js relay-address --copy` with the same private directory. For 0.7.x on macOS, use `node manage.js relay-code | pbcopy`. The old code works on both versions. A public URL or the hash in Cloudflare alone cannot authorize another host.

Keep this long-lived address private. Use a trusted clipboard and clear it after use. Each new host has its own identity and paired devices. For a phone, use only a single-use invitation.

### Upgrade and change addresses

- Keep `${DSH_HOME:-$HOME/.dsh}/profiles/desktop/.dsh-connect`. An absolute `CONNECT_DIR` takes precedence. To reuse a different original directory, specify it in the Desktop profile’s `.env` and restart. Avoid reinitialization and concurrent use of one host identity.
- For old Web-only configurations, the plugin reads the original origin as the relay and pins it on the first edit. Editing or clearing Web only affects future invitations. The host identity, device grants and live relay remain intact. Existing phones can keep using their original Web origin. A new origin needs its own pairing. Old shortcuts contain no device credential, so request a fresh invite on first in-app use.
- For the same relay, leave the replacement key blank to keep the saved key. To change relay, disconnect clients using it, revoke unused invitations and confirm the destination with its key. A failed registration leaves the old configuration intact. Each device needs a new invitation to learn a new address. In the same profile or Web origin, **Update host** keeps an active device grant. A revoked key stays revoked. Keep your previous address and key for rollback.
- Back up the private directory before downgrading. Versions that require a relay and Web origin cannot open a LAN-only profile. Use a matching backup and a trusted original site.

The following steps are for the original `dsh-connect-0.10.0.tgz` file distributed on GitHub Releases. Choose only one installation method.

## Prepare for the original file package

- Check the version and build against [supported releases](RELEASE.md). The commands below target the standard macOS installation. The browser runtime has fixed offline pins for the named npm and macOS Apple silicon builds. Other Desktop packages need separate verification.
- Start Desktop once if it has never been used. Fully quit it, including the background process. Back up the original DSH home and the private Connect directory separately. Preserve the same OS account, DSH home, profile, data directories and browser origin. Stop any previous process that registers the same host identity and disable its auto-restart.
- Use the existing Web address and relay if you have them. For a new deployment, follow the Web and server setup in the [README](README.md) and **skip the standalone host step**. Never run `npm run host`, `start.js` or `dsh web` alongside Desktop for this setup.
- Download the plugin tarball and SHA-256 list from the same release. Verify the hash. Keep the tarball in a stable path outside the installation and profile. The package manager records a file dependency. Use Node.js 24.22.3 or later in the 24.x line or 26.13.1+ for the management commands.

## Install in the original profile

In a terminal in the directory containing the verified tarball, set these shell variables. If your app uses a custom home, set the same `DSH_HOME` in this terminal first. If either file check fails, stop and locate the existing app and profile.

```sh
DSH_CLI="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"
PROFILE="${DSH_HOME:-$HOME/.dsh}/profiles/desktop"
test -x "$DSH_CLI" && test -f "$PROFILE/package.json" &&
  "$DSH_CLI" plugin --profile desktop add "$PWD/dsh-connect-0.10.0.tgz"
MANAGE="$PROFILE/node_modules/dsh-connect/manage.js"
```

The bundled launcher can manage Desktop's reserved profile. A global npm CLI cannot. An installation message about a plain dependency without a `dsh.bundle` is expected. Use the following explicit plugin entry to activate it.

1. Set `CONNECT_DIR` to an **absolute private directory outside the project, app and node_modules**. If already paired, use the original directory containing `host.json` and `devices.json`. In your terminal export the same value for every management command. The example below is for a new directory.

   ```sh
   export CONNECT_DIR="$HOME/.dsh-connect"
   ```

   In `$PROFILE/.env` add or update just one line, `CONNECT_DIR=<absolute path>`, replacing the placeholder with the fully expanded path. Quote spaces. Keep all existing settings. Inherited environment values take precedence. Never put the relay secret in the patch or the Web client.

2. **Only for a new host identity**, initialize it once with a verified address in a private file. Skip this step when reusing a private directory. Delete the file after use.

   ```sh
   node "$MANAGE" init --relay-address Studio < relay-access.txt
   ```

   The private address includes the optional Web origin. To change future invitation links, run `node "$MANAGE" set url https://app.example.org`.

3. Merge this single entry into the existing top-level YAML array in `$PROFILE/cordis.patch.yml`. Preserve all other entries. If the array is empty (`[]`), replace that empty array. Keep a single `dsh-connect` entry on upgrades.

   ```yaml
   - insert:
       - id: dsh-connect
         name: dsh-connect
   ```

4. Start Desktop normally. Confirm that it opens your usual workspace. Existing pairings should reconnect at the original HTTPS address. For a new device, use **Settings → DSH Connect** or the CLI below. To check that both surfaces show the same session, compare the session ID in each UI. Keep identifiers private.

## Manage access

Desktop verifies the local owner through its own login. In the scoped npm bundle, issue invitations under **Hosts → Connect to this computer** and review or revoke access in **Plugins → DSH Connect → Settings**. The original file package places these controls under **Settings → DSH Connect**. Its CLI works without starting another DSH process.

```sh
node "$MANAGE" list
node "$MANAGE" invite --no-print
node "$MANAGE" revoke invite
node "$MANAGE" revoke DEVICE_PUBLIC_KEY
```

Use only the commands you need. The CLI writes `invite.txt` and, when the invitation supports a Web client and fits a QR code, `pair.png`. Delete them after use. A new invitation invalidates the previous one. On iOS, install the Home Screen app before pairing inside it. Revocation prevents future access. Cached material on an offline device can remain until it expires.

## Update or roll back

Fully quit Desktop. Keep the same private directory, Web origin and profile. Repeat the bundled `plugin --profile desktop add` command with the new tarball, or with the previous verified tarball to roll back. Keep the previous package available. Restart Desktop. Do not copy a host identity to a second running instance. To uninstall, quit Desktop, remove just the Connect entry from the patch, then run `"$DSH_CLI" plugin --profile desktop remove dsh-connect`. Keep the private backup secured or retire the identity intentionally.
