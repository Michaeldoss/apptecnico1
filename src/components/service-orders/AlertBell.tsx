import { useEffect } from 'react';
import { Bell } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import './order-alerts.css';

export type AlertArea = 'cliente' | 'tecnico';
export function AlertBell({ area }: { area: AlertArea }) {
  const { user } = useAuth();
  const cache = useQueryClient();
  const navigate = useNavigate();
  const uid = user?.id;
  const query = useQuery({
    queryKey: ['avisos-os', uid, area, 'contagem'], enabled: !!uid,
    queryFn: async () => {
      const { count, error } = await supabase.from('avisos_os').select('id', { count: 'exact', head: true })
        .eq('destinatario', uid!).eq('papel', area).is('lido_em', null);
      if (error) throw error;
      return count ?? 0;
    },
    refetchInterval: 30000,
  });
  useEffect(() => {
    if (!uid) return;
    const channel = supabase.channel('avisos-os-' + uid + '-' + area).on('postgres_changes',
      { schema: 'public', table: 'avisos_os', event: '*', filter: 'destinatario=eq.' + uid },
      (change) => {
        void cache.invalidateQueries({ queryKey: ['avisos-os', uid, area] });
        if (change.eventType !== 'INSERT' || change.new.papel !== area || document.hidden) return;
        const notice = change.new;
        const currentChat = notice.evento === 'mensagem' && location.pathname === '/' + area + '/mensagens'
          && new URLSearchParams(location.search).get('ordem') === notice.ordem_id;
        if (!currentChat) toast(notice.titulo, {
          id: notice.evento === 'mensagem' ? 'chat-' + notice.ordem_id : notice.id,
          action: {label:'Abrir', onClick:()=>navigate('/' + area + '/avisos?abrir=' + notice.id)},
        });
      }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [uid, area, cache, navigate]);
  const n = query.data ?? 0;
  return <Link className="os-alert-bell" to={'/' + area + '/avisos'} aria-label={n ? 'Avisos, ' + n + ' por ler' : 'Avisos do atendimento'} title="Avisos do atendimento">
    <Bell size={20} aria-hidden="true" /><span className="sr-only" role="status">{n ? n + ' avisos por ler' : ''}</span>
    {n > 0 && <b aria-hidden="true">{n > 99 ? '99+' : n}</b>}
  </Link>;
}
