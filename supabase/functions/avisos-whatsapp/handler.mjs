const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const phone = /^[1-9]\d{7,14}$/;
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization,apikey,content-type,x-client-info',
  'access-control-allow-methods': 'GET, OPTIONS',
};
export function configured(c) {
  return !!(phone.test(c.number || '') && /^\d+$/.test(c.id || '') && c.token && c.secret && c.verify
    && /^[a-z0-9_]+$/.test(c.template || '') && /^v\d+\.0$/.test(c.version || ''));
}
async function signed(raw, signature, secret) {
  if (!/^sha256=[a-f0-9]{64}$/.test(signature || '')) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC',hash:'SHA-256'}, false, ['verify']);
  const bytes = Uint8Array.from(signature.slice(7).match(/../g), (s) => parseInt(s,16));
  return crypto.subtle.verify('HMAC',key,bytes,encoder.encode(raw));
}
async function receipt(rpc, id, state, provider=null, err=null) {
  await rpc('resultado_aviso_wa',{p_aviso:id,p_estado:state,p_provedor:provider,p_erro:err});
}
async function deliver(row,c,rpc,post) {
  const body = {messaging_product:'whatsapp',to:row.fone,type:'template',biz_opaque_callback_data:row.aviso,
    template:{name:c.template,language:{code:'pt_BR'},components:[
      {type:'body',parameters:[{type:'text',text:row.titulo}]},
      {type:'button',sub_type:'url',index:'0',parameters:[{type:'text',text:row.caminho}]},
    ]}};
  let state='incerto', id=null, code=null;
  try {
    const response=await post('https://graph.facebook.com/'+c.version+'/'+c.id+'/messages',{
      method:'POST',headers:{Authorization:'Bearer '+c.token,'Content-Type':'application/json'},
      body:JSON.stringify(body),signal:AbortSignal.timeout(10000),
    });
    const result=await response.json().catch(()=>({}));
    id=result.messages?.[0]?.id || null;
    if (response.ok && id) state='aceito';
    else if (response.status===429) state='limite';
    else if (response.status>=400 && response.status<500) state='falha';
    if (!response.ok) code=String(result.error?.code ?? response.status);
  } catch { code='rede'; }
  await receipt(rpc,row.aviso,state,id,code);
}

export function makeHandler(c,rpc,post=fetch) {
  return async (req) => {
    const url=new URL(req.url);
    if (url.pathname.endsWith('/canal')) {
      if(req.method==='OPTIONS') return new Response(null,{headers:cors});
      if(req.method!=='GET') return new Response(null,{status:405,headers:cors});
      return Response.json({numero:configured(c)?c.number:null},{headers:{...cors,'cache-control':'no-store'}});
    }
    if (url.pathname.endsWith('/despachar')) {
      if(req.method!=='POST') return new Response(null,{status:405});
      const key=(await req.json().catch(()=>({})))?.chave;
      if(!uuid.test(key || '') || !await rpc('consumir_despertador_wa',{p_chave:key})) return new Response(null,{status:403});
      if (!configured(c)) return new Response(null,{status:503});
      const work=await rpc('reservar_avisos_wa',{});
      await Promise.all(work.map(row=>deliver(row,c,rpc,post)));
      return new Response(null,{status:204});
    }
    if (req.method==='GET' && c.verify && url.searchParams.get('hub.mode')==='subscribe'
      && url.searchParams.get('hub.verify_token')===c.verify)
      return new Response(url.searchParams.get('hub.challenge'),{headers:{'content-type':'text/plain'}});
    if(req.method!=='POST' || !c.secret || !c.id) return new Response(null,{status:403});
    const raw=await req.text();
    if(!await signed(raw,req.headers.get('x-hub-signature-256'),c.secret)) return new Response(null,{status:403});
    const event=JSON.parse(raw);
    if(event.object==='whatsapp_business_account') for(const entry of event.entry || []) {
      for(const {value,field} of entry.changes || []) {
        if(field!=='messages' || value?.metadata?.phone_number_id!==c.id) continue;
        for(const m of value.messages || []) {
          if(m.type!=='text' || !phone.test(m.from)) continue;
          const text=m.text?.body?.trim() || '';
          const code=text.match(/^ATIVAR INST[Aa]LEI ([0-9a-f-]{36})$/i)?.[1];
          const stop=/^(SAIR|PARAR|STOP|DESATIVAR)$/i.test(text);
          if(stop || (code && uuid.test(code))) await rpc('confirmar_fone_avisos_wa',{p_fone:m.from,p_codigo:stop?null:code});
        }
        for(const s of value.statuses || []) {
          const state={sent:'aceito',delivered:'entregue',read:'lido',failed:'falha'}[s.status];
          if(state && uuid.test(s.biz_opaque_callback_data || ''))
            await receipt(rpc,s.biz_opaque_callback_data,state,s.id,String(s.errors?.[0]?.code ?? '') || null);
        }
      }
    }
    return new Response(null,{status:204});
  };
}
