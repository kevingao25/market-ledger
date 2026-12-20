import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync('public/index.html','utf8');
let code=[...html.matchAll(/<script(?: src="\.\/(.*?)")?>([\s\S]*?)<\/script>/g)]
 .map(([,file,inline])=>file?fs.readFileSync('public/'+file,'utf8'):inline).join('\n');
assert.doesNotMatch(html,/mainChart|综合估值|US valuation percentile|class="hero"|id="simulate"/);
const elements={};
function element(){return {style:{},clientWidth:720,clientHeight:210,querySelectorAll(){return []},querySelector(){return element()},setAttribute(){},addEventListener(){},select(){},showModal(){this.open=true},close(){this.open=false}}}
let context=vm.createContext({Date,Intl,console,Number,assert,AbortController,window:{addEventListener(){}},document:{documentElement:{},addEventListener(){},getElementById(k){return elements[k]??=element()}},location:{protocol:'https:'},setInterval(){},setTimeout,clearTimeout,fetch:async()=>{throw Error('offline')}});
vm.runInContext(code.replace('const hosted=true','const hosted=false')+`
assert.equal(historyData.length,120);
assert.equal(result.metrics.length,5);
assert.equal(result.metrics.map(m=>m.rank.toFixed(1)).join(),'89.2,98.6,55.2,98.6,73.0');
assert.equal(rank([1,2,2,3],2),50);
assert.equal(rank([1,2,2,2],2),200/3);
assert.equal(rank([2,3],1),0);
assert.equal(rank([2,3],4),100);
for(en of [false,true]){
 menu();render();help();$('dialog').close();
 assert.equal($('helpTitle').textContent,en?'Sources':'数据来源');
 expanded=new Set([0,1,2,3,4]);
 for(years of [10,20,30]){
 render();
 assert.equal(result.metrics.length,5);
 assert.equal(($('table').innerHTML.match(/class="spark"/g)||[]).length,5);
 if(en)assert.ok(!/[一-龥]/.test($('table').innerHTML+$('foot').innerHTML+$('copy').innerHTML));
 for(let width of [282,365,550,850]){
 for(let i=0;i<5;i++){
 let el=$('g'+i);el.clientWidth=width;chart(i);
 assert.equal(series(i).length,years*4);
 assert.equal(series(i).at(-1)[0],'2026 Q3');
 assert.ok(!/NaN|undefined|Infinity/.test(el.innerHTML));
 for(const tag of ['P95','P5 ','P50'])assert.ok(el.innerHTML.includes(tag));
 }
 }
 for(let p of [3200,7301.33,12000]){
 let c=calc(p,years);
 c.metrics.forEach((m,i)=>{
  assert.ok(Math.abs(imply(i,m.v)-p)<.001);
  assert.ok(m.levels[0]<m.levels[1]&&m.levels[1]<m.levels[2]);
  m.levels.forEach((k,j)=>assert.ok(Math.abs(calc(k,years).metrics[i].rank-[5,50,95][j])<.01));
 });
 }
 }
}
merge({quote:{price:7400,prev:7301.33,source:'Yahoo',at:'2026-12-18T21:01:00Z',mode:'delay'}});assert.equal(feed.quote.price,7400);
merge({quote:base.quote});assert.equal(feed.quote.price,7400);
merge({eps:{date:'2026-12-15',val:295.48,provider:'Testfolio'}});
assert.equal(feed.eps.val,307.20);

`,context);
const pkg=await import('./netlify/functions/market.mjs');
let run=async path=>pkg.default(new Request('https://example.org/api/'+path));
const fixture={SP500:'2026-09-30,7651.54\n2026-12-17,7196.60\n2026-12-18,7301.33',DGS10:'2026-12-18,4.98',CPIAUCNS:'2025-11-01,324.122\n2026-11-01,336.040',NCBEILQ027S:84181482,TLBSNNCB:33189435,TABSNNCB:73641623,BOGZ1LM883164115Q:94690281,BOGZ1LM564090005Q:16149621,BOGZ1LM554090005Q:252539,GDP:33060};
global.fetch=async url=>{
 if(url.includes('gurufocus'))return new Response('Shiller PE: 37.8 S&P 500: 7,301.33 as of December 18, 2026');
 if(url.includes('ycharts'))return new Response('307.20 USD for Q3 2026');
 if(url.includes('streetstats'))return new Response('As of market close on December 17, 2026, the S&P 500 is trading at 7193.92. The forward P/E ratio is 16.95, based on estimated forward 12-month earnings of $424.40 per share');
 if(url.includes('yahoo'))return Response.json({chart:{result:[{meta:{symbol:'^GSPC',regularMarketPrice:7301.33,regularMarketTime:Date.parse('2026-12-18T21:00Z')/1000},indicators:{quote:[{close:[7196.60,7301.33]}]}}]}});
 let id=new URL(url).searchParams.get('id'),v=fixture[id];return new Response(typeof v==='number'?'2026-07-01,'+v:v)
}
let data=await (await run('fundamentals')).json();
assert.equal(data.q.ref,7651.54);assert.equal(data.q.date,'2026-09-30');assert.equal(data.buffett.val.toFixed(1),'236.8');assert.equal(data.eps.val,307.2);assert.equal(data.bond.val,4.98);assert.equal(data.forward.val,424.4);assert.ok(data.cape.val>193);assert.equal(data.cpi.val.toFixed(2),'3.68');
assert.equal((await (await run('market')).json()).quote.price,7301.33);
const isolated=async suffix=>{
 const module=await import('./netlify/functions/market.mjs?'+suffix);
 return path=>module.default(new Request('https://example.org/api/'+path))
};
run=await isolated('partial');
let month='12-18';
global.fetch=async url=>{
 if(url.includes('/data/SP500.txt'))return new Response('<tr><th scope="row">2026-06-30</th><td> 6450.00</td></tr> #2026-09-30| 7651.54 #2026-'+month+'|7301.33');
 if(url.includes('testfol.io/charts/shiller-pe/'))return new Response('Latest estimate · Dec 18, 2026 37.80');
 if(url.includes('testfol.io/charts/s-p-500-pe-ratio/'))return new Response('Latest estimate · Dec 18, 2026 23.77');
 throw Error('provider unavailable');
};
const partial=await (await run('fundamentals')).json();
assert.equal(partial.eps.provider,'Testfolio');
assert.equal(partial.cape.date,'2026-12-18');
assert.equal((await (await run('market')).json()).quote.at,'2026-12-18T21:00:00.000Z');
month='10-02';
assert.equal((await (await run('market')).json()).quote.at,'2026-10-02T20:00:00.000Z');
run=await isolated('financial-accounts');
global.fetch=async url=>{
 if(url.endsWith('SP500.txt'))return new Response('#2026-09-30|7651.54');
 if(url.endsWith('CPIAUCNS.txt'))return new Response('#2026-09-01|336.94');
 if(url.endsWith('GDP.txt'))return new Response('#2026-07-01|33056.203');
 const table=rows=>new Response('<tr>Line Description Series 2025 2026:Q2 2026:Q3</tr>'+rows.map(r=>'<tr>'+r+'</tr>').join(''));
 if(url.endsWith('S11_1_b.htm'))return table(['LM102010005 30000 33000 33429.5','LM105013765 4200 4500 4825.8','FL102000005 67000 72466.4 73641.6','FL104190005 30000 31419.4 33189.4','LM103164105 72176.7 84321.8 84181.5']);
 if(url.endsWith('F51_1_s.htm'))return table(['LM883164115 83151.2 93662.2 94690.3','LM564090005 13371.6 15700.7 16149.6','LM554090005 256.7 253.3 252.5']);
 throw Error('provider unavailable');
};
const accounts=await (await run('fundamentals')).json();
assert.equal(accounts.q.assets,73641600);
assert.equal(accounts.q.debt,33189400);
assert.equal(accounts.q.eq,84181500);
assert.equal(accounts.buffett.val.toFixed(1),'236.8');
run=await isolated('offline');
global.fetch=async()=>{throw Error('offline')};
assert.equal((await run('market')).status,503);assert.equal((await run('fundamentals')).status,503);
assert.equal((await run('bogus')).status,404);
console.log('PASS: two languages, five charts, three windows, pricing, quote fallback and mocked data adapters');
