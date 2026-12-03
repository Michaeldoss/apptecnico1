import { useEffect, useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CalendarDays, CheckCheck, ChevronRight, FileText, MessageCircle, Smartphone, Wrench } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Workspace from '@/components/layout/Workspace';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import type { AlertArea } from '@/components/service-orders/AlertBell';
import type { Database } from '@/integrations/supabase/types';

type Aviso = Database['public']['Tables']['avisos_os']['Row'];
type Preference = { final: string | null; codigo: string | null };
const fields = 'id,evento,titulo,ordem_id,criado_em,lido_em,ordens_servico(titulo)';
function destination(area: AlertArea, a: Pick<Aviso, 'evento' | 'ordem_id'>) {
  if (a.evento === 'mensagem') return '/' + area + '/mensagens?ordem=' + a.ordem_id;
  return area === 'cliente' ? '/cliente/servicos/' + a.ordem_id : '/tecnico/servicos?ordem=' + a.ordem_id;
}
async function preference(action: string) {
  const {data,error} = await supabase.rpc('preferencia_avisos_wa', {p_acao:action});
  if (error) throw error;
  return data as Preference;
}
function WhatsAppSettings({ uid }: { uid: string }) {
  const cache = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const key = ['preferencia-avisos', uid];
  const prefs = useQuery({queryKey:key,queryFn:()=>preference('consultar'),refetchInterval:confirming ? 4000 : false});
  const channel = useQuery({queryKey:['canal-avisos'],queryFn:async () => {
    const r=await supabase.functions.invoke<{numero: string | null}>('avisos-whatsapp/canal',{method:'GET'});
    if(r.error || !r.data) throw new Error('Canal indisponível');
    return r.data.numero;
  },staleTime:60000});
  const change = useMutation({mutationFn:preference,onSuccess:(data)=>{
    cache.setQueryData(key,data);
    setConfirming(!!data.codigo);
  }});
  const last = prefs.data?.final;
  const code = prefs.data?.codigo;
  useEffect(()=>{ if (!code) setConfirming(false); },[code]);
  return <section className="oa-channel" aria-label="Preferência de WhatsApp">
    <Smartphone size={23} aria-hidden="true"/><div><h2>Avisos no WhatsApp</h2>
    {prefs.isLoading || channel.isLoading ? <p>Consultando seu canal…</p> : prefs.isError || channel.isError ?
      <p role="alert">Não foi possível consultar o canal. <button onClick={()=>{void prefs.refetch(); void channel.refetch();}}>Tentar novamente</button></p> :
      <>
      {last ? <p>Autorizado no número com final <strong>{last}</strong>.</p> :
        <p>{channel.data ? 'Receba um aviso com o link quando houver uma atualização no seu chamado.' : 'O número de envio do Instalei ainda está em configuração. Seus avisos aparecem aqui no painel.'}</p>}
      {last ? <button disabled={change.isPending} onClick={()=>change.mutate('desativar')}>Desativar avisos no WhatsApp</button> :
        channel.data && (code ? <>
          <p>Envie a mensagem de ativação pelo número que vai receber os avisos. O código vale por 10 minutos.</p>
          <a className="oa-action" href={'https://wa.me/'+channel.data+'?text='+encodeURIComponent('ATIVAR INSTALEI '+code)}
            target="_blank" rel="noreferrer" onClick={()=>setConfirming(true)}>Confirmar pelo meu WhatsApp</a>
        </> : <button className="oa-action" disabled={change.isPending} onClick={()=>change.mutate('iniciar')}>Ativar no meu WhatsApp</button>)}
      </>}
      {change.isError && <p role="alert">Não foi possível salvar. Tente novamente.</p>}
    </div></section>;
}
export default function OrderAlerts({area}:{area:AlertArea}) {
  const {user} = useAuth();
  const uid=user?.id;
  const cache=useQueryClient();
  const navigate=useNavigate();
  const [params]=useSearchParams();
  const opening=params.get('abrir');
  const [unread,setUnread]=useState(false);
  const key=['avisos-os',uid,area];
  const list=useInfiniteQuery({queryKey:[...key,'lista',unread],enabled:!!uid && !opening,initialPageParam:0,
    queryFn:async({pageParam})=>{
      let q=supabase.from('avisos_os').select(fields).eq('destinatario',uid!).eq('papel',area);
      if(unread) q=q.is('lido_em',null);
      const {data,error}=await q.order('criado_em',{ascending:false}).order('id',{ascending:false}).range(pageParam,pageParam+24);
      if(error) throw error;
      return data;
    },getNextPageParam:(last,pages)=>last.length===25?pages.length*25:undefined,refetchInterval:30000});
  const direct=useQuery({queryKey:[...key,'abrir',opening],enabled:!!uid && !!opening,retry:false,queryFn:async()=>{
    const {data,error}=await supabase.from('avisos_os').select('id,evento,ordem_id').eq('destinatario',uid!).eq('papel',area).eq('id',opening!).maybeSingle();
    if(error || !data) throw new Error('Aviso indisponível');
    return data;
  }});
  const mark=useMutation({mutationFn:async(id:string)=>{
    const {error}=await supabase.rpc('ler_aviso_os',{p_id:id});
    if(error) throw error;
  },onSuccess:()=>{void cache.invalidateQueries({queryKey:key});}});
  const {mutate:read}=mark;
  useEffect(()=>{
    if(!opening || !direct.data) return;
    read(direct.data.id);
    navigate(destination(area,direct.data),{replace:true});
  },[direct.data,opening,area,navigate,read]);
  const rows=[...new Map(list.data?.pages.flat().map(a=>[a.id,a])).values()];
  return <Workspace area={area} title="Avisos do atendimento" subtitle="Acompanhe os chamados que precisam da sua atenção.">
    {opening ? <div className="oa-list">{direct.isError ? <p>Este aviso está indisponível para sua conta. <Link to={'/'+area+'/avisos'}>Ver meus avisos</Link></p> : <p>Abrindo o atendimento…</p>}</div> : <>
      <section className="oa-list"><div className="oa-heading"><h2><Bell size={20}/> Atividade</h2><div className="oa-tabs">
        <button aria-pressed={!unread} onClick={()=>setUnread(false)}>Todos</button>
        <button aria-pressed={unread} onClick={()=>setUnread(true)}>Não lidos</button>
      </div></div>
      {list.isError && <p role="alert">Não foi possível carregar os avisos. <button onClick={()=>void list.refetch()}>Tentar novamente</button></p>}
      {list.isLoading && <p role="status">Buscando avisos…</p>}
      {list.isSuccess && !rows.length && <div className="oa-empty"><CheckCheck size={26}/><p>{unread ? 'Você está em dia com seus avisos.' : 'Você ainda não recebeu avisos. Novas mensagens, orçamentos e visitas aparecerão aqui.'}</p></div>}
      {rows.map(a=>{
        const Icon=a.evento==='mensagem'?MessageCircle:a.evento.startsWith('orcamento_')?FileText:a.evento==='agendada'?CalendarDays:Wrench;
        return <Link key={a.id} className={'oa-row'+(a.lido_em?'':' oa-new')} to={destination(area,a)} onClick={()=>{if(!a.lido_em) read(a.id);}}>
          <span className="oa-icon"><Icon size={19}/></span><span><strong>{a.titulo}</strong>
          <small>{a.ordens_servico?.titulo || 'Atendimento'} · {new Date(a.criado_em).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}</small></span>
          {!a.lido_em && <span className="oa-dot" aria-label="Não lido"/>}<ChevronRight size={17}/></Link>;
      })}
      {list.hasNextPage && <button disabled={list.isFetchingNextPage} onClick={()=>void list.fetchNextPage()}>Carregar mais avisos</button>}
      </section>{uid && <WhatsAppSettings uid={uid}/>}
    </>}
  </Workspace>;
}
