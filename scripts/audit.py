"""Independent reproduction for the 2026-12-18 fixture. Requires NumPy and SciPy."""
import json
from pathlib import Path

import numpy as np
from scipy.optimize import brentq, minimize

data = json.loads(Path('public/reference.js').read_text().split('=',1)[1].split(';')[0])
raw = np.array(data['history'])
accounts = np.array(data['accounts'])
X = []
for t, rate in enumerate(data['rates']):
    gva, surplus, tax, capital, ip, cpi = accounts[t:t+24].T
    X.append([rate, 100*surplus[-12:].sum()/gva[-12:].sum(),
              100*(surplus-tax)[-12:].sum()/(3*capital[-13:].mean()),
              100*((surplus[-4:].sum()*cpi[3]/(surplus[:4].sum()*cpi[-1]))**.2-1),
              100*ip[-1]/capital[-1]])
X = np.array(X)

def transform(a):
    y = a.copy()
    y[..., [0,1,3]] = np.log(a[..., [0,1,3]])
    y[..., 2] = np.arcsinh(a[..., 2]/20)
    return y

Y = transform(raw)

def center_scale(a):
    median = np.median(a, axis=0)
    return median, 1.4826*np.median(abs(a-median), axis=0)

def predict(n, penalty, length=1):
    cx, sx = center_scale(X[:n])
    cy, sy = center_scale(Y[:n])
    x = np.clip((X[:n+length]-cx)/sx,-3,3)
    y = np.clip((Y[:n]-cy)/sy,-3,3)
    # Augmented least squares, independent of the browser's normal equations.
    a = np.vstack((x[:n]-x[:n].mean(axis=0), np.sqrt(n*penalty)*np.eye(5)))
    b = np.vstack((y-y.mean(axis=0),np.zeros((5,5))))
    beta = np.linalg.lstsq(a,b,rcond=None)[0]
    estimate = (x[n:]-x[:n].mean(axis=0))@beta + y.mean(axis=0)
    return estimate*sy+cy, sy

grid = [16,4,1,.25,.0625,.015625]
blocks = []
for start in range(15,len(Y)-3,4):
    losses = []
    for reg in grid:
        fitted, scale = predict(start,reg,4)
        losses.append(np.mean(abs(Y[start:start+4]-fitted)/scale))
    blocks.append(losses)

errors = []
for t in range(27,len(Y)+1):
    validation = np.array(blocks[:(t-15)//4])
    means = validation.mean(axis=0)
    se = validation[:,means.argmin()].std(ddof=1)/np.sqrt(len(validation))
    reg = grid[np.flatnonzero(means<=means.min()+se)[0]]
    yhat = predict(t,reg)[0][0]
    if t<len(Y):
        errors.append(Y[t]-yhat)

center, scale = center_scale(errors)
z = (np.array(errors)-center)/scale
corr = np.corrcoef(np.clip(z,-3,3).T)
matrix = (corr+np.eye(5))/2
solution = minimize(lambda w: w@matrix@w, np.full(5,.2), method='SLSQP',
                    bounds=[(0,.35)]*5, constraints={'type':'eq','fun':lambda w:w.sum()-1},
                    options={'ftol':1e-14})
assert solution.success
w = solution.x
def score(p):
    ratios = np.array([37.8*p/7301.33,236.8*p/7651.54,p/307.2+100*(336.040/324.122-1),
                       (84181482*p/7651.54+33189435)/73641623,4.98-100*(7196.60/16.9)/p])
    return ((transform(ratios)-yhat-center)/scale)@w

for years in (10,20,30):
    scores = np.sort(z[-4*years:]@w)
    pct = np.interp(score(7301.33),scores,np.linspace(0,100,len(scores)))
    levels = [brentq(lambda p:score(p)-v,1,50000) for v in np.quantile(scores,[.05,.50,.95])]
    print(years,'years',pct,'levels',levels)
assert abs(pct-44.2510648281)<.001
assert np.allclose(levels,[5273.189,7405.145,9301.387],atol=.01,rtol=0)
print('Weights',w)
