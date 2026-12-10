type Rate={service:string;days:number|null;price:number};
export function deliveryChoices(rates:Rate[]=[]) {
  const shipping=rates.filter(r=>r.service!=='Retirada na loja' && Number.isFinite(r.price) && r.price>=0);
  const cheapest=shipping.slice().sort((a,b)=>a.price-b.price || (a.days??Infinity)-(b.days??Infinity))[0];
  const fastest=shipping.filter(r=>r.days!=null && Number.isFinite(r.days) && r.days>=0)
    .sort((a,b)=>a.days!-b.days! || a.price-b.price)[0];
  return {cheapest,fastest};
}

export function deliveryTime(days:number|null,dispatch:number|null) {
  if(days==null || !Number.isFinite(days) || days<0)return 'Prazo não informado';
  const total=days+(dispatch??0);
  const label=total===0?'No mesmo dia útil':total+(total===1?' dia útil':' dias úteis');
  return label+(dispatch==null?' após a postagem':' incluindo a postagem');
}

export function lineValue(price:number,quantity:number){
  return Math.round(price*100)*quantity/100;
}
