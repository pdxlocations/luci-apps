'use strict';
'require view';
'require ui';
'require rpc';
'require request';
'require devices as dm';

const snapshot = rpc.declare({object:'device-manager',method:'snapshot',reject:true});
const fields=['mode','section','original','mac','name','ip','lease','network','label','end'];
const change=rpc.declare({object:'device-manager',method:'stage',params:fields,reject:true});
const readBackup=rpc.declare({object:'device-manager',method:'backup',reject:true});
const input=value=>E('input',{type:'text',value});
const field=(title,control)=>E('div',{class:'cbi-value'},[E('label',{class:'cbi-value-title'},text(title)),E('div',{class:'cbi-value-field'},control)]);
function download(name,content) {
	const url=URL.createObjectURL(new Blob([content],{type:'application/octet-stream'}));
	E('a',{href:url,download:name}).click();
	setTimeout(()=>URL.revokeObjectURL(url),10000);
}

const columns = {
	status:_('Status'), name:_('Device'), ip:_('Current IPv4'), reserved:_('Reserved IPv4'),
	mac:_('MAC'), vendor:_('Manufacturer'), network:_('Network / VLAN'), link:_('Connection'),
	ap:_('Access point'), dhcp:_('DHCP'), expiry:_('Lease expires'), seen:_('Last seen'), action:_('Actions')
};
const text = value => document.createTextNode(String(value ?? ''));
const button = (title,click) => E('button',{class:'btn cbi-button',type:'button',click},text(title));
function select(items,value,change) {
	const el = E('select',{change:ev=>change(ev.target.value)},items.map(([k,v])=>E('option',{value:k},text(v))));
	el.value = value;
	return el;
}
function report(err) {
	ui.addNotification(null,E('p',{},text(err.message || err)),'error');
}
function modal(title,nodes) {
	ui.showModal(title,[...nodes,E('div',{class:'right'},button(_('Close'),ui.hideModal))]);
}
function date(v) {
	return v === Infinity ? _('Unlimited') : v ? new Date(v).toLocaleString() : '—';
}

return view.extend({
	handleSave:null,handleSaveApply:null,handleReset:null,
	load() {
		return Promise.all([snapshot(),request.get(L.resource('device-oui.json'),{cache:true})
			.then(r=>r.json()).catch(()=>null)]);
	},
	render([initial,oui]) {
		const p = Object.assign({order:Object.keys(columns),hidden:[],sort:'name',dir:1,interval:'0'},
			JSON.parse(localStorage.getItem('dm.settings') || '{}'));
		const save = ()=>localStorage.setItem('dm.settings',JSON.stringify(p));
		const seen = JSON.parse(sessionStorage.getItem('dm.seen') || '{}');
		const body = E('div'), controls = E('div',{style:'display:flex;flex-wrap:wrap;gap:.4em;margin-bottom:1em'});
		let data,model,busy=false,timer;
		function update(s) {
			if (s.error) throw Error(s.error);
			data = s;
			model = dm.merge(data,oui || {},seen,Date.now());
			sessionStorage.setItem('dm.seen',JSON.stringify(seen));
			drawControls();
			draw();
		}
		async function refresh() {
			if (busy) return;
			busy=true;
			try { update(await snapshot()); }
			catch(e) { report(e); }
			finally { busy=false; }
		}
		function schedule() {
			clearInterval(timer);
			if (+p.interval) timer=setInterval(()=>{
				if (!body.isConnected) clearInterval(timer);
				else if (!document.hidden && !document.querySelector('body.modal-overlay-active')) refresh();
			},Math.max(30,+p.interval)*1000);
		}
		function preferences() {
			modal(_('Columns'),p.order.map((k,i)=>{
				const cb=E('input',{type:'checkbox',change:()=>{
					p.hidden=p.hidden.filter(x=>x!==k);
					if (!cb.checked) p.hidden.push(k);
					save(); draw();
				}});
				cb.checked=!p.hidden.includes(k);
				cb.disabled=['name','action'].includes(k);
				return E('div',{},[button('↑',()=>{
					if (i) p.order.splice(i-1,0,p.order.splice(i,1)[0]);
					save(); draw(); preferences();
				}),cb,text(' '+columns[k])]);
			}));
		}
		function drawControls() {
			function filter(key,title,items) {
				if (!items.some(([k])=>k===p[key])) p[key]='';
				return select([['',title],...items],p[key],v=>{p[key]=v;save();draw();});
			}
			const vendors = [...new Set(model.rows.map(r=>r.vendor).filter(Boolean))].sort();
			controls.replaceChildren(
				E('input',{type:'search',placeholder:_('Search devices'),value:p.q || '',input:e=>{p.q=e.target.value;save();draw();}}),
				filter('network',_('All networks'),data.nets.map(n=>[dm.label(n),dm.label(n)])),
				filter('status',_('All states'),[['Online',_('Online')],['Offline',_('Offline')],['Unknown',_('Unknown')]]),
				filter('kind',_('All devices'),[['Static',_('Static reservations')],['Dynamic',_('Dynamic leases')],
					['free',_('Without reservation')],['unnamed',_('Unnamed')],['mismatch',_('IP mismatch')],['issues',_('Warnings')]]),
				filter('link',_('All connections'),[['Wired',_('Wired')],['Wireless',_('Wireless')],['Unknown',_('Unknown')]]),
				filter('vendor',_('All manufacturers'),vendors.map(v=>[v,v])),
				button(_('Subnets'),()=>subnet()),button('CSV',()=>exportRows(true)),button('JSON',()=>exportRows(false)),
				...(writable?[button(_('Back up DHCP'),backup),button(_('Review / Save & Apply'),()=>ui.changes.init().then(()=>ui.changes.displayChanges()))]:[]),
				button(_('Columns'),preferences),button(_('Refresh'),refresh),
				select([['0',_('Manual')],['30','30 s'],['60','1 min'],['300','5 min']],p.interval,v=>{p.interval=v;save();schedule();})
			);
		}
		function filtered() {
			const q=(p.q || '').toLowerCase().trim();
			const value=r=>['ip','reserved'].includes(p.sort) ? dm.number(r[p.sort].split(',')[0]) : r[p.sort];
			return model.rows.filter(r=>['status','network','link','vendor'].every(k=>!p[k] || r[k]===p[k]) &&
				(!p.kind || ({Static:r.hosts.length,Dynamic:r.dhcp==='Dynamic',free:!r.hosts.length,
					unnamed:r.unnamed,mismatch:r.mismatch,issues:r.issues.size})[p.kind]) &&
				[r.mac,r.mac.replace(/:/g,''),r.name,r.ip,r.reserved,r.network,r.vendor,...r.hosts.map(h=>h.name),
					...r.leases.flatMap(l=>[l.hostname,l.ipaddr])].join(' ').toLowerCase().includes(q))
				.sort((a,b)=>p.dir*(typeof value(a)==='number' ? value(a)-value(b) : String(value(a)).localeCompare(value(b))));
		}
		const writable=L.hasViewPermission();
		async function stage(values) {
			if (busy) return;
			busy=true;
			try {
				const reply=await change(...fields.map(k=>values[k] || ''));
				if (!reply.ok) throw Error(reply.error || _('Staging failed'));
				ui.hideModal();
				await ui.changes.init();
				update(await snapshot());
			} catch(e) { report(e); }
			finally { busy=false; }
		}
		function edit(r,h) {
			const nets=data.nets.filter(n=>n.pools.length);
			let net=nets.includes(r.net)?r.net:nets[0];
			const name=input(h?.name || ''), lease=input(h?.leasetime || ''), mac=input(r.mac), ip=input(h?.ip || '');
			const picker=select(nets.map((n,i)=>[String(i),dm.label(n)]),String(nets.indexOf(net)),v=>{net=nets[v];});
			const suggest=()=>{ip.value=dm.suggest(net,model.claims) || '';};
			if (!h) suggest();
			const original={section:h?.['.name'],original:JSON.stringify(h)};
			const nodes=[field(_('DHCP hostname'),name),field(_('MAC address'),mac),field(_('Network'),picker),
				field(_('Reserved IPv4'),ip),button(_('Suggest available'),suggest),
				button(_('Use current IP'),()=>{ip.value=r.ip;}),
				field(_('Lease duration (e.g. 12h, infinite or blank)'),lease),
				E('p',{},text(_('Staging leaves the display alias on its original MAC. Check pending changes before applying.'))),
				button(_('Stage reservation'),()=>stage({...original,mode:'reserve',mac:mac.value,name:name.value,
					ip:ip.value,lease:lease.value,network:net?.id}))];
			if (h) nodes.push(button(_('Remove reservation'),()=>{
				if (confirm(_('Stage removal of this entire UCI host section, including its extra options?')+' '+h['.name']))
					stage({...original,mode:'remove'});
			}),E('pre',{},text(JSON.stringify(h,null,2))));
			modal(_('DHCP reservation'),nodes);
		}
		function details(r) {
			const nodes=[];
			if (writable) {
				const alias=input(r.alias);
				nodes.push(field(_('Display alias only (blank clears)'),alias),
					button(_('Stage alias'),()=>stage({mode:'alias',mac:r.mac,label:alias.value})));
				if (!r.hosts.length) nodes.push(button(_('Create reservation'),()=>edit(r)));
				for (const h of r.hosts)
					nodes.push(button(_('Edit reservation')+' '+h['.name'],()=>edit(r,h)));
			}
			nodes.push(E('h4',{},text(_('UCI host sections and observations'))),
				E('pre',{},text(JSON.stringify({reservations:r.hosts,leases:r.leases,observations:r.obs},null,2))));
			modal(_('Device')+' '+r.mac,nodes);
		}
				function subnet(n=data.nets.find(x=>x.pools.length) || data.nets[0],start=n?.lo) {
			if (!n) return report(_('No IPv4 interfaces available'));
			const picker=select(data.nets.map((x,i)=>[String(i),dm.label(x)]),String(data.nets.indexOf(n)),
				v=>subnet(data.nets[v]));
			const nodes=[picker,E('p',{},text(_('DHCP pools')+' · '+(n.pools.map(([a,b])=>dm.address(a)+' – '+dm.address(b)).join(', ') || '—')))];
			const from=input(dm.address(start)),to=input(dm.address(start)),label=input('');
			const ranges=data.ranges.filter(x=>dm.number(x.start)>=n.lo && dm.number(x.end)<=n.hi);
			if (writable) {
				nodes.push(field(_('From'),from),field(_('Through'),to),field(_('Range label (blank deletes exact range)'),label),
					button(_('Stage range'),()=>stage({mode:'range',ip:from.value,end:to.value,label:label.value})));
				for (const x of ranges) nodes.push(button(x.start+' – '+x.end+' · '+x.label,()=>{
					from.value=x.start;to.value=x.end;label.value=x.label;
				}));
			}
			const jump=input(dm.address(start));
			nodes.push(E('p',{},text(_('Available means no observed claim. Silent static devices may still use an address.'))),
				button('←',()=>subnet(n,Math.max(n.lo,start-64))),jump,button(_('Go'),()=>{
					const v=dm.number(jump.value);
					if (v>=n.lo && v<=n.hi) subnet(n,v);
				}),button('→',()=>subnet(n,Math.min(n.hi,start+64))));
			const rows=[];
			for (let v=start;v<=Math.min(n.hi,start+63);v++) {
				const ip=dm.address(v), owners=model.claims.get(ip), tags=[];
				if (v===n.lo || v===n.hi) tags.push(v===n.lo?_('Network'):_('Broadcast'));
				if (ip===n.gateway) tags.push(_('Router'));
				if (model.reserved.has(ip)) tags.push(_('Reserved'));
				if (data.leases.some(l=>l.ipaddr===ip && l.expires!==0)) tags.push(_('Leased'));
				if ((owners?.size || 0)>1 || model.reserved.get(ip)>1) tags.push(_('Conflict'));
				if (!tags.length) tags.push(owners?_('Observed'):_('Available'));
				if (n.pools.some(([a,b])=>v>=a && v<=b)) tags.push(_('Pool'));
				const names=[...(owners || [])].map(m=>model.rows.find(r=>r.mac===m)?.name || m);
				const labels=ranges.filter(x=>dm.number(x.start)<=v && dm.number(x.end)>=v).map(x=>x.label);
				rows.push(E('tr',{class:'tr'},[ip,tags.join(' · '),names.join(', '),labels.join(', ')].map(x=>E('td',{class:'td'},text(x)))));
			}
			nodes.push(E('table',{class:'table'},E('tbody',{},rows)));
			modal(_('Subnet utilization'),nodes);
		}

		function exportRows(csv) {
			const keys=['name','alias','mac','vendor','ip','reserved','network','status','link','ap','dhcp'];
			const rows=filtered().map(r=>Object.fromEntries(keys.map(k=>[k,r[k]])));
			const quote=v=>'"'+String(v).replace(/^[\s]*[=+@-]/,"'$&").replace(/"/g,'""')+'"';
			if (csv) download('devices.csv',[keys.join(','),...rows.map(r=>keys.map(k=>quote(r[k])).join(','))].join('\r\n'));
			else download('devices.json',JSON.stringify(rows,null,2));
		}
		async function backup() {
			try {
				const r=await readBackup();
				if (!r.content) throw Error(r.error || _('Backup unavailable'));
				download('dhcp.backup',r.content);
			} catch(e) { report(e); }
		}
		function cell(r,k) {
			if (k==='action') return button(_('Details'),()=>details(r));
			if (k==='seen'||k==='expiry') return text(date(r[k]));
			if (k==='name') return E('div',{},[text(r.name),...Array.from(r.issues,x=>E('small',{style:'display:block'},text('⚠ '+x)))]);
			if (k==='link' && r.port) return text(r.link+' · '+r.port);
			return text(r[k] || '—');
		}
		function draw() {
			const keys=p.order.filter(k=>!p.hidden.includes(k)), rows=filtered();
			const header=E('tr',{class:'tr table-titles'},keys.map(k=>E('th',{class:'th'},k==='action'?text(columns[k]):
				button(columns[k]+(p.sort===k?(p.dir>0?' ↑':' ↓'):''),()=>{
					p.dir=p.sort===k?-p.dir:1;p.sort=k;save();draw();
				}))));
			body.replaceChildren(E('p',{},text(rows.length+' / '+model.rows.length+' · '+_('Lease addresses do not prove connectivity.'))),
				...[...data.warnings,...(oui?[]:['OUI'])].map(w=>E('p',{class:'alert-message warning'},text(_('Unavailable source')+' · '+w))),
				E('div',{style:'overflow-x:auto'},E('table',{class:'table',style:'white-space:nowrap;font-size:90%'},[
					E('thead',{},header),E('tbody',{},rows.map(r=>E('tr',{class:'tr'},keys.map(k=>E('td',{class:'td',style:'padding:.35em'},cell(r,k))))))
				])));
		}
		update(initial);
		schedule();
		return E('div',{},[E('h2',{},text(_('Device Manager'))),controls,body]);
	}
});
