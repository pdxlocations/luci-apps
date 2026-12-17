function check(ok) { if (!ok) die('Assertion failed'); }
let cfg = {foreach:(file,kind,fn)=>{ if (kind=='wifi-iface') fn({network:'lab',ssid:'Test'}); }};
let bus = {call:()=>({interface:[
	{interface:'lab',device:'br-test.42','ipv4-address':[{address:'10.0.0.1',mask:24}]},
	{interface:'b',device:'br-test.7','ipv4-address':[{address:'172.16.0.1',mask:23}]}
]})};
let nets = networks(bus,cfg,{test:{'.type':'dhcp',interface:'lab',start:'100',limit:'150'}});
check(nets[0].vlan=='42' && nets[0].ssid=='Test' && nets[1].vlan=='7');
check(nets[0].pools[0][1]==ip('10.0.0.249'));
check(nets[1].hi==ip('172.16.1.255'));
check(mac('0011.22ab.3355')=='00:11:22:AB:33:55');
let s={hosts:[{'.name':'test',ip:'10.0.0.3',mac:['00:11:22:33:44:55'],foo:'bar'}],
	nets,observations:[{ip:'10.0.0.4',mac:'00:11:22:00:00:01'}],leases:[{ipaddr:'10.0.0.5',macaddr:'00:11:22:00:00:01'}],warnings:[]};
let a={ip:'10.0.0.10',network:'lab',name:'lab',mac:'00:11:22:33:44:66',lease:'12h'};
check(validate(s,null,a).mac[0]==a.mac);
for (let x in ['10.0.0.0','10.0.0.1','10.0.0.3','10.0.0.4','10.0.0.5','10.0.0.255','10.1.0.2','x']) {
	let failed=false;
	try { validate(s,null,{...a,ip:x}); } catch(e) { failed=true; }
	check(failed);
}
check(length(validate(s,s.hosts[0],{...a,mac:s.hosts[0].mac[0],ip:'10.0.0.3',lease:''}))==1);
let calls=[];
let fixture={
	list:()=>['hostapd.phy1-ap0','other'],
	error:()=>null,
	call:(obj,method,args)=>{
		if (method=='status') return {radio:{interfaces:[{ifname:'phy1-ap0',config:{network:['lab']}}]}};
		if (method=='dump') return bus.call();
		if (method=='get') return {values:args.config=='dhcp'?{
			lan:{'.type':'dhcp',interface:'lab'},test:{...s.hosts[0],'.type':'host'}
		}:{main:{'.type':'settings',wired_port:['lan2']}}};
		if (method=='getDHCPLeases') return {dhcp_leases:s.leases};
		if (method=='getHostHints') return {};
		if (method=='get_clients') return {clients:{'00:11:22:33:44:55':{assoc:true}}};
		push(calls,{method,args});
	}
};
let snap=snapshot(fixture,'session',cfg,(cmd)=>index(cmd,'bridge')>=0?
 ['00:11:22:33:44:55 dev lan2 vlan 42 master br-test','00:11:22:33:44:66 dev lan2 self permanent']:
 ['10.0.0.3 dev br-test.42 lladdr 00:11:22:33:44:55 REACHABLE ']);
check(length(snap.observations)==3 && snap.observations[0].state=='REACHABLE' && snap.observations[1].wired && snap.observations[2].network=='lab');
let edit={...a,mode:'reserve',mac:'00:11:22:33:44:55',section:'test',original:sprintf('%J',snap.hosts[0])};
stage(fixture,'session',edit,snap);
check(calls[0].method=='set' && calls[0].args.ubus_rpc_session=='session' && !calls[0].args.values.foo && !calls[0].args.values.mac);
stage(fixture,'session',{...a,mode:'alias',label:'Display only'},snap);
check(calls[1].method=='add' && calls[1].args.config=='device_manager');
stage(fixture,'session',{...edit,mode:'remove'},snap);
check(calls[2].method=='delete' && calls[2].args.section=='test');
let stale=false;
try { stage(fixture,'session',{...edit,original:'{}'},snap); } catch(e) { stale=true; }
check(stale && length(calls)==3);
print('Backend checks passed\n');
