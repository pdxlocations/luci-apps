#!/bin/sh
set -eu
node tests/model.cjs
node --check htdocs/luci-static/resources/view/network/device-manager.js
b=root/usr/libexec/rpcd/device-manager
ucode "$b" list
{ sed '/^try { print/,$d' "$b"; cat tests/backend.uc; } | ucode -
