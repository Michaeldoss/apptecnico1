import {customerQueues, customerStep, matchesCustomerSearch} from '@/lib/customer-desk';
import {visitPeriod} from '@/components/service-orders/VisitCalendar';
import {ReviewForm} from '@/components/reputation/Reputation';
import './customer-desk.css';
import { TechnicianAvatar, TechnicianRating } from '@/components/reputation/TechnicianIdentity';
import { servicePoint, type MapOrigin } from '@/lib/service-location';
import ReceivingBank from '@/components/payments/ReceivingBank';
import ServiceMediation from '@/components/service-orders/ServiceMediation';
import AttendanceIssue from '@/components/service-orders/AttendanceIssue';
import { orderTone } from '@/lib/status-tone';
import {
  AssignedTechnician,
  AssignOrderTechnician,
  TechnicianSelect,
  chooseLater,
  useOrderTechnicians,
  useOrderCoverage,
} from '@/components/service-orders/OrderTechnician';
import OrderDocuments from '@/components/service-orders/OrderDocuments';
import OrderFinance from '@/components/service-orders/OrderFinance';
import OrderConversation from '@/components/service-orders/OrderConversation';
import { CustomerAcceptance, CustomerCancellation } from '@/components/service-orders/OrderProgress';
import { newRequestDraft, requestDraftKey } from '@/lib/service-request-draft';
import { useServiceRequestDraft } from '@/hooks/useServiceRequestDraft';
import { useTrackedOrders } from '@/hooks/useTrackedOrders';
import OrderJourney from '@/components/service-orders/OrderJourney';
import { trackingState } from '@/lib/tracking-state';
import { canCancel, orderStatuses, quoteClosed, visitActive } from '@/lib/service-workflow';
import VisitFee from '@/components/service-orders/VisitFee';
import OrderQuote from '@/components/service-orders/OrderQuote';
import { useState, type FormEvent } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ChevronRight, MapPin, Plus } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import CustomerLayout from '@/components/layout/CustomerLayout';
import { equipmentTypeLabels, type EquipmentType } from '@/types/equipment';
import { serviceTypeLabels } from '@/types/technician';

const statusName: Record<string, string> = {
  ...orderStatuses,
  pendente: 'Pendente',
  aprovado: 'Aprovado',
  aprovada: 'Aprovada',
  pago: 'Pago',
  liberado: 'Liberado',
  estornado: 'Estornado',
};
const date = (raw: string | null) => (raw ? new Date(raw).toLocaleDateString('pt-BR') : 'A combinar');
const amount = (v: number | null | undefined) =>
  v == null ? 'A combinar' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const nice = (s: string | null) => statusName[s ?? ''] ?? (s || 'Não informado').replace(/_/g, ' ');
const needsTechnician = (order: { status: string | null; tecnico_id: string | null }) =>
  order.status === 'aberta' && !order.tecnico_id;

export function useCustomerOrders() { return useTrackedOrders('cliente'); }
const types: Record<string, string> = {
  assistencia: 'Assistência técnica',
  orcamento: 'Orçamento',
  visita: 'Visita técnica',
  urgente: 'Atendimento urgente',
  ...serviceTypeLabels,
};

export function OrderRequest() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const location = useLocation();
  const fromMap = location.state?.serviceOrigin as MapOrigin | undefined;
  if (!user) return null;
  const scope = requestDraftKey(user.id, params, fromMap ? location.key : undefined);
  return <RequestForm key={scope} scope={scope} client={user.id} params={params} fromMap={fromMap}/>;
}

function RequestForm({scope,client,params,fromMap}:{
  scope:string; client:string; params:URLSearchParams; fromMap?:MapOrigin;
}) {
  const directory = useOrderTechnicians();
  const mapPoint=fromMap?.point && servicePoint(fromMap.point[0],fromMap.point[1]);
  const requestedType=params.get('tipo') ?? '';
  const initialType=Object.prototype.hasOwnProperty.call(types,requestedType) ? requestedType : 'assistencia';
  const { draft, restored, storageFailed, busy, problem, setProblem, send, discard, update, lookingUp, addressNote } =
    useServiceRequestDraft(client,scope,()=>newRequestDraft(params,initialType,!!mapPoint));
  const {choice,serviceCity,usePoint}=draft;
  const {options,destination}=useOrderCoverage(directory,serviceCity,usePoint && mapPoint ? fromMap : undefined);
  const provider = options.find((t) => t.id === choice && t.id !== client);
  const candidate=provider ?? directory.data?.find(t=>t.id===choice && t.id!==client);
  const requested = params.get('equipamento') ?? params.get('equipment') ?? '';
  const machineQuery = useQuery({
    queryKey: ['request-machines', client],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('portal_equipamentos')
        .select('id,nome,marca,modelo')
        .eq('owner_id', client);
      if (error) throw error;
      return data ?? [];
    },
    retry: false,
  });
  const machines = machineQuery.data;
  function today() {
    const now = new Date();
    return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || lookingUp) return;
    const f = new FormData(e.currentTarget);
    const subject = String(f.get('title')).trim(),
      description = String(f.get('description')).trim(),
      street = String(f.get('address') ?? '').trim(),
      municipality = destination?.city ? destination.city + '/' + destination.state : serviceCity.trim(),
      place = [street,usePoint && mapPoint ? 'Ponto escolhido no mapa ('+mapPoint.map(n=>n.toFixed(5)).join(' / ')+')' : '',municipality].filter(Boolean).join(', ');
    if (!subject || description.length < 10 || !place) {
      setProblem(
        'Informe o assunto, a cidade ou endereço e descreva a necessidade em pelo menos 10 caracteres.',
      );
      return;
    }
    if (choice !== chooseLater && !provider) {
      setProblem('Selecione um técnico ou escolha “Escolher depois” para salvar o chamado.');
      return;
    }
    const machine = String(f.get('machine') ?? '').trim(),
      region = String(f.get('region') ?? ''),
      day = String(f.get('day') ?? '');
    if (day && day < today()) {
      setProblem('Escolha hoje ou uma data futura para a visita.');
      return;
    }
    const details = [
      description,
      machine && 'Equipamento: ' + machine,
      region && 'Região indicada: ' + region,
      day && 'Data de preferência: ' + day.split('-').reverse().join('/'),
    ]
      .filter(Boolean)
      .join('\n');
    await send(async () => {
      const { error } = await supabase.from('ordens_servico').insert({
        id: draft.id,
        cliente_id: client,
        tecnico_id: provider?.id ?? null,
        categoria: String(f.get('category')),
        titulo: subject,
        descricao: details,
        endereco_servico: place,
        status: 'aberta',
        prioridade: f.get('category') === 'urgente' ? 'alta' : 'normal',
      });
      if (error) throw error;
    });
  }
  const chosen = machines?.find((m) => String(m.id) === requested);
  const machineDefault = chosen ? chosen.nome : (equipmentTypeLabels[requested as EquipmentType] ?? '');
  return (
    <CustomerLayout
      title="Solicitar atendimento"
      subtitle="Conte o que aconteceu para registrar sua ordem de serviço."
    >
      {candidate && <div className="request-provider">
        <TechnicianAvatar name={candidate.nome||'Técnico'} photo={candidate.foto_perfil_url}/>
        <div><small>{provider?'Seu pedido será enviado para':'Profissional escolhido'}</small>
          <strong>{candidate.nome||'Técnico'}</strong>
          <TechnicianRating mean={candidate.stars} count={candidate.reviews_count}/>
          {!provider && <small role="status">{destination?.state?'Cobertura não confirmada para este local.':'Informe a cidade e a UF para verificar a cobertura.'}</small>}
        </div>
      </div>}
      <form key={draft.id} className="ux-form ux-order-form" onSubmit={submit} aria-busy={busy}>
        {restored && <p className="ux-wide" role="status">
          {busy && draft.attempted ? 'Conferindo o envio…' : 'Rascunho recuperado nesta aba.'}{' '}
          <button type="button" className="ux-link" disabled={busy} onClick={discard}>Descartar rascunho</button>
        </p>}
        {storageFailed && <p className="ux-wide" role="status">Não foi possível guardar o rascunho nesta aba. Mantenha a página aberta até confirmar o envio.</p>}
        <label>
          Tipo de atendimento
          <select
            name="category"
            value={draft.category}
            onChange={e=>update({category:e.target.value})}
          >
            {Object.entries(types).map(([key, val]) => (
              <option key={key} value={key}>
                {val}
              </option>
            ))}
          </select>
        </label>
        <label>
          Assunto
          <input name="title" value={draft.title} onChange={e=>update({title:e.target.value})} maxLength={150} required placeholder="Ex.: falha na impressão do branco" />
        </label>
        <label>
          Máquina <small>opcional</small>
          <input
            name="machine"
            value={draft.machine ?? machineDefault}
            onChange={e => update({machine:e.target.value})}
            list="registered-machines"
            maxLength={160}
            placeholder="Modelo ou tipo de equipamento"
          />
          <datalist id="registered-machines">
            {machines?.map((m) => (
              <option key={m.id} value={m.nome} />
            ))}
          </datalist>
        </label>
        {machineQuery.isError && <p className="ux-wide" role="status">Não foi possível carregar suas máquinas. Você pode digitar o modelo ou <button className="ux-link" type="button" onClick={() => void machineQuery.refetch()}>consultar novamente</button>.</p>}
        <label>
          Onde percebeu o problema? <small>opcional</small>
          <select name="region" value={draft.region} onChange={e=>update({region:e.target.value})}>
            <option value="">Não sei informar</option>
            {[
              'Entrada de material',
              'Carro de impressão',
              'Saída do material',
              'Painel de controle',
              'Outra região',
            ].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label className="ux-wide">
          Descrição
          <textarea
            name="description" value={draft.description} onChange={e=>update({description:e.target.value})}
            rows={4}
            minLength={10}
            maxLength={4000}
            required
            placeholder="O que a máquina está fazendo? Quando começou?"
          />
        </label>
        {mapPoint && <label className="tech-later ux-wide"><input type="checkbox" checked={usePoint} onChange={e=>update({usePoint:e.target.checked})}/> Usar o ponto que selecionei no mapa como local da visita</label>}
        <label>CEP do atendimento <small>opcional</small><input name="cep" value={draft.cep} onChange={e=>update({cep:e.target.value})} autoComplete="postal-code" maxLength={9} inputMode="numeric"/></label>
        <span role="status" aria-live="polite" className="br-lookup-note">{addressNote}</span>
        <label>Cidade e UF do atendimento<input name="serviceCity" autoComplete="address-level2" placeholder="Ex.: Joinville/SC" required
          value={serviceCity} onChange={e=>update({usePoint:false,serviceCity:e.target.value})} maxLength={120}/></label>
        <label>
          Rua e número do serviço <small>opcional</small>
          <input name="address" value={draft.address} onChange={e=>update({address:e.target.value})} autoComplete="street-address" maxLength={135} />
        </label>
        <label>
          Data de preferência <small>opcional</small>
          <input name="day" value={draft.day} onChange={e=>update({day:e.target.value})} type="date" min={today()} />
        </label>
        <TechnicianSelect
          directory={directory} eligible={options} destination={destination}
          client={client}
          value={provider?.id ?? (choice === chooseLater ? chooseLater : '')}
          onChange={choice=>update({choice})}
          allowLater
        />
        {provider && (
          <p className="ux-wide">
            Técnico selecionado: {provider.nome || 'Técnico'}. O pedido aparecerá no painel desse
            profissional.
          </p>
        )}
        {choice === chooseLater && (
          <p className="ux-wide">
            O pedido ficará salvo. Você poderá escolher o técnico nos detalhes, usando o mesmo protocolo.
          </p>
        )}
        {choice && choice !== chooseLater && !provider && directory.isSuccess && (!candidate || destination?.state) && (
          <p role="status" className="ux-wide">
            Não foi possível confirmar esse técnico para o atendimento. Confira o local ou escolha outro profissional.
          </p>
        )}
        {problem && (
          <p role="alert" className="ux-wide">
            {problem}
          </p>
        )}
        <div className="ux-inline ux-wide">
          <button className="ux-primary" disabled={busy || lookingUp}>
            {busy || lookingUp
              ? lookingUp ? 'Consultando CEP…' : 'Registrando…'
              : choice === chooseLater
                ? 'Salvar para escolher depois'
                : 'Encaminhar pedido'}
          </button>
          <Link className="ux-link" to="/cliente/servicos">
            Meus serviços
          </Link>
        </div>
      </form>
    </CustomerLayout>
  );
}
type View = 'list' | 'orders' | 'detail' | 'payments' | 'payment';
export default function OrderCenter({ view = 'list' }: { view?: View }) {
  const { user } = useAuth();
  const [params,setParams] = useSearchParams();
  const location=useLocation();
  const { id } = useParams();
  const [filter, setFilter] = useState<string>(location.state?.serviceSearch ?? params.get('busca') ?? '');
  const raw=params.get('fila')??'';
  const queue=Object.keys(customerQueues).includes(raw)?raw:'todos';
  const orders = useCustomerOrders();
  const all=orders.data??[];
  const shown=all.filter(o=>(queue==='todos'||customerStep(o).queue===queue) && matchesCustomerSearch(o,filter));
  const backQueue=location.state?.serviceQueue;
  const back=Object.keys(customerQueues).includes(backQueue)?'?fila='+backQueue:'';
  const isMoney = view === 'payments' || view === 'payment';
  const money = useQuery({
    queryKey: ['customer-transactions', user?.id],
    enabled: view === 'payment' && !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('transacoes')
        .select('id,servico_id,valor_total,status,meio_pagamento,created_at,etapa_contratada')
        .eq('cliente_id', user!.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const titles = {
    list: 'Meus serviços',
    orders: 'Ordens de serviço',
    detail: 'Detalhes do atendimento',
    payments: 'Pagamentos',
    payment: 'Detalhes do pagamento',
  };
  const key = id;
  const order = orders.data?.find((o) => o.id === key);
  const selectedPayment = money.data?.filter((t) => !id || t.id === id || t.servico_id === id) ?? [];
  const loading = view === 'payment' ? money.isLoading : orders.isLoading;
  const failed = view === 'payment' ? money.isError : orders.isError;
  return (
    <CustomerLayout
      title={titles[view]}
      action={
        <Link className="ux-primary" to="/cliente/solicitar-servico">
          <Plus size={16} /> Novo pedido
        </Link>
      }
    >
      {view==='payments' && <ReceivingBank profile="/cliente/perfil"/>}
      {loading ? (
        <p role="status" className="ux-empty">
          Carregando…
        </p>
      ) : failed ? (
        <div className="ux-empty" role="alert">
          Não foi possível consultar os dados.{' '}
          <button className="ux-link" onClick={() => void (view === 'payment' ? money : orders).refetch()}>
            Tentar novamente
          </button>
        </div>
      ) : view === 'payments' ? (
        <OrderFinance orders={orders.data ?? []}/>
      ) : isMoney ? (
        <div className="ux-records">
          {selectedPayment.length ? (
            selectedPayment.map((t) => (
              <article key={t.id}>
                <div>
                  <h2>
                    {orders.data?.find((o) => o.id === t.servico_id)?.titulo ?? 'Pagamento de serviço'}
                  </h2>
                  <p>
                    {t.etapa_contratada && (t.etapa_contratada==='entrada'?'Entrada · ':'Saldo final · ')}{date(t.created_at)} · {t.meio_pagamento} · {nice(t.status)}
                  </p>
                </div>
                <strong>{amount(t.valor_total)}</strong>
                {t.servico_id && <Link className="ux-link" to={'/cliente/servicos/' + t.servico_id}>Abrir atendimento</Link>}
              </article>
            ))
          ) : (
            <p className="ux-empty">Nenhum pagamento encontrado para esta conta.</p>
          )}
        </div>
      ) : key ? (
        <div className="ux-order-sheet">
          {order ? (
            <>
              <OrderJourney order={order} role="cliente" links={false}/>
              {order.tecnico_id && <ServiceMediation key={'mediacao-'+order.id} order={order}/>}
              {order.tecnico_id && order.cotacao==='aprovado' && <AttendanceIssue key={'presenca-'+order.id} order={order}/>}
              {order.tecnico_id && <VisitFee key={order.id} order={order}/>}
              {order.tecnico_id && <OrderDocuments key={'docs-' + order.id} order={order.id}/>}
              {!order.mediacao_ativa && order.status === 'aguardando_aceite' && user && (
                <CustomerAcceptance
                  key={order.id + '-' + order.versao_etapa}
                  id={order.id}
                  version={order.versao_etapa}
                  client={user.id}
                />
              )}
              {order.tecnico_id && user && (
                <OrderQuote
                  orderId={order.id}
                  client={user.id}
                  technician={order.tecnico_id}
                  closed={!!order.mediacao_ativa || quoteClosed(order.status)}
                />
              )}
              <p className="whitespace-pre-line">{order.descricao}</p>
              {needsTechnician(order) && user && (
                <AssignOrderTechnician key={order.id} orderId={order.id} client={user.id} address={order.endereco_servico} />
              )}
              <dl>
                {order.tecnico_id && (
                  <>
                    <dt>Técnico responsável</dt>
                    <dd>
                      <AssignedTechnician id={order.tecnico_id} />
                    </dd>
                  </>
                )}
                <dt>Local do serviço</dt>
                <dd>{order.endereco_servico || 'A combinar'}</dd>
                <dt>Agendamento</dt>
                <dd>
                  {order.data_agendada
                    ? new Date(order.data_agendada).toLocaleString('pt-BR')
                    : 'A combinar'}
                </dd>
                <dt>Valor da ordem</dt>
                <dd>{amount(order.valor_total)}</dd>
                <dt>Protocolo</dt>
                <dd>{order.id}</dd>
              </dl>
              {order.tecnico_id && user && (
                <OrderConversation key={order.id + user.id + order.tecnico_id} order={order.id} technician={order.tecnico_id} user={user.id} />
              )}
              {order.status === 'contestada' && (
                <p role="status">Contestação registrada. Aguardando a correção do técnico.</p>
              )}
              {order.aceite_final_em && (
                <p>
                  Conclusão confirmada por você em {new Date(order.aceite_final_em).toLocaleString('pt-BR')}
                  .
                </p>
              )}
              {!order.mediacao_ativa && canCancel(order.status) && user && <CustomerCancellation key={order.id} id={order.id} version={order.versao_etapa} client={user.id}/>}
            </>
          ) : (
            <p>Atendimento não encontrado nesta conta.</p>
          )}
          <Link className="ux-link" to={(location.state?.fromOrders?'/cliente/ordens':'/cliente/servicos')+back} state={{serviceSearch:location.state?.serviceSearch}}>
            Voltar aos meus serviços
          </Link>
        </div>
      ) : (
        <>
          <nav className="tech-filters client-filters" aria-label="Filtrar serviços">
            {Object.entries(customerQueues).map(([key,label])=>{
              const n=key==='todos'?all.length:all.filter(o=>customerStep(o).queue===key).length;
              if(!n && key!==queue && key!=='todos') return null;
              return <button key={key} type="button" aria-pressed={queue===key} onClick={()=>{
                const next=new URLSearchParams(params);
                next.set('fila',key);
                setParams(next,{preventScrollReset:true});
              }}>{label} · {n}</button>;
            })}
          </nav>
          <label className="ux-list-filter">
            Pesquisar atendimentos
            <input type="search" value={filter} onChange={(e)=>setFilter(e.target.value)}
              placeholder="Assunto, protocolo, local ou equipamento"/>
          </label>
          <div className="client-jobs">
            {shown.map(o=>{
              const step=customerStep(o);
              const state=trackingState(o,'cliente');
              return <article key={o.id} data-queue={step.queue}>
                <div>
                  <span className="ux-status portal-status" data-tone={orderTone(o)}>{state.label}</span>
                  <h2>{o.titulo || 'Atendimento'}</h2>
                  <small>OS-{o.id.slice(0,8).toUpperCase()} · {date(o.created_at)} · {o.endereco_servico || 'Local a combinar'}</small>
                  {o.data_agendada && visitActive(o.status) && <p><strong>{visitPeriod(o)}</strong></p>}
                  {o.cotacao==='aprovado' && o.valor_total!=null && <p>Orçamento aprovado · <strong>{amount(o.valor_total)}</strong></p>}
                  <p>{step.hint??state.hint}</p>
                  {step.queue==='encerrados' && o.tecnico_id && <ServiceRating id={o.id}/>}
                </div>
                <Link to={'/cliente/servicos/'+o.id} state={{serviceSearch:filter,serviceQueue:queue,fromOrders:view==="orders"}}>
                  {step.action}<ChevronRight size={16}/>
                </Link>
              </article>;
            })}
            {!shown.length && <div className="ux-empty">
              <p role="status">{all.length?'Nenhum atendimento nesta seleção.':'Você ainda não tem atendimentos registrados.'}</p>
              {all.length ? <button className="ux-link" onClick={()=>{setFilter('');setParams({});}}>Limpar filtros</button> :
                <Link className="ux-link" to="/cliente/solicitar-servico">Solicitar atendimento</Link>}
            </div>}
          </div>
        </>
      )}
    </CustomerLayout>
  );
}

function ServiceRating({id}:{id:string}) {
  const [open,setOpen]=useState(false);
  return <details className="client-rating" onToggle={e=>{if(e.currentTarget.open)setOpen(true)}}>
    <summary>Avaliação do atendimento</summary>
    {open && <ReviewForm id={id} context="servico" showUnavailable/>}
  </details>;
}
