# Use an existing DeepSeek Harness Desktop host

English · [简体中文](DESKTOP.zh-CN.md)

Use this path to open the **same** sessions, workspaces, models and tools that are on your computer. Desktop remains the only DSH host. The Web client and relay can run together on Cloudflare or on a separate [Node server](README.md#self-hosting-and-connectivity).

> A paired browser has full DSH owner privileges, including files and terminal commands. Follow the [security model](SECURITY.md). Use a dedicated HTTPS site that you trust. A public Web publisher can change the code that handles your keys.

## Install the scoped npm bundle

Use a build that includes the Desktop setup panel. The 0.7.1 npm package logs a missing host configuration but leaves Desktop without settings even if the component is running. Upgrade just the plugin. The 0.7.1 Web app and relay remain compatible.

1. In **Plugins**, open the menu beside **Add plugin** and select **Install a third-party plugin**. Enter the full scoped package name in the release instructions or the absolute path to a verified **scoped npm bundle** `.tgz`. Keep local archives intact in a stable location. On macOS, select the file in Finder and press ⌥⌘C to copy its path. The npm bundle registers its own patch.
2. Click **Enable now**. The same panel is available under **Plugins → DSH Connect → Settings**, **Settings → DSH Connect** and **Hosts & devices** in the sidebar.
3. **First connection**. Under **Connect this computer**, enter the computer name, Web address and relay registration key. Leave the relay address empty for a combined deployment. For a separate relay, enter its WSS or HTTPS origin. Check the destination before entering your deployment's 64-character lowercase hexadecimal `RELAY_SECRET`. Keep it out of chat and public Web pages.
4. Choose **Review addresses**, then **Connect and save**. After registration, use **Local access → Create invite** to pair a phone. Scan the QR code and compare fingerprints. Back up the private directory at `${DSH_HOME:-$HOME/.dsh}/profiles/desktop/.dsh-connect` securely. Exclude it from sync and shared backups. Enabling the plugin alone creates no identity and starts no relay connection for a new user.

**Existing host**. Stop any process using the same identity. Set `CONNECT_DIR` in `${DSH_HOME:-$HOME/.dsh}/profiles/desktop/.env` to the original absolute path, then restart. It takes precedence over the default. Avoid reinitializing an existing or incomplete directory. To remove the npm bundle, use the uninstall action in Plugins and secure or retire the private identity separately.

### Edit an online or offline host

Open **Plugins → DSH Connect → Settings → Local access → Connection settings**. **Hosts & devices** in the sidebar uses the same form. Only the local Desktop owner can edit it.

- **Web app address** controls the site opened by new invites. Leave **Relay address** blank to follow the Web address or pin a separate HTTPS or WSS service. The form shows the resulting WebSocket destination. Check a new Web site yourself before switching. The plugin only checks the address format.
- **Registration key** always opens empty. A blank field keeps the current key for the same relay. Before changing keys, configure the relay to accept the replacement. The form updates just this computer and leaves the server and `server.json` alone. Renaming, pinning or unpinning the same destination, and changing the key on the same relay can keep a live connection.
- **A different relay** requires its own key. This includes moving the Web site when the relay follows Web. Close remote pages using the relay before switching, then check both destinations and confirm. Revoke any unused invite or let it expire before changing either destination. Paired devices stay authorized.
- **Phones** retain the previous relay address. Choose **Create invite**, open the QR link in the same phone browser and confirm the host fingerprint. The current Web client registers a new device. A new Web site cannot read the original site's credentials or cache. Revoke obsolete devices once the new connection works. Keep the previous addresses and key so you can switch back in the same form.
- **If saving fails**, the previous configuration remains in place. A late failure during the switch triggers reconnection to the previous relay. You can correct the settings even if the original service is offline. Clear `HOST_RELAY` or `DIRECT_ONLY=1` and restart Desktop if either controls the transport.

The following steps are for the original `dsh-connect-0.7.2.tgz` file distributed on GitHub Releases. Choose only one installation method.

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
  "$DSH_CLI" plugin --profile desktop add "$PWD/dsh-connect-0.7.2.tgz"
MANAGE="$PROFILE/node_modules/dsh-connect/manage.js"
```

The bundled launcher can manage Desktop's reserved profile. A global npm CLI cannot. An installation message about a plain dependency without a `dsh.bundle` is expected. Use the following explicit plugin entry to activate it.

1. Set `CONNECT_DIR` to an **absolute private directory outside the project, app and node_modules**. If already paired, use the original directory containing `host.json` and `devices.json`. In your terminal export the same value for every management command. The example below is for a new directory.

   ```sh
   export CONNECT_DIR="$HOME/.dsh-connect"
   ```

   In `$PROFILE/.env` add or update just one line, `CONNECT_DIR=<absolute path>`, replacing the placeholder with the fully expanded path. Quote spaces. Keep all existing settings. Inherited environment values take precedence. Never put the relay secret in the patch or the Web client.

2. **Only for a new host identity**, initialize it once. For an existing relay, supply its private 64-character lowercase hexadecimal registration token in the `RELAY_SECRET` environment using a secure method. Without that token a new registration will not match the existing relay. If you just initialized a Cloudflare deployment with the same private directory, skip this step.

   ```sh
   node "$MANAGE" init https://app.example.org Studio
   unset RELAY_SECRET
   ```

   Use your actual Web origin. If the relay is separate, run `node "$MANAGE" set relay wss://relay.example.org` with your relay origin. The generated `plugin.yml` is for a separate Web launcher. Desktop uses its own patch.

3. Merge this single entry into the existing top-level YAML array in `$PROFILE/cordis.patch.yml`. Preserve all other entries. If the array is empty (`[]`), replace that empty array. Keep a single `dsh-connect` entry on upgrades.

   ```yaml
   - insert:
       - id: dsh-connect
         name: dsh-connect
   ```

4. Start Desktop normally. Confirm that it opens your usual workspace. Existing pairings should reconnect at the original HTTPS address. For a new device, use Local access or the CLI below. To check that both surfaces show the same session, compare the session ID in each UI. Keep identifiers private.

## Manage access

Desktop verifies its local owner through the app’s own login. Use **Hosts & devices → Local access** to create or revoke invitations and manage devices. The original file package also supports the following CLI commands without starting another DSH process.

```sh
node "$MANAGE" list
node "$MANAGE" invite --no-print
node "$MANAGE" revoke invite
node "$MANAGE" revoke DEVICE_PUBLIC_KEY
```

Run only the command you need. The invitation writes `pair.png` and `invite.txt` in `CONNECT_DIR`. Use it once within ten minutes, check the fingerprint and delete both files afterwards. Creating another invitation invalidates the previous one. On iOS, install the clean site first and paste the invitation inside the installed app. Revoking access stops new authenticated use. A previously saved offline copy can remain until the device contacts the host or the display cache expires.

## Update or roll back

Fully quit Desktop. Keep the same private directory, Web origin and profile. Repeat the bundled `plugin --profile desktop add` command with the new tarball, or with the previous verified tarball to roll back. Keep the previous package available. Restart Desktop. Do not copy a host identity to a second running instance. To uninstall, quit Desktop, remove just the Connect entry from the patch, then run `"$DSH_CLI" plugin --profile desktop remove dsh-connect`. Keep the private backup secured or retire the identity intentionally.
