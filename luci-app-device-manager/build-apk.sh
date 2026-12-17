#!/bin/sh
# Standalone build for machines with apk-tools 3 already available.
set -eu
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/files/www" "$tmp/map/etc"
cp -R root/* "$tmp/files/"
cp -R htdocs/* "$tmp/files/www/"
find "$tmp/files" -type d -exec chmod 755 {} +
find "$tmp/files" -type f -exec chmod 644 {} +
chmod 755 "$tmp/files/usr/libexec/rpcd/device-manager"
cat > "$tmp/post" <<'POST'
#!/bin/sh
[ -n "$IPKG_INSTROOT" ] || {
    rm -f /tmp/luci-indexcache.*
    /etc/init.d/rpcd reload
}
exit 0
POST
mkdir -p ../dist
apk --root "$tmp/map" mkpkg --no-xattrs --info name:luci-app-device-manager --info version:1.0.0-r1 \
 --info arch:noarch --info license:Apache-2.0 --info 'description:LuCI Device Manager' \
 --info 'depends:luci-base rpcd-mod-luci ucode-mod-ubus ucode-mod-uci ucode-mod-fs ip-bridge' \
 --script post-install:"$tmp/post" --script post-upgrade:"$tmp/post" \
 --files "$tmp/files" --output "$PWD/../dist/luci-app-device-manager-1.0.0-r1.apk"
file="$PWD/../dist/luci-app-device-manager-1.0.0-r1.apk"
apk verify --allow-untrusted "$file"
apk adbdump "$file" > "$tmp/metadata"
if grep -E '(user|group): ' "$tmp/metadata" | grep -v ': root$'; then
 echo "Run the build under fakeroot with root ownership." >&2
 exit 1
fi
