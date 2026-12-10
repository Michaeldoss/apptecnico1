import {paymentGroup} from '@/lib/technician-desk';
import '@/pages/technician/desk.css';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Banknote, CreditCard, FileCheck2 } from 'lucide-react';
import { formatCurrency } from '@/lib/format';
import { moneyLabels } from '@/lib/service-payments';
import { statusTone } from '@/lib/status-tone';
import type { TrackedOrder } from './OrderJourney';

export default function OrderFinance({
  orders,
  technician = false,
}: {
  orders: TrackedOrder[];
  technician?: boolean;
}) {
  const [filter,setFilter]=useState('todos');
  const labels={todos:'Todos',sem:'Sem cobrança',pendentes:'Pendentes',retidos:'Retidos',liberados:'Liberados',revisao:'Em análise',devolucoes:'Devoluções e cancelamentos'};
  const [term, setTerm] = useState('');
  const entries = orders.filter((o) => o.cotacao === 'aprovado' || o.financeiro !== 'sem_pagamento');
  const rows = entries.filter((o) =>
    (filter==='todos' || paymentGroup(o)===filter) &&
    [o.titulo, o.id]
      .join(' ')
      .toLocaleLowerCase('pt-BR')
      .includes(term.trim().toLocaleLowerCase('pt-BR')),
  );
  return (
    <section className="order-finance" aria-label="Financeiro dos atendimentos">
      <h2>{technician ? 'Recebimentos por atendimento' : 'Pagamentos por atendimento'}</h2>
      <Link className="ux-link" to="/pagamentos/teste-pix">Simular pagamento protegido</Link>
      {entries.length > 0 && (
        <label className="ux-list-filter">
          Buscar por serviço ou protocolo
          <input type="search" value={term} onChange={(e) => setTerm(e.target.value)} />
        </label>
      )}
      {entries.length>0 && <>
        <nav className={technician?"tech-filters":"tech-filters client-filters"} aria-label={technician?"Filtrar recebimentos":"Filtrar pagamentos"}>
          {Object.entries(labels).map(([key,label])=>{
            const count=key==='todos'?entries.length:entries.filter(o=>paymentGroup(o)===key).length;
            return count || key===filter ? <button key={key} type="button" aria-pressed={filter===key} onClick={()=>setFilter(key)}>{label} · {count}</button> : null;
          })}
        </nav>
        <p className="tech-note" role="status">{rows.length} de {entries.length} atendimentos · Valor retido na seleção <strong>{formatCurrency(rows.reduce((sum,o)=>sum+Math.round((o.valor_retido??0)*100),0)/100)}</strong>. {technician?'Valores retidos ainda não estão disponíveis para saque.':'O valor retido ainda não foi repassado ao técnico.'}</p>
      </>}
      {rows.map((o) => (
        <article key={o.id} className="oj-card">
          <header className="oj-top">
            <h3>{o.titulo}</h3>
            <span className="portal-status" data-tone={statusTone(o.financeiro)}>
              {o.financeiro === 'sem_pagamento'
                ? 'Sem cobrança'
                : (moneyLabels[o.financeiro] ?? 'Em análise')}
            </span>
          </header>
          {o.cotacao === 'aprovado' && o.valor_total != null && (
            <p>
              <FileCheck2 size={17} /> Orçamento contratado{' '}
              <strong>{formatCurrency(o.valor_total)}</strong>
            </p>
          )}
          {o.valor_retido != null && (
            <p>
              <CreditCard size={17} /> Retido <strong>{formatCurrency(o.valor_retido)}</strong>
            </p>
          )}
          {o.valor_tecnico != null && o.valor_cliente != null && (
            <p>
              <Banknote size={17} /> Técnico {formatCurrency(o.valor_tecnico)} · Cliente{' '}
              {formatCurrency(o.valor_cliente)}
            </p>
          )}
          {o.financeiro === 'sem_pagamento' && (
            <p>
              O aceite registrou a contratação. A cobrança protegida pelo Instalei ainda está
              indisponível.
            </p>
          )}
          <Link
            className="ux-link"
            to={technician ? '/tecnico/servicos?ordem=' + o.id : '/cliente/servicos/' + o.id}
          >
            Abrir atendimento
          </Link>
          {!technician && !['sem_pagamento', 'aguardando_custodia'].includes(o.financeiro) && (
            <Link className="ux-link" to={'/cliente/pagamentos/' + o.id}>
              {' '}
              Ver lançamentos
            </Link>
          )}
        </article>
      ))}
      {!rows.length && (
        <p className="ux-empty">
          {entries.length
            ? 'Nenhum serviço corresponde à busca.'
            : 'Seus orçamentos aprovados e pagamentos de serviços aparecerão aqui.'}
        </p>
      )}
    </section>
  );
}
