'use strict';
'require baseclass';

function normalize(value) {
	const s = String(value || '').replace(/[:.\-]/g, '').toUpperCase();
	return /^[A-F0-9]{12}$/.test(s) && !/^0+$/.test(s) && !(parseInt(s.slice(0,2),16)&1)
		? s.match(/../g).join(':') : '';
}

function number(s) {
	const parts = String(s).split('.');
	return parts.length === 4 && parts.every(x => /^\d+$/.test(x) && +x < 256)
		? parts.reduce((n,x) => 256*n + Number(x),0) : -1;
}

function address(n) {
	return [24,16,8,0].map(b => (n >>> b) & 255).join('.');
}

function label(n) {
	return [n.id, n.ssid, n.vlan && 'VLAN ' + n.vlan, address(n.lo)+'/'+n.prefix].filter(Boolean).join(' · ');
}

function merge(data, oui, seen, now) {
	const rows = new Map(), claims = new Map(), reserved = new Map();
	function get(m) {
		const key = normalize(m);
		if (!key) return;
		if (!rows.has(key)) rows.set(key,{mac:key,hosts:[],leases:[],obs:[],issues:new Set()});
		return rows.get(key);
	}
	function claim(ip, owner) {
		if (number(ip)<0) return;
		if (!claims.has(ip)) claims.set(ip,new Set());
		claims.get(ip).add(owner);
	}
	for (const n of data.nets) claim(n.gateway,'router');
	for (const h of data.hosts) {
		const keys = new Set(String(h.mac || '').split(/[,\s]+/).map(normalize).filter(Boolean));
		for (const m of keys) get(m).hosts.push(h);
		if (number(h.ip)<0) continue;
		reserved.set(h.ip,(reserved.get(h.ip)||0)+1);
		for (const m of keys.size ? keys : [h['.name']]) claim(h.ip,m);
	}
	for (const l of data.leases) {
		if (l.expires === 0) continue;
		const r = get(l.macaddr);
		if (r) r.leases.push(l);
		claim(l.ipaddr,r?.mac || '?');
	}
	for (const o of data.observations) {
		const r = get(o.mac);
		if (!r) continue;
		r.obs.push(o);
		if (o.state !== 'FAILED') claim(o.ip,r.mac);
	}
	for (const m of Object.keys(data.aliases || {})) get(m);
	for (const [mac,r] of rows) {
		const {hosts,leases,obs,issues} = r;
		const live = obs.filter(o => o.state === 'REACHABLE' || o.ap);
		const prior = seen[mac];
		const failed = prior && now-prior.time<3600000 && (obs.some(o => o.state === 'FAILED' && o.ip === prior.ip) || (data.failures?.includes(prior.ip) && claims.get(prior.ip)?.size===1 && claims.get(prior.ip).has(mac)));
		const ip = live.find(o => number(o.ip)>=0)?.ip || leases[0]?.ipaddr ||
			obs.find(o => number(o.ip)>=0 && o.state !== 'FAILED')?.ip || '';
		if (live.length) seen[mac] = {time:now,ip};
		r.status = live.length ? 'Online' : failed ? 'Offline' : 'Unknown';
		r.seen = seen[mac]?.time || 0;
		r.ip = ip;
		r.reserved = hosts.map(h => h.ip).filter(Boolean).join(', ');
		r.alias = data.aliases?.[mac] || '';
		const local = parseInt(mac.slice(0,2),16)&2;
		const vendor = !local && oui[mac.replace(/:/g,'').slice(0,6)];
		r.vendor = local ? _('Locally administered') : vendor || '';
		const name = r.alias || hosts.find(h => h.name)?.name || leases.find(l => l.hostname && l.hostname !== '*')?.hostname || obs.find(o => o.name)?.name;
		r.unnamed = !name;
		r.name = name || (vendor ? vendor+' '+mac.slice(-5) : _('Unknown device'));
		r.net = data.nets.find(n => number(ip)>=n.lo && number(ip)<=n.hi) ||
			data.nets.find(n => obs.some(o => o.network===n.id || o.dev===n.dev || (o.vlan && o.vlan===n.vlan))) ||
			data.nets.find(n => hosts.some(h => number(h.ip)>=n.lo && number(h.ip)<=n.hi));
		r.network = r.net ? label(r.net) : '';
		r.ap = obs.find(o => o.ap)?.ap || '';
		r.link = r.ap ? 'Wireless' : obs.some(o => o.wired) ? 'Wired' : 'Unknown';
		r.port = obs.find(o => o.port)?.port;
		r.dhcp = hosts.length ? 'Static' : leases.length ? 'Dynamic' : '—';
		r.expiry = leases.length ? leases[0].expires === false ? Infinity : now+leases[0].expires*1000 : 0;
		if (hosts.length>1) issues.add(_('Duplicate MAC reservation'));
		for (const h of hosts) {
			if (!h.name || !/^[a-z\d]([a-z\d-]{0,61}[a-z\d])?$/i.test(h.name)) issues.add(_('Missing or invalid DHCP hostname'));
			const v = number(h.ip);
			if (v<0) continue;
			if (ip && ip!==h.ip) { r.mismatch = true; issues.add(_('IP mismatch')); }
			if (reserved.get(h.ip)>1) issues.add(_('Duplicate reserved IP'));
			if (!r.net || v<=r.net.lo || v>=r.net.hi) issues.add(_('Outside expected subnet'));
			if (data.nets.some(n => n.pools.some(([a,b]) => a<=v && v<=b))) issues.add(_('Info · inside DHCP pool'));
		}
		if ([...hosts.map(h=>h.ip), ...leases.map(l=>l.ipaddr), ...obs.map(o=>o.ip)].some(x=>claims.get(x)?.size>1))
			issues.add(_('Address conflict'));
		if (!name && !hosts.length) issues.add(_('Missing name'));
	}
	return {rows:Array.from(rows.values()),claims,reserved};
}

function suggest(net,claims) {
	if (!net) return;
	for (const pool of [false,true]) {
		for (let v=net.lo+1;v<net.hi;v++) {
			const inside=net.pools.find(([a,b])=>v>=a && v<=b);
			if (inside && !pool) { v=inside[1]; continue; }
			if (!claims.has(address(v))) return address(v);
		}
	}
}

return baseclass.extend({suggest,normalize,number,address,label,merge});
