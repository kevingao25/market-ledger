// Conditional percentile, v2. Indices 0..4 are CAPE, market cap/GDP,
// Rule of 20, Tobin's Q and the sign-reversed Fed spread.
const Valuation = (() => {
  const sum = a => a.reduce((s,x)=>s+x,0);
  const mean = a => sum(a)/a.length;
  const dot = (a,b) => sum(a.map((x,i)=>x*b[i]));
  const sort = a => a.slice().sort((a,b)=>a-b);
  const columns = rows => rows[0].map((_,i)=>rows.map(row=>row[i]));
  const clip = x => Math.max(-3,Math.min(3,x));
  const transform = (x,i) => i===4 ? x : i===2 ? Math.asinh(x/20) : Math.log(x);
  function quant(a,q){
    const k=q*(a.length-1),lo=Math.floor(k);
    return a[lo]+(a[Math.ceil(k)]-a[lo])*(k-lo);
  }
  function rank(a,x){
    if(x<a[0])return 0;
    if(x>a.at(-1))return 100;
    const k=a.findIndex(v=>v>=x);
    if(a[k]===x)return 50*(k+a.lastIndexOf(x))/(a.length-1);
    return 100*(k-1+(x-a[k-1])/(a[k]-a[k-1]))/(a.length-1);
  }

  // Only completed quarters enter the operating measures. Annual sums
  // use four non-seasonally-adjusted quarterly flows in millions.
  function drivers(accounts,rate){
    const [gva,net,tax,capital,ip,cpi]=columns(accounts.slice(-24));
    const annual=(v,end)=>sum(v.slice(end-4,end));
    const surplus=annual(net,24);
    const growth=Math.pow((surplus/cpi[23])/(annual(net,4)/cpi[3]),1/5)-1;
    const operating=sum(net.slice(-12));
    return [rate,100*operating/sum(gva.slice(-12)),
      100*(operating-sum(tax.slice(-12)))/(3*mean(capital.slice(-13))),
      100*growth,100*ip[23]/capital[23]];
  }

  // Robust location and scale. Winsorization is confined to training and
  // the conditioning inputs. A new valuation can exceed the training range.
  function scaler(a){
    const center=quant(sort(a),.5);
    const scale=Math.max(1e-8,1.4826*quant(sort(a.map(x=>Math.abs(x-center))),.5));
    return x=>(x-center)/scale;
  }
  // Ridge normal equations are positive definite. The intercept is removed
  // by centering so the regularizer only acts on slopes.
  function solve(matrix,b){
    const m=matrix.map((r,i)=>r.concat(b[i]));
    for(let i=0;i<m.length;i++){
      const pivot=m[i][i];
      m[i]=m[i].map(x=>x/pivot);
      for(let j=0;j<m.length;j++)if(j!==i){
        const f=m[j][i];
        m[j]=m[j].map((x,k)=>x-f*m[i][k]);
      }
    }
    return m.map(row=>row.at(-1));
  }

  // Restrict weights to a nonnegative simplex, capped at 35% per series.
  function project(v){
    let lo=Math.min(...v)-.35,hi=Math.max(...v);
    for(let k=0;k<42;k++){
      const shift=(lo+hi)/2;
      if(sum(v.map(x=>Math.min(.35,Math.max(0,x-shift))))>1)lo=shift;
      else hi=shift;
    }
    return v.map(x=>Math.min(.35,Math.max(0,x-hi)));
  }
  function weights(residuals,shrink){
    const centered=residuals.map(r=>{
      const v=r.map(clip),avg=mean(v);
      const sd=Math.sqrt(sum(v.map(x=>(x-avg)**2))/(v.length-1));
      return v.map(x=>(x-avg)/(sd||1));
    });
    const cov=centered.map(a=>centered.map(b=>dot(a,b)/(a.length-1)));
    const target=mean(cov.map((r,i)=>r[i]));
    const matrix=cov.map((r,i)=>r.map((x,j)=>(1-shrink)*x+(i===j?shrink*target:0)));
    const step=1/Math.max(...matrix.map(row=>sum(row.map(Math.abs))),1e-10);
    let w=matrix.map(()=>1/matrix.length);
    for(let k=0;k<120;k++){
      const next=project(w.map((x,i)=>x-step*dot(matrix[i],w)));
      if(Math.max(...next.map((x,i)=>Math.abs(x-w[i])))<1e-10)return next;
      w=next;
    }
    return w;
  }
  function fit(xs,ys,{ridge}){
    const features=columns(xs).map(a=>{
      const z=scaler(a),avg=mean(a.map(v=>clip(z(v))));
      return x=>clip(z(x))-avg;
    });
    const standardize=row=>row.map((x,i)=>features[i](x));
    const design=xs.map(standardize),cols=columns(design);
    const gram=cols.map((a,i)=>cols.map((b,j)=>dot(a,b)/a.length+(i===j?ridge:0)));
    const models=columns(ys).map((raw,i)=>{
      const y=raw.map(x=>transform(x,i)),scale=scaler(y);
      const values=y.map(v=>clip(scale(v))),intercept=mean(values);
      const beta=solve(gram,cols.map(c=>dot(c,values)/c.length));
      const unit=1/(scale(1)-scale(0));
      return {unit,evaluate:(x,row)=>scale(transform(x,i))-intercept-dot(row,beta)};
    });
    return (values,inputs,standardized=false)=>{
      const row=standardize(inputs);
      return values.map((v,i)=>models[i].evaluate(v,row)*(standardized?1:models[i].unit));
    };
  }

  // Nested, forward-only tuning. Keep the most regularized candidate
  // within one block standard error of the lowest validation loss.
  const penalties=[16,4,1,.25,.0625,.015625];
  function select(losses){
    const averages=losses.map(mean);
    const best=averages.indexOf(Math.min(...averages));
    const v=losses[best],n=v.length,low=averages[best];
    const allowance=Math.sqrt(sum(v.map(x=>(x-low)**2))/(n*(n-1)));
    return penalties[averages.findIndex(x=>x<=low+allowance)];
  }
  function train(panel,settings={}){
    const {history,rates,accounts}=panel;
    const xs=history.map((_,t)=>drivers(accounts.slice(t,t+24),rates[t]));
    const losses=penalties.map(()=>[]),errors=[],choices=[],baseline=[],diagnostic=[];
    for(let t=27;t<=history.length;t++){
      // Consecutive one-year validation blocks end before the scored row.
      if((t-27)%4===0){
        const start=t===27?15:t-4;
        for(let b=start;b<t;b+=4){
          penalties.forEach((ridge,i)=>{
            const predict=fit(xs.slice(0,b),history.slice(0,b),{ridge});
            const block=history.slice(b,b+4).map((y,j)=>mean(predict(y,xs[b+j],true).map(Math.abs)));
            losses[i].push(mean(block));
          });
        }
      }
      const ridge=settings.ridge??select(losses);
      choices.push(ridge);
      const predict=fit(xs.slice(0,t),history.slice(0,t),{ridge});
      if(t<history.length){
        errors.push(predict(history[t],xs[t]));
        diagnostic.push(predict(history[t],xs[t],true));
        baseline.push(fit(xs.slice(0,t),history.slice(0,t),{ridge:1e12})(history[t],xs[t],true));
        continue;
      }
      // Pool errors in original transformed units, then apply one common
      // normalization and weighting to historical and current observations.
      const scales=columns(errors).map(scaler);
      const normalize=row=>row.map((v,i)=>scales[i](v));
      const z=errors.map(normalize);
      const w=weights(columns(z),settings.shrink??.5);
      const scores=z.map(row=>dot(row,w));
      function condition(inputs){
        const deviations=values=>normalize(predict(values,inputs));
        return {weights:w,deviations,score:values=>dot(deviations(values),w)};
      }
      const mae=a=>mean(a.map(row=>mean(row.map(Math.abs))));
      return {scores,condition,choices,errors,losses:losses.map(mean),mae:mae(diagnostic),baseline:mae(baseline)};
    }
  }
  function invert(score,target){
    let lo=0,hi=10000;
    while(score(hi)<target&&hi<1e9)hi*=2;
    if(score(hi)<target)return Infinity;
    for(let k=0;k<55;k++){
      const m=(lo+hi)/2;
      if(score(m)<target)lo=m;
      else hi=m;
    }
    return hi;
  }
  return {train,drivers,quant,rank,sort,invert};
})();
