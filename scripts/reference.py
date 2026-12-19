"""Build the reference panel from the December 2026 release and public tables.
Run with Python 3.9+ from the project root. Existing files in the supplied
cache directory are reused so a vintage can be reproduced after revisions.
"""
import csv,json,zipfile,sys,urllib.request,re
from pathlib import Path
cache=Path(sys.argv[1])
cache.mkdir(exist_ok=True,parents=True)
def fetch(name,url):
    path=cache/name
    if not path.exists():
        with urllib.request.urlopen(url,timeout=35) as response: path.write_bytes(response.read())
    return path
def fred(code,name=None):
    s=fetch((name or 'table'+code)+'.raw','https://fred.stlouisfed.org/data/'+code+'.txt').read_text()
    pairs=re.findall(r'(\d{4}-\d\d-\d\d)</th>\s*<td[^>]*>\s*(-?[\d.]+)',s)+re.findall(r'#(\d{4}-\d\d-\d\d)\|\s*(-?[\d.]+)',s)
    return {d:float(v) for d,v in pairs if v!='.'}
def multiples(name,slug):
    s=fetch(name+'.raw','https://testfol.io/charts/'+slug+'/table/by-month').read_text()
    return {d:float(v) for d,v in re.findall(r'datetime="(\d{4}-\d\d-01)">[^<]*</time></th><td class="numeric">([\d.]+)',s)}
archive=zipfile.ZipFile(fetch('z1.zip','https://www.federalreserve.gov/releases/z1/current/z1_csv_files.zip'))
def series(table):
    return {r['date']:{k[:-2]:float(v) for k,v in r.items() if k.endswith('.Q') and v not in ('ND','')} for r in csv.DictReader(archive.read('csv/'+table+'.csv').decode().splitlines())}
income=series('S11_1_i_q')
assets=series('S11_1_b')
equity=series('F51_1_s')
cpi,gdp,nominal,real=fred('CPIAUCNS'),fred('GDP'),fred('DGS10'),fred('REAINTRATREARAT10Y','real')
cape,pe=multiples('cape','shiller-pe'),multiples('pe','s-p-500-pe-ratio')
report=fetch('report.raw','https://www.federalreserve.gov/publications/2026-november-financial-stability-report-accessibility-tables.htm').read_text()
table=report.split('<h5>Figure 1.4.')[1].split('</table>')[0]
fwd={d:float(v) for d,v in re.findall(r'(\d{4}-\d\d-\d\d)</th>\s*<td[^>]*>([\d.]+)',table)}
def q(t):return f'{t//4}:Q{t%4+1}'
def end(t):return f'{t//4}-{(t%4+1)*3:02}-01'
def yoy(t):return 100*(cpi[end(t)]/cpi[end(t-4)]-1)
def valuation(t):
    a=assets[q(t)]
    e=equity[q(t)]
    m=end(t)
    rate=nominal[max(d for d in nominal if d.startswith(m[:7]))]
    return [cape[m],(e['LM883164115']-e['LM564090005']-e['LM554090005'])/gdp[f'{t//4}-{(t%4)*3+1:02}-01']/10,pe[m]+yoy(t),(a['LM103164105']+a['FL104190005'])/a['FL102000005'],rate-100/fwd[m]]
def inputs(t):
    a=assets[q(t)]
    i=income[q(t)]
    return [i['FU106902501'],i['FU106402101'],i['FU106220001'],a['LM102010005'],a['LM105013765'],cpi[end(t)]]
first,last=1990*4,2026*4+2
data={'start':first,'history':[[round(n,7) for n in valuation(t)] for t in range(first,last+1)],'rates':[real[end(t)] for t in range(first,last+2)],'accounts':[inputs(t) for t in range(first-24,last+1)]}
print(len(data['history']),data['history'][-1],data['accounts'][-1],data['rates'][-1])
Path(sys.argv[2]).write_text('const panel='+json.dumps(data,separators=(',',':'),allow_nan=False)+';\n')
