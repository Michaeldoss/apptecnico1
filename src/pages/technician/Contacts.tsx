import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import TechnicianLayout from '@/components/layout/TechnicianLayout';

export default function Contacts({ messages = false }: { messages?: boolean }) {
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const found = useQuery({
    queryKey: ['technician-contacts', user?.id, messages],
    enabled: !!user,
    queryFn: async () => {
      if (messages) {
        const { data, error } = await supabase
          .from('whatsapp_messages')
          .select('id,customer_name,customer_phone,message_content,created_at')
          .eq('user_id', user!.id)
          .order('created_at', { ascending: false })
          .limit(100);
        if (error) throw error;
        return data.map((m) => ({
          id: m.id,
          name: m.customer_name || m.customer_phone,
          phone: m.customer_phone,
          detail: m.message_content,
          date: m.created_at,
        }));
      }
      const { data, error } = await supabase
        .from('ordens_servico')
        .select('id,titulo,cliente_id,created_at')
        .eq('tecnico_id', user!.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      const contacts=await supabase.from('contatos_dos_atendimentos').select('cliente_id,nome,telefone');
      if (contacts.error) throw contacts.error;
      const byId=new Map(contacts.data.map(c=>[c.cliente_id,c]));
      const seen = new Set<string>();
      return data
        .filter((o) => o.cliente_id && !seen.has(o.cliente_id) && seen.add(o.cliente_id))
        .map((o) => ({
          id: o.cliente_id!,
          name: byId.get(o.cliente_id!)?.nome || 'Cliente do atendimento',
          phone: byId.get(o.cliente_id!)?.telefone || '',
          detail: o.titulo,
          date: o.created_at,
        }));
    },
  });
  const rows = (found.data ?? []).filter((r) =>
    [r.name, r.detail, r.phone].join(' ').toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <TechnicianLayout
      title={messages ? 'Mensagens' : 'Meus clientes'}
      subtitle={
        messages
          ? 'Histórico recente do canal de WhatsApp vinculado à sua conta.'
          : 'Clientes vinculados às suas ordens de serviço.'
      }
      action={
        <Link className="ux-primary" to={messages ? '/tecnico/configuracoes' : '/tecnico/servicos'}>
          {messages ? 'Configurar canal' : 'Meus chamados'}
        </Link>
      }
    >
      <label className="ux-list-filter">
        Pesquisar
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Nome, telefone ou assunto"
        />
      </label>
      <div className="ux-records">
        {found.isLoading ? (
          <p role="status">Consultando…</p>
        ) : found.isError ? (
          <button className="ux-link" onClick={() => void found.refetch()}>
            Falha na consulta. Tentar novamente
          </button>
        ) : rows.length ? (
          rows.map((r) => (
            <article key={r.id}>
              <div>
                <h2>{r.name}</h2>
                <p>{r.detail}</p>
                {r.date && <small>{new Date(r.date).toLocaleDateString('pt-BR')}</small>}
              </div>
              {r.phone && (
                <a className="ux-link" href={'tel:' + r.phone.replace(/[^\d+]/g, '')}>
                  Ligar para {r.phone}
                </a>
              )}
            </article>
          ))
        ) : (
          <p className="ux-empty">
            {messages
              ? 'Nenhuma mensagem encontrada no canal desta conta.'
              : 'Nenhum cliente encontrado nos seus atendimentos.'}
          </p>
        )}
      </div>
    </TechnicianLayout>
  );
}
