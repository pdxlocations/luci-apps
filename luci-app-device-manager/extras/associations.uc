#!/usr/bin/ucode -S
'use strict';
const bus = require('ubus').connect();
let stations = [];
for (let name in bus.list()) {
	if (index(name,'hostapd.') != 0) continue;
	let clients = bus.call(name,'get_clients',{})?.clients;
	if (!clients) die('Cannot read clients');
	for (let m,c in clients)
		if (c.assoc || c.authorized) push(stations,{mac:m,radio:substr(name,8)});
}
print(sprintf('%J',stations));
