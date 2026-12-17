include $(TOPDIR)/rules.mk

LUCI_TITLE:=Unified network device inventory and reservations
LUCI_DEPENDS:=+luci-base +rpcd-mod-luci +ucode-mod-ubus +ucode-mod-uci +ucode-mod-fs +ip-bridge
LUCI_PKGARCH:=all
PKG_VERSION:=1.0.0
PKG_RELEASE:=1
PKG_LICENSE:=Apache-2.0

define Package/luci-app-device-manager/conffiles
/etc/config/device_manager
endef

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
