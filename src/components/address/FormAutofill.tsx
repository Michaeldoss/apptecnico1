import { useEffect, useRef, useState } from 'react';
import { lookupKey, registryLookup, type LookupKind, type RegistryFields } from '@/lib/brasil-cadastro';

const addressNames = {cep:'cep',endereco:'endereco',numero:'numero',complemento:'complemento',bairro:'bairro',cidade:'cidade',estado:'estado'};
type Props = {onFilled?:(form:HTMLFormElement)=>void;cep?:string;cnpj?:string;fields?:Partial<Record<keyof RegistryFields,string>>;address?:boolean;citySearch?:boolean;includeCityState?:boolean};
export default function FormAutofill({onFilled,cep,cnpj,fields,address=true,citySearch=false,includeCityState=false}:Props) {
  const anchor=useRef<HTMLSpanElement>(null);
  const onFilledRef=useRef(onFilled);
  useEffect(()=>{onFilledRef.current=onFilled;},[onFilled]);
  const [message,setMessage]=useState('');
  const mapping=JSON.stringify({...(address ? addressNames : {}),...fields});
  useEffect(()=>{
    const form=anchor.current?.closest('form');
    if(!form) return;
    let timer:ReturnType<typeof setTimeout>,timeout:ReturnType<typeof setTimeout>,active:AbortController | undefined;
    const names:Record<string,string>=JSON.parse(mapping);
    const control=(name:string)=> {
      const node=form.elements.namedItem(name);
      return node instanceof HTMLInputElement || node instanceof HTMLSelectElement || node instanceof HTMLTextAreaElement ? node : null;
    };
    function stop(){clearTimeout(timer);clearTimeout(timeout);active?.abort();}
    function onInput(event:Event) {
      const input=event.target;
      if(!(input instanceof HTMLInputElement)) return;
      const kind:LookupKind|null=input.name===cep?'cep':input.name===cnpj?'cnpj':null;
      if(!kind) return;
      stop();setMessage('');
      if(citySearch) input.setCustomValidity('');
      const key=lookupKey(kind,input.value);
      if(!key) {
        if(kind==='cnpj' && input.value.replace(/[./\s-]/g,'').length===14) setMessage('Confira os dígitos do CNPJ informado.');
        return;
      }
      if(citySearch) input.setCustomValidity('Aguarde a consulta do CEP ou digite a cidade.');
      const before=Object.fromEntries(Object.values(names).map(name=>[name,control(name)?.value]));
      const controller=new AbortController();
      active=controller;
      timer=setTimeout(async()=>{
        setMessage('Consultando '+kind.toUpperCase()+'…');
        timeout=setTimeout(()=>controller.abort('timeout'),6500);
        try {
          const result=await registryLookup(kind,key,controller.signal);
          if(controller.signal.aborted || lookupKey(kind,input.value)!==key) return;
          // A different street must not inherit the number or unit from the previous delivery address.
          if(kind==='cep' && names.endereco && before[names.endereco] && result.endereco!==before[names.endereco]) {
            for(const key of ['numero','complemento']) {
              const name=names[key], el=name && control(name);
              if(el && el.value===before[name]) el.value='';
            }
          }
          for(const [field,value] of Object.entries(result)) {
            const name=names[field],target=name && control(name);
            if(!target || target===input || ('readOnly' in target && target.readOnly) || target.value!==before[name] || target.disabled) continue;
            target.value=value;
          }
          if(citySearch && result.cidade) {
            input.value=includeCityState && result.estado ? result.cidade+' / '+result.estado : result.cidade;
            input.setCustomValidity('');
          }
          onFilledRef.current?.(form);
          const summary=kind==='cnpj' ? result.razao : [result.endereco,result.bairro,result.cidade,result.estado].filter(Boolean).join(' · ');
          setMessage([summary, Object.keys(names).length ? 'Confira os dados antes de salvar.' : ''].filter(Boolean).join('. '));
        } catch {
          if(!controller.signal.aborted || controller.signal.reason==='timeout') {
            if(citySearch) input.setCustomValidity('Informe a cidade para continuar.');
            setMessage(kind.toUpperCase()+' não localizado ou consulta indisponível. Você pode continuar manualmente.');
          }
        } finally {if (active===controller) clearTimeout(timeout);}
      },300);
    }
    form.addEventListener('input',onInput);
    return ()=>{stop();form.removeEventListener('input',onInput);};
  },[cep,cnpj,mapping,citySearch,includeCityState]);
  return <span ref={anchor} role="status" aria-live="polite" className="br-lookup-note">{message}</span>;
}
