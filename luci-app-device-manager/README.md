# Device Manager for OpenWrt 25.12

Open **Network → Device Manager** on the router that runs dnsmasq. The default view reads a single snapshot. No service starts at boot. Installation adds the app, its own configuration file and the required dependencies. The package refreshes rpcd and the LuCI menu cache. It does not write DHCP, network, DNS, firewall or wireless configuration, touch leases, or restart interfaces.

## Install and verify

Use a spare 25.12.x system first. The standalone build is unsigned. Obtain the APK and checksum from a trusted checkout. An unsigned package can run code as root. Use the per-command trust exception only for an artifact you built or verified. Check that LuCI and dnsmasq are already installed. The dependencies include ip-bridge and standard LuCI ucode modules. For a disconnected router, preinstall these from its matching release and architecture.

On your computer, from the repository root, set ROUTER to the main router's hostname or IP.

```sh
cd dist
shasum -a 256 -c SHA256SUMS
ssh "root@$ROUTER" 'cat /etc/config/dhcp' > dhcp.before
cat luci-app-device-manager-1.0.0-r1.apk | ssh "root@$ROUTER" 'cat > /tmp/device-manager.apk'
ssh "root@$ROUTER" 'apk add --allow-untrusted /tmp/device-manager.apk'
ssh "root@$ROUTER" 'cat /etc/config/dhcp' | cmp dhcp.before -
ssh "root@$ROUTER" 'ubus -v list device-manager'
```

Protect the backup. The last command should show snapshot, stage and backup. Log back in to refresh session ACLs and reload the browser. If needed run `/etc/init.d/rpcd reload` on the router and check `logread -e rpcd`. Calling snapshot from a plain shell without a LuCI session is intentionally rejected.

## Use and recovery

* Sort with a column heading. Use **Columns** to hide or move fields. Filters, search, ordering and refresh interval persist per browser origin. Refresh is manual by default. Automatic refresh pauses in hidden tabs. CSV and JSON export the filtered rows. CSV neutralizes formula prefixes.
* Use **Details** to see the UCI host data including untouched options and the underlying observations. After staging, this shows the session version. **Back up DHCP** downloads the committed file byte for byte, excluding pending changes. Keep a backup before applying.
* **Stage alias** changes only device_manager metadata. Clear it with an empty value. Aliases follow the original MAC. A DHCP hostname is a separate single label. Create a reservation using the suggestion, current address or another address on the selected live DHCP interface. A pool overlap is informational. Duration examples include 12h and infinite. Clearing an existing duration restores the default.
* Staging checks a fresh snapshot. Each action writes a UCI session delta. **Review / Save & Apply** opens LuCI's native changes dialog. Review **all** pending changes, including other tabs. Apply only after checking conflicts and the backup. Normal OpenWrt apply can reload affected services. Revert discards pending changes across that LuCI session. Refresh after reverting. If staging or refresh fails, inspect pending changes before retrying. Avoid concurrent administrators editing the same reservations. A snapshot cannot lock out another session or a new lease between validation and apply.
* For recovery after apply, compare the saved file with current settings, then restore affected host options in Network → DHCP and DNS. A whole-file restore can discard unrelated edits. The app never performs one automatically.
* **Subnets** displays 64 addresses per page. Jump to a full IPv4 address. Add inclusive full-address ranges with display labels. Select a saved range and clear its label to remove it. Labels never reserve addresses. Gateways and observed or reserved infrastructure appear in the grid. A silent static device may occupy an apparently available address.
* The app grants UCI access at the two configuration-file boundaries required for native staging. Give write access only to administrators already trusted to edit DHCP. It grants no general command execution, network or wireless write permission. The standard UCI API and other LuCI pages remain independent of this app's validation.

## Evidence and limits

The source data comes from rpcd-mod-luci, UCI, netifd, hostapd, the kernel neighbor table (including IPv6) and bridge FDB. No subnet probes are sent. Host hints can use the router's configured DNS resolver. The bundled [IEEE MA-L registry](https://standards-oui.ieee.org/oui/oui.csv) contains only prefixes and organization names. LuCI loads it locally once per page with browser caching. Locally administered MACs have no vendor inference. Shorter manufacturer assignments within a prefix are not resolved.

A reachable neighbor or associated station is positive evidence. A recent observation followed by a failed neighbor lookup for that IP can indicate offline. Missing Wi-Fi, a lease or FDB entry alone leaves status unknown. Last seen is the observation time in this browser tab. Current IPv4 prefers a reachable neighbor, then an unexpired lease, then a cached neighbor. A stale neighbor or old lease may flag a possible conflict. Details shows all observations. Only valid unicast MACs become rows. IP-only reservations still block allocation. Multi-MAC host sections can appear under several MACs and should be edited on the standard DHCP page. Complex host rules, wildcard MACs, nonstandard pools, disconnected interfaces and overlapping subnets need manual review. Network discovery uses active netifd IPv4 prefixes, device VLAN IDs or dotted DSA devices, SSIDs and dnsmasq start/limit settings. Suggestions prefer addresses outside pools.

Bridged clients are ambiguous. To classify known direct Ethernet connections, optionally add one `list wired_port 'PORT_NAME'` per trusted edge port under `config settings 'main'` in /etc/config/device_manager. Never include an AP uplink or a trunk. A Wi-Fi association takes precedence.

## Optional satellite AP

No second LuCI installation is required. The optional examples are outside the APK. Nothing connects until you configure and run them. The main router remains the only DHCP authority.

1. Copy extras/associations.uc to /usr/libexec/dm-associations on the AP, executable and owned only by root. It needs ucode-mod-ubus and hostapd. Test it locally. It prints an array of associated MACs and radio names.
2. Use a dedicated SSH key on the main router. On the AP restrict that public key to the forced command with forwarding and PTY disabled. For example, prefix its authorized_keys line with `command="/usr/libexec/dm-associations",no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty`. Confirm the SSH server supports these restrictions and that arbitrary commands are denied. Never use an unrestricted administrator key.
3. The sample collector uses an OpenSSH client with a verified, pinned host key. Create /etc/device-manager-ssh on the main router with the following settings, replacing AP_HOST and pinning the independently verified AP key in the indicated known_hosts file. Protect private keys with mode 0600.

```
Host satellite
    HostName AP_HOST
    User root
    IdentityFile /root/.ssh/device-manager
    IdentitiesOnly yes
    UserKnownHostsFile /etc/device-manager-known-hosts
    ClearAllForwardings yes
```

4. Install extras/collect as /usr/libexec/dm-collect on the main router, mode 0700. Run it manually and inspect /var/run/device-manager/satellite.json. Optionally schedule it once a minute with cron. The app reads root-owned JSON files in that directory for at most 90 seconds. The filename identifies the AP. Additional collectors can write separate files atomically. A failed poll expires to unknown without blocking the page. This discovers stations on configured APs only.

## Build

From the root of an unpacked official 25.12.x Linux SDK with its matching feeds, set APP to the absolute path of this package directory.

```sh
./scripts/feeds update -a
./scripts/feeds install luci-base rpcd-mod-luci
cp -R "$APP" package/luci-app-device-manager
make defconfig
make package/luci-app-device-manager/compile V=s
find bin/packages -name 'luci-app-device-manager-*.apk'
```

The OpenWrt build uses luci.mk and PKGARCH all. The repository workflow uses the 25.12 SDK and uploads the APK and SHA256SUMS on manual runs and v-prefixed tags. It does not publish a release automatically.

For a standalone unsigned build on Linux with apk-tools 3.0.5 and fakeroot, run `fakeroot ./build-apk.sh` from this directory. This assembles the same raw root and htdocs payload with a minimal rpcd reload hook. The local macOS test build used OpenWrt's hash-verified apk-tools 3.0.5 source with ownership normalized to root in the temporary mkpkg tool because macOS returns host user and group names. The build script checks the resulting ownership. Use the SDK for releases.

## Tests and removal

Run `tests/run.sh` with Node 22 and ucode with fs support. For the browser fixture install jsdom 26 in a temporary directory and run `NODE_PATH=/path/to/node_modules node tests/view.cjs`. These are development tools only. Tests cover merging, status, conflicts, VLANs, pools, backend staging with a fake bus and UI interactions. Local APK installation/removal used a temporary user-mode database with placeholder dependencies and scripts disabled. Real router services, the remote SSH setup and the hosted SDK workflow require separate verification.

To uninstall, first resolve pending changes. Remove any optional collector schedule, helper scripts and dedicated SSH key authorization you installed. On the router run the following commands.

```sh
apk del luci-app-device-manager
rm -f /tmp/luci-indexcache.*
/etc/init.d/rpcd reload
```

Modified /etc/config/device_manager metadata may be retained by APK. Save it if needed. Removing the app leaves applied DHCP reservations intact.
