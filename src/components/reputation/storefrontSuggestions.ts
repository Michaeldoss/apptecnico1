import type { StorefrontStyle } from '../../types/reputation';
import { fitLogo, type BrandFeatures } from './brandAnalysis.ts';

type Part='logo'|'header';
const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();

// A small nearest-example classifier. Each labelled example describes one independent visual choice.
const examples={
  small:'pequena|pequeno|menor|reduzir tamanho|diminuir|discreta|compacto|compacta|baixo|baixinho|menos altura|mais baixo|mais baixa|estreito',
  medium:'medio|media|intermediario|moderado|tamanho normal|altura normal',
  large:'grande|maior|ampliar|aumentar|destacada|destaque|imponente|amplo|alto|alta|espacoso|mais altura',
  left:'esquerda|esquerdo|lado esquerdo',
  center:'centralizado|centralizada|centralize|centralizar|centro|no meio',
  right:'direita|direito|lado direito',
  wide:'horizontal|retangular|alongada|panoramica|comprida',
  soft:'quadrada|quadrado|quadrangular|quadradinha',
  round:'redonda|redondo|circular|circulo|arredondada',
  brand:'cores da marca|cor da marca|cor da logo|cores da logo|identidade da loja|paleta da marca',
};
type Intent=keyof typeof examples;
function vector(text:string) {
  const v=new Map<string,number>();
  for(const word of normalize(text).match(/[a-z0-9]+/g)??[]) {
    if(['de','da','do','em','no','na','a','o'].includes(word))continue;
    v.set(word,3);
    const token='^'+word+'$';
    for(let i=0;i+2<token.length;i++)v.set(token.slice(i,i+3)+'*',1);
  }
  return {v,norm:Math.sqrt([...v.values()].reduce((s,n)=>s+n*n,0))};
}
const training=Object.entries(examples).flatMap(([intent,s])=>s.split('|').map(t=>({intent:intent as Intent,...vector(t)})));
function recognize(text:string) {
  const words=text.match(/[a-z0-9]+/g)??[], scores=new Map<Intent,number>();
  for(let i=0;i<words.length;i++)for(let size=1;size<=4 && i+size<=words.length;size++){
    const feature=vector(words.slice(i,i+size).join(' '));
    if(!feature.norm)continue;
    for(const row of training){
      let dot=0;for(const [k,n] of feature.v)dot+=n*(row.v.get(k)??0);
      const similarity=dot/(feature.norm*row.norm);
      if(similarity>=.72 && similarity>(scores.get(row.intent)??0))scores.set(row.intent,similarity);
    }
  }
  return <T extends Intent>(...choices:T[]):T|undefined=>choices.filter(x=>scores.has(x)).sort((a,b)=>scores.get(b)!-scores.get(a)!)[0];
}
const colors:Record<string,string>={
  'azul marinho':'#173454','azul escuro':'#173454','azul claro':'#81bce5','azul petroleo':'#125766',
  'verde escuro':'#205442','verde claro':'#80b599','cinza escuro':'#374353','vinho':'#702a48',
  'grafite':'#38424e','preto':'#171b24','branco':'#ffffff','azul':'#22578e','verde':'#27745f',
  'vermelho':'#ad333f','roxo':'#654581','lilas':'#9a84c4','rosa':'#c65282','laranja':'#c96838',
  'amarelo':'#c79523','dourado':'#ab802d','cinza':'#637484','turquesa':'#268984','bege':'#c3af8d',
};
export function suggestStorefront(part:Part,input:string,features:BrandFeatures|null,look:StorefrontStyle):Partial<StorefrontStyle> {
  const prompt=normalize(input.trim()).replace(/-/g,' ');
  const positive=prompt.split(/[,;.!?]|\b(?:mas|porem)\b|\be\s+(?=nao\b)/).filter(s=>!/(?:^|\s)(?:nao|evite)(?:\s|$)/.test(s)).join(' ');
  const choose=recognize(positive);
  const size=choose('small','medium','large'),align=choose('left','center','right');
  const result:Partial<StorefrontStyle>={};
  if(part==='logo'){
    if(!features)throw Error('Envie a logo para analisar o enquadramento.');
    const shape=choose('wide','soft','round');
    if(!prompt || shape || align==='center')Object.assign(result,fitLogo(features,shape??(prompt?look.shape:undefined)));
    if(prompt && result.size)result.size=look.size;
    if(size)result.size={small:68,medium:92,large:130}[size];
    if(align==='left' || align==='right')result.x=align==='left'?-12:12;
  }else{
    if(!prompt){
      return {color:features?.color??look.color,align:'left',height:features && features.ratio>1.3?200:224};
    }
    if(align)result.align=align;
    if(size)result.height={small:168,medium:224,large:312}[size];
    const hex=positive.match(/#[0-9a-f]{6}\b/)?.[0];
    const color=Object.keys(colors).find(k=>new RegExp('\\b'+k+'\\b').test(positive));
    if(hex || color)result.color=hex??colors[color!];
    else if(choose('brand')){
      if(!features?.color)throw Error('Não encontrei uma cor de destaque na logo. Indique uma cor para o cabeçalho ou envie uma logo colorida.');
      result.color=features.color;
    }
  }
  const px=positive.match(/\b(\d{2,3})\s*(?:px|pixels)\b/);
  if(px) {
    const n=Number(px[1]),min=part==='logo'?56:160,max=part==='logo'?144:360;
    if(n<min || n>max)throw Error('Escolha um tamanho entre '+min+' e '+max+' px.');
    if(part==='logo')result.size=n;else result.height=n;
  }
  if(!Object.keys(result).length)throw Error(part==='logo'?'Descreva o tamanho, a posição ou a moldura da logo.':'Indique uma cor, uma altura ou um alinhamento para o cabeçalho.');
  return result;
}
