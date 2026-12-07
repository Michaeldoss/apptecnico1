export type LookupKind = 'cep' | 'cnpj';
export type RegistryFields = Partial<Record<'cep'|'endereco'|'numero'|'complemento'|'bairro'|'cidade'|'estado'|'local'|'razao'|'fantasia'|'atividade',string>>;
const clean = (value: unknown) => typeof value === 'string' ? value.trim() : '';
export function lookupKey(kind: LookupKind, raw: string) {
  const value=raw.toUpperCase().replace(/[\s./-]/g,'');
  if (kind==='cep') return /^\d{8}$/.test(value) ? value : '';
  if(!/^[0-9A-Z]{12}\d{2}$/.test(value) || /^(.)\1+$/.test(value)) return '';
  for(const size of [12,13]) {
    let total=0;
    for(let i=0;i<size;i++) total+=(value.charCodeAt(i)-48)*(2+(size-1-i)%8);
    const remainder=total%11;
    if(Number(value[size])!==(remainder<2 ? 0 : 11-remainder)) return '';
  }
  return value;
}
export async function registryLookup(kind: LookupKind,key: string,signal: AbortSignal): Promise<RegistryFields> {
  if (!lookupKey(kind,key) || lookupKey(kind,key)!==key) throw Error('Número incompleto.');
  const endpoint=kind==='cnpj' ? 'https://brasilapi.com.br/api/cnpj/v1/'+key : 'https://viacep.com.br/ws/'+key+'/json/';
  const res=await fetch(endpoint,{signal,credentials:'omit',referrerPolicy:'no-referrer'});
  if(!res.ok) throw Error('Consulta indisponível.');
  const data=await res.json();
  if(kind==='cep') {
    if(data.erro || !data.uf) throw Error('CEP não localizado.');
    return {endereco:clean(data.logradouro),bairro:clean(data.bairro),cidade:clean(data.localidade),estado:clean(data.uf),
      local:[data.logradouro,data.bairro,[data.localidade,data.uf].filter(Boolean).join('/')].filter(Boolean).join(', ')};
  }
  if(!clean(data.razao_social) || lookupKey('cnpj',String(data.cnpj??''))!==key) throw Error('CNPJ não localizado.');
  return {razao:clean(data.razao_social),fantasia:clean(data.nome_fantasia)||clean(data.razao_social),
    atividade:clean(data.cnae_fiscal_descricao),cep:clean(data.cep),endereco:[clean(data.descricao_tipo_de_logradouro),clean(data.logradouro)].filter(Boolean).join(' '),
    numero:clean(data.numero),complemento:clean(data.complemento),bairro:clean(data.bairro),cidade:clean(data.municipio),estado:clean(data.uf)};
}
