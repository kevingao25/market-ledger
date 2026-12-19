async function download(url,json=false,key,timeout=5000){
 const controller=new AbortController(),t=setTimeout(()=>controller.abort(),timeout);
 try{let r=await fetch(url,{signal:controller.signal,headers:key?{Authorization:'Bearer '+key}:{},redirect:key?'error':'follow'});
 if(!r.ok)throw Error('Feed '+r.status);
 return json?await r.json():await r.text()}finally{clearTimeout(t)}
}
const iso=t=>new Date(t).toISOString();
function saneQuote(q){
 if(!q||!(q.price>500&&q.price<50000)||!isFinite(Date.parse(q.at))||Date.parse(q.at)>Date.now()+300000)throw Error('Invalid quote');
 return q
}
async function getMarket(key){
 if(key)try{
 let data=await download('https://api.massive.com/v3/snapshot/indices?ticker=I%3ASPX',true,key),r=data.results.find(x=>x.ticker==='I:SPX');
 return {quote:saneQuote({price:+r.value,prev:+r.session?.previous_close||null,at:iso(r.last_updated/1e6),source:'Massive',mode:r.timeframe==='REAL-TIME'&&r.market_status==='open'?'live':r.market_status==='closed'?'close':'delay'})}
 }catch{}
 try{
 let data=await download('https://query1.finance.yahoo.com/v8/finance/chart/%5EGSPC?interval=1d&range=1mo',true),r=data.chart.result[0],m=r.meta;
 if(m.symbol!=='^GSPC')throw Error();
 let v=r.indicators.quote[0].close.filter(Number.isFinite);
 return {quote:saneQuote({price:+m.regularMarketPrice,prev:v.at(-2)||null,at:iso(m.regularMarketTime*1000),source:'Yahoo',mode:'delay'})}
 }catch{}
 const rows=await fred('SP500'),[date,price]=rows.at(-1);
 return {quote:saneQuote({price,prev:rows.at(-2)[1],at:nyClose(date),source:'FRED',mode:'close'})}
}
function nyClose(d){
 let dt=new Date(d+'T21:00:00Z'),h=+new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hourCycle:'h23',hour:'2-digit'}).format(dt);
 return iso(+dt+(16-h)*36e5)
}
async function fred(id){
 // FRED publishes a data table as well as the chart CSV. Long tables
 // continue under "extra-rows" using a date|value format.
 try {
  const html=await download('https://fred.stlouisfed.org/data/'+id+'.txt',false,undefined,9000);
  const table=new Map();
  for(const [,date,val] of html.matchAll(/(\d{4}-\d\d-\d\d)<\/th>\s*<td[^>]*>\s*(-?[\d.]+)\s*<\/td>/gi))if(date>='2025-01-01'&&isFinite(+val))table.set(date,+val);
  for(const [,date,val] of html.matchAll(/#(\d{4}-\d\d-\d\d)\|\s*(-?[\d.]+)/g))if(date>='2025-01-01'&&isFinite(+val))table.set(date,+val);
  if(table.size)return Array.from(table).sort((a,b)=>a[0].localeCompare(b[0]));
 }catch{}
 const x=await download('https://fred.stlouisfed.org/graph/fredgraph.csv?id='+id+'&cosd=2025-01-01');
 const arr=x.trim().split(/\r?\n/).map(s=>s.split(',')).filter(([d,n])=>/^\d{4}-\d\d-\d\d$/.test(d)&&n&&Number.isFinite(+n)).map(([d,n])=>[d,+n]);
 if(!arr.length)throw Error('No observations');
 return arr
}
async function weeklyPE(){
 const friday=new Date();
 friday.setUTCDate(friday.getUTCDate()-(friday.getUTCDay()+2)%7);
 const report=iso(friday).slice(0,10);
 const code=report.slice(5,7)+report.slice(8)+report.slice(2,4);
 const url='https://advantage.factset.com/hubfs/Website/Resources%20Section/Research%20Desk/Earnings%20Insight/EarningsInsight_'+code+'.pdf';
 const response=await fetch(url,{signal:AbortSignal.timeout(7000)});
 if(!response.ok||!response.headers.get('content-type')?.includes('pdf'))return;
 const bytes=new Uint8Array(await response.arrayBuffer());
 if(bytes.length>8000000)return;
 const {getDocumentProxy}=await import('unpdf');
 const pdf=await getDocumentProxy(bytes);
 try{
  const first=(await (await pdf.getPage(1)).getTextContent()).items.map(i=>i.str).join('').replace(/\s+/g,' ');
  const pe=Number(first.match(/forward 12.month P\/E ratio for the S&P 500 is ([0-9]+\.[0-9]+)/i)?.[1]);
  const label=friday.toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'});
  if(first.includes(label)&&pe>4&&pe<100)return {report,pe}
 }finally{await pdf.cleanup()}
}
function flat(s){return s.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ').replace(/<[^>]*>|&nbsp;|&#160;/gi,' ').replace(/\s+/g,' ')}
function usDate(s){const d=Date.parse(s+' 12:00 UTC');if(!isFinite(d)||d>Date.now()+86400000)throw Error();return iso(d).slice(0,10)}
// Cache only validated FRED observations between warm invocations.
// Limit connections to a single provider and retry only failed inputs.
const observations=new Map();
async function loadSeries(names,values,deadline){
 const queue=names.slice();
 async function worker(){
  while(queue.length&&Date.now()<deadline){
   const id=queue.shift(),old=observations.get(id);
   if(old&&Date.now()<old.expires){values[id]=old.rows;continue}
   try{
    const rows=await fred(id);
    if(old&&rows.at(-1)[0]<old.rows.at(-1)[0])continue;
    observations.set(id,{rows,expires:Date.now()+(id==='SP500'?900000:3600000)});
    values[id]=rows
   }catch{}
  }
 }
 let timer;
 try{
  await Promise.race([Promise.all(Array.from({length:4},worker)),new Promise(resolve=>{timer=setTimeout(resolve,Math.max(0,deadline-Date.now()))})]);
 }finally{clearTimeout(timer)}
}
async function financialAccounts(table,series,values){
 // Z.1 HTML tables use billions. Convert to the millions used by FRED.
 const raw=await download('https://www.federalreserve.gov/releases/z1/current/html/'+table+'.htm',false,undefined,7000);
 const rows=(raw.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)||[]).map(row=>flat(row).trim());
 const header=rows.find(row=>row.includes('Series')&&row.includes(':Q'));
 if(!header)return;
 const dates=Array.from(header.matchAll(/(\d{4}):Q([1-4])/g),([,year,q])=>iso(Date.UTC(+year,(+q-1)*3,1)).slice(0,10));
 if(!dates.length)return;
 for(const [code,id] of Object.entries(series)){
  const row=rows.find(row=>row.includes(code));
  if(!row)continue;
  const nums=row.split(code)[1].trim().split(/\s+/).slice(-dates.length);
  if(nums.length!==dates.length)continue;
  const data=dates.map((d,i)=>[d,Math.round(Number(nums[i].replaceAll(',',''))*1000)]).filter(([,n])=>Number.isFinite(n)&&n>0);
  if(data.length)values[id]=data;
 }
}
async function fundamentals(){
 const out={},names=['SP500','DGS10','CPIAUCNS','NCBEILQ027S','TLBSNNCB','TABSNNCB','BOGZ1LM883164115Q','BOGZ1LM564090005Q','BOGZ1LM554090005Q','GDP'],values={};
 const quarterly=names.slice(3,9),deadline=Date.now()+15500;
 const tasks=[
  loadSeries(['SP500','GDP','DGS10','CPIAUCNS','REAINTRATREARAT10Y'],values,deadline),
  (async()=>{
   await Promise.allSettled([
    financialAccounts('S11_1_b',{LM103164105:'NCBEILQ027S',FL104190005:'TLBSNNCB',FL102000005:'TABSNNCB',LM102010005:'capital',LM105013765:'intellectualProperty'},values),
    financialAccounts('S11_1_i_q',{FA106902501:'gva',FA106402101:'surplus',FA106220001:'tax'},values),
    financialAccounts('F51_1_s',{LM883164115:'BOGZ1LM883164115Q',LM564090005:'BOGZ1LM564090005Q',LM554090005:'BOGZ1LM554090005Q'},values)
   ]);
   await loadSeries(quarterly.filter(id=>!values[id]),values,deadline);
  })()
 ];
 tasks.push((async()=>{
 let s=flat(await download('https://www.gurufocus.com/shiller-PE.php'));
 let dt=s.match(/as of ([A-Z][a-z]+ \d{1,2}, \d{4})/i)||s.match(/Date:\s*\w+,\s*(\d{1,2} \w+ \d{4})/i);
 let v=+s.match(/Shiller PE\s*:\s*([\d.]+)/i)?.[1],p=+s.match(/S&P 500\s*:\s*([\d,.]+)/i)?.[1]?.replaceAll(',','');
 if(dt&&v>4&&v<160&&p>500)out.cape={date:usDate(dt[1]),val:p/v}
 })(),(async()=>{
 let s=flat(await download('https://ycharts.com/indicators/sp_500_eps_ttm'));
 let m=s.match(/([\d.]+)\s*(?:USD\s*)?for Q([1-4])\s+(\d{4})/i);
 if(m&&+m[1]>0)out.eps={date:iso(Date.UTC(+m[3],+m[2]*3,0)).slice(0,10),val:+m[1]}
 })(),(async()=>{
 let s=flat(await download('https://streetstats.finance/valuation/market'));
 let m=s.match(/market close on ([a-z]+\s+\d{1,2}, \d{4}).{0,280}?forward 12-month earnings of \$([\d.]+) per share/i);
 if(m&&+m[2]>50&&+m[2]<2000)out.forward={date:usDate(m[1]),val:+m[2]}
 })());
 const alternative={};
 for(const [key,slug] of [['cape','shiller-pe'],['eps','s-p-500-pe-ratio']]){
  tasks.push((async()=>{
   const raw=flat(await download('https://testfol.io/charts/'+slug+'/table/by-month',false,undefined,9500));
   const m=raw.match(/Latest estimate\s*·\s*([A-Za-z]+ \d{1,2}, \d{4})\s+([\d.]+)/);
   if(m&&+m[2]>4&&+m[2]<160)alternative[key]={date:usDate(m[1]),ratio:+m[2]};
  })());
 }
 tasks.push(weeklyPE().then(r=>alternative.fact=r));
 await Promise.allSettled(tasks);
 let {SP500:sp,DGS10:rates,CPIAUCNS:c}=values;
 const actual=values.REAINTRATREARAT10Y;
 if(actual){const [date,val]=actual.at(-1);out.real={date,val}}
 // S11.1.i.q HTML annualizes flows. The reference CSV uses quarterly amounts.
 const keys=['gva','surplus','tax','capital','intellectualProperty'];
 if(c&&keys.every(k=>values[k])){
  const maps=keys.map(k=>new Map(values[k])),cpi=new Map(c);
  const records=[];
  for(const d of maps[0].keys()){
   if(!maps.every(m=>m.has(d)))continue;
   const date=iso(Date.UTC(+d.slice(0,4),+d.slice(5,7)+2,0)).slice(0,10);
   const index=cpi.get(date.slice(0,7)+'-01');
   if(index>0)records.push({date,row:[...maps.map((m,j)=>m.get(d)/(j<3?4:1)),index]});
  }
  if(records.length)out.accounts=records;
 }
 if(sp){
  for(const key of ['cape','eps']){
   const estimate=alternative[key];
   if(!estimate||out[key])continue;
   const ref=sp.find(([d])=>d===estimate.date);
   if(ref)out[key]={date:ref[0],val:ref[1]/estimate.ratio,provider:'Testfolio'};
  }
  const fact=alternative.fact;
  if(fact){
   const prior=sp.findLast(([d])=>d<fact.report);
   if(prior&&Date.parse(fact.report)-Date.parse(prior[0])<=4*86400000&&(!out.forward||prior[0]>=out.forward.date))
    out.forward={date:prior[0],val:prior[1]/fact.pe,provider:'FactSet',report:fact.report};
  }
 }
 if(sp)out.extra=sp.filter(([d])=>d>'2026-12-18').map(([d,p])=>[+d.replaceAll('-',''),p]);
 if(rates){let [date,val]=rates.at(-1);out.bond={date,val}}
 if(c){let [date,num]=c.at(-1),prior=c.find(row=>row[0]===(+date.slice(0,4)-1)+date.slice(4));if(prior)out.cpi={date,val:100*(num/prior[1]-1)}}
 function matched(ids,apply){
 if(!sp||!ids.every(id=>values[id]))return;
 let all=ids.map(id=>new Map(values[id])),d=Array.from(all[0].keys()).reverse().find(d=>all.every(m=>m.has(d)));
 if(!d)return;
 let date=iso(Date.UTC(+d.slice(0,4),+d.slice(5,7)+2,0)).slice(0,10),day=sp.findLast(([s])=>s<=date);
 if(!day||Date.parse(date)-Date.parse(day[0])>5*86400000)return;
 apply(date,day[1],...all.map(m=>m.get(d)))
 }
 matched(names.slice(3,6),(date,ref,eq,debt,assets)=>{out.q={date,ref,eq,debt,assets}});
 matched(names.slice(6),(date,ref,m,e,f,gdp)=>{out.buffett={date,ref,val:(m-e-f)/gdp/10}});
 return out
}
async function api(request,env,ctx){
 const url=new URL(request.url),isQuote=url.pathname==='/api/market';
 if(!isQuote&&url.pathname!=='/api/fundamentals')return new Response('Not found',{status:404});
 const cache=globalThis.caches?.default;
 const k=new Request(url.origin+url.pathname);
 let hit=await cache?.match(k);if(hit)return hit;
 try{
 const data=isQuote?await getMarket(env?.MASSIVE_API_KEY):await fundamentals();
 if(!Object.keys(data).length)throw Error('No data');
 const full=['cape','eps','forward','q','buffett','cpi','bond','real','accounts'].every(k=>data[k]);
 const ttl=isQuote?30:full?1800:300;
 let res=Response.json(data,{headers:{'Cache-Control':'public, max-age='+ttl,'Netlify-CDN-Cache-Control':'public, durable, s-maxage='+ttl}});
 if(cache&&ctx?.waitUntil)ctx.waitUntil(cache.put(k,res.clone()));
 return res
 }catch{return Response.json({error:'Unavailable'},{status:503,headers:{'Cache-Control':'no-store'}})}
}
export default (req)=>api(req,{MASSIVE_API_KEY:process.env.MASSIVE_API_KEY});
export const config={path:"/api/*"};
