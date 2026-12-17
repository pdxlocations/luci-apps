const {JSDOM}=require('jsdom');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {document,sessionStorage,localStorage}=new JSDOM('<body></body>',{url:'https://router.local'}).window;
function E(tag,attrs={},children=[]) {
	const el=document.createElement(tag);
	for (const [k,v] of Object.entries(attrs))
		if (typeof v==='function') el.addEventListener(k,v); else el.setAttribute(k,v);
	el.append(...[children].flat());
	return el;
}
const root='htdocs/luci-static/resources/';
const base={extend:x=>x};
const source=file=>fs.readFileSync(root+file+'.js','utf8');
const dm=new Function('baseclass','_',source('devices'))(base,x=>x);
const data={...require('./snapshot.json'),ranges:[]};
const dialog=E('div');
const context={view:base,ui:{showModal:(t,n)=>dialog.replaceChildren(...n)},rpc:{declare:()=>()=>{}},
	dm,document,sessionStorage,localStorage,E,_:x=>x,L:{hasViewPermission:()=>true}};
const view=new Function(...Object.keys(context),source('view/network/device-manager'))(...Object.values(context));
const page=view.render([data,{}]);
function click(el,s) { [...el.querySelectorAll('button')].find(b=>b.textContent===s).click(); }
assert.equal(page.querySelectorAll('tbody tr').length,3);
click(page,'Details');
click(dialog,'Edit reservation one');
assert.match(dialog.textContent,/Stage reservation/);
click(page,'Subnets');
assert.equal(dialog.querySelectorAll('tr').length,64);
const search=page.querySelector('input');
search.value='speaker';
search.dispatchEvent(new document.defaultView.Event('input'));
assert.equal(page.querySelectorAll('tbody tr').length,1);
