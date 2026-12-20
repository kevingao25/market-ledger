// Percentiles use linear interpolation between sorted quarterly readings.
const Valuation = (() => {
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

  return {quant,rank};
})();
