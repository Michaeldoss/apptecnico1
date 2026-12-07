import {test} from 'node:test';
import assert from 'node:assert/strict';
import {measureLogo,fitLogo,needsDarkBackdrop} from '../src/components/reputation/brandAnalysis.ts';
import {suggestStorefront} from '../src/components/reputation/storefrontSuggestions.ts';

const look={shape:'soft',size:90,color:'#483568'};
function sample(background) {
  const pixels=new Uint8ClampedArray(100*100*4);
  for(let y=0;y<100;y++) for(let x=0;x<100;x++){
    pixels.set(x>=20&&x<86&&y>=50&&y<68?[22,112,85,255]:background,(y*100+x)*4);
  }
  return measureLogo(pixels,100,100,1);
}
test('detecta margens transparentes e brancas e centraliza a marca sem alterar a imagem',()=>{
  for(const bg of [[0,0,0,0],[252,252,252,255]]){
    const f=sample(bg);
    assert.deepEqual([f.left,f.top,f.right,f.bottom],[.2,.5,.86,.68]);
    assert.equal(f.color,'#167055');const fit=fitLogo(f);assert.equal(fit.shape,'wide');assert.ok(fit.y<0&&fit.x<0);
    assert.ok(fit.zoom>100&&fit.zoom<=240);
  }
  const all=sample([51,78,117,255]);
  assert.deepEqual([all.left,all.top,all.right,all.bottom],[0,0,1,1]);
});
test('configura somente o item solicitado e combina pedidos independentes',()=>{
  const f=sample([0,0,0,0]);
  const propose=(type,prompt)=>suggestStorefront(type,prompt,f,look);
  assert.deepEqual(propose('header','cabeçalho compacto, centralizado e azul-marinho'),{align:'center',height:168,color:'#173454'});
  assert.deepEqual(propose('header','use as cores da logo'),{color:'#167055'});
  assert.deepEqual(propose('header','nao quero verde, prefiro azul'),{color:'#22578e'});
  assert.deepEqual(propose('header','cor #aa626a e 288 px'),{height:288,color:'#aa626a'});
  assert.deepEqual(propose('logo','quero uma logo maior'),{size:130});
  assert.equal(propose('logo','moldura redonda e pequena').size,68);
  assert.equal(propose('logo','moldura redonda e pequena').shape,'round');
  assert.equal(propose('logo','centro').size,90);
  assert.throws(()=>propose('header','comprar impressora'));
  assert.throws(()=>propose('logo','600 px'));
  assert.throws(()=>suggestStorefront('logo','',null,look));
  assert.throws(()=>suggestStorefront('header','use as cores da logo',null,look),/Indique uma cor/);
  assert.equal(suggestStorefront('header','',null,look).color,look.color);
});

test('reserva fundo escuro para marcas claras com transparência',()=>{
  const white=[251,251,251,255],clear=[0,0,0,0],green=[34,120,50,255];
  assert.equal(needsDarkBackdrop(new Uint8ClampedArray([...white,...clear])),true);
  assert.equal(needsDarkBackdrop(new Uint8ClampedArray([...white,...white])),false);
  assert.equal(needsDarkBackdrop(new Uint8ClampedArray([...green,...clear])),false);
});
