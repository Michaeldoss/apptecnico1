import { MediationDesk } from '@/components/service-orders/ServiceMediation';
import ReviewModeration from '@/components/reputation/ReviewModeration';
import AttendanceReviews from './AttendanceReviews';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import AdminLayout from '@/components/layout/AdminLayout';
import { supabase } from '@/integrations/supabase/client';
import { formatCurrency } from '@/lib/format';

type View = 'users' | 'services' | 'payments' | 'reports';
const titles = {
  users: 'Gestão de usuários',
  services: 'Ordens de serviço',
  payments: 'Gestão de pagamentos',
  reports: 'Relatórios da plataforma',
};
const displayDate = (d: string) => new Intl.DateTimeFormat('pt-BR').format(new Date(d));
export default function AdminRecords({ view }: { view: View }) {
  const [filter, setFilter] = useState('');
  const [limit, setLimit] = useState(100);
  const data = useQuery({
    queryKey: ['admin-registros', view, limit],
    queryFn: async () => {
      if (view === 'users') {
        const { data, error } = await supabase
          .from('usuarios')
          .select('id,nome,tipo_usuario,ativo,created_at')
          .order('created_at', { ascending: false })
          .limit(limit);
        if (error) throw error;
        return data.map((d) => [
          d.nome,
          d.tipo_usuario,
          d.ativo ? 'Ativo' : 'Inativo',
          displayDate(d.created_at),
        ]);
      }
      if (view === 'payments') {
        const { data, error } = await supabase
          .from('transacoes')
          .select('id,valor_total,status,meio_pagamento,created_at')
          .order('created_at', { ascending: false })
          .limit(limit);
        if (error) throw error;
        return data.map((d) => [
          d.id,
          formatCurrency(d.valor_total),
          d.status + ' · ' + d.meio_pagamento,
          displayDate(d.created_at),
        ]);
      }
      if (view === 'reports') {
        return Promise.all(
          (['usuarios', 'ordens_servico', 'transacoes', 'produtos'] as const).map(async (t) => {
            const { count, error } = await supabase.from(t).select('id', { count: 'exact', head: true });
            if (error) throw error;
            return [
              {
                usuarios: 'Contas cadastradas',
                ordens_servico: 'Ordens de serviço',
                transacoes: 'Transações',
                produtos: 'Produtos cadastrados',
              }[t],
              String(count ?? 0),
            ];
          }),
        );
      }
      const { data, error } = await supabase
        .from('ordens_servico')
        .select('id,titulo,categoria,status,created_at')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) throw error;
      return data.map((d) => [d.titulo, d.categoria ?? '—', d.status ?? '—', displayDate(d.created_at)]);
    },
  });
  const columns =
    view === 'reports'
      ? ['Indicador', 'Total']
      : view === 'users'
        ? ['Nome', 'Tipo de conta', 'Situação', 'Cadastro']
        : view === 'services'
          ? ['Assunto', 'Categoria', 'Situação', 'Abertura']
          : ['Transação', 'Valor', 'Situação e meio', 'Data'];
  const filtered = (data.data ?? []).filter((row) =>
    row.join(' ').toLocaleLowerCase('pt-BR').includes(filter.toLocaleLowerCase('pt-BR')),
  );
  function exportCsv() {
    const rows = [columns, ...filtered]
      .map((row) =>
        row.map((v) => '"' + (/^[=+@-]/.test(v) ? "'" : '') + v.replace(/"/g, '""') + '"').join(';'),
      )
      .join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff' + rows], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'instalei-' + view + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  return (
    <AdminLayout
      title={titles[view]}
      subtitle="Registros disponíveis para o seu nível de acesso."
      action={
        view === 'users' ? (
          <Link className="ux-primary" to="/admin/roles">
            Perfis de acesso
          </Link>
        ) : view === 'payments' ? <Link className="ux-primary" to="/pagamentos/teste-pix">Testar Pix com garantia</Link> : undefined
      }
    >
      {view==='reports' && <ReviewModeration/>}
      {view==='payments' && <><MediationDesk/><AttendanceReviews/></>}
      <div className="ux-record-tools">
        <label className="ux-list-filter">
          Pesquisar nos resultados
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Digite para filtrar"
          />
        </label>
        <button className="ux-secondary" disabled={!filtered.length} onClick={exportCsv}>
          Exportar CSV
        </button>
      </div>
      {data.isLoading ? (
        <p role="status">Carregando registros…</p>
      ) : data.isError ? (
        <p role="alert" className="ux-empty">
          Não foi possível consultar os registros.{' '}
          <button className="ux-link" onClick={() => void data.refetch()}>
            Tentar novamente
          </button>
        </p>
      ) : !filtered.length ? (
        <p className="ux-empty">Nenhum registro encontrado.</p>
      ) : (
        <div className="ux-table-scroll" role="region" aria-label={titles[view]} tabIndex={0}>
          <table>
            <caption className="sr-only">{titles[view]}</caption>
            <thead>
              <tr>
                {columns.map((c) => (
                  <th scope="col" key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((row, i) => (
                <tr key={i}>
                  {row.map((v, j) => (
                    <td key={j}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {view !== 'reports' && data.data?.length === limit && (
        <button className="ux-link" onClick={() => setLimit((n) => n + 100)}>
          Carregar mais registros
        </button>
      )}
    </AdminLayout>
  );
}
