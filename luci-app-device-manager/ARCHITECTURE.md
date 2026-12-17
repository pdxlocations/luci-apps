# Design before implementation

Checked OpenWrt openwrt-25.12 ff0eef3 (dnsmasq.init, ipcalc.sh, iproute2 and rpcd packages), LuCI a82301f (40_dhcp.js, rpcd-mod-luci/src/luci.c, luci.mk, luci-base ACLs) and rpcd plugin.c and uci.c.

1. A short-lived rpcd executable in ucode collects one passive snapshot per refresh. It calls luci-rpc for configured lease files and host hints, netifd for live prefixes and hostapd for associations. Filter wireless UCI on the router. Never return keys. Keep FDB port learning separate from direct link evidence. Merge by MAC and sort in the browser. Cache IEEE prefixes on the client.
2. Pass the caller session to rpcd UCI for reads and staged edits. Session delta directory names can differ from session IDs. Use the native pending changes dialog for review, rollback and apply. Separate metadata from DHCP. Validate each requested edit against fresh data. No background writer.
3. Share subnet arithmetic and observed claims with allocation validation. Page large ranges. Descriptions are annotations only.
4. Accept optional associations from a trusted local collector. Keep remote credentials and network activity outside the snapshot request.
