import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { applicationStages, type Application, type ApplicationStage } from '@/types/opportunities';
import { LoadError } from './shared';

import { resumes, uploadResume, validateResume } from './resume';

export default function ApplicationPanel({
  application: a,
  recruiter,
}: {
  application: Application;
  recruiter: boolean;
}) {
  const { user } = useAuth(),
    cache = useQueryClient();
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [draft, setDraft] = useState('');
  const [confirmWithdraw, setConfirmWithdraw] = useState(false),
    [messageId, setMessageId] = useState(() => crypto.randomUUID());
  const [page, setPage] = useState(0);
  const pageSize = 30;
  const resume = useQuery({
    queryKey: ['jobs', 'resume', user?.id, a.id],
    enabled: !!user && (!recruiter || a.situacao !== 'retirada'),
    queryFn: async () => {
      const { data, error } = await resumes.list(a.id);
      if (error) throw error;
      return data.some(item => item.name === 'curriculo.pdf');
    },
  });
  async function downloadResume() {
    const { data, error } = await resumes.download(a.id + '/curriculo.pdf');
    if (error) { setNotice('Não foi possível baixar o currículo.'); return; }
    const url = URL.createObjectURL(data);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'curriculo.pdf';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const chat = useQuery({
    queryKey: ['jobs', 'thread', user?.id, a.id, page],
    enabled: !!user,
    refetchInterval: page === 0 ? 10000 : false,
    queryFn: async () => {
      const { data, error, count } = await supabase
        .from('vaga_mensagens')
        .select('id,candidatura_id,autor_id,texto,criada_em', { count: 'exact' })
        .eq('candidatura_id', a.id)
        .order('criada_em', { ascending: false })
        .order('id', { ascending: false })
        .range(page * pageSize, (page + 1) * pageSize - 1);
      if (error) throw error;
      return { rows: data.reverse(), more: (count ?? 0) > (page + 1) * pageSize };
    },
  });
  async function change(stage: ApplicationStage) {
    if (busy || stage === a.situacao) return;
    setBusy(true);
    setNotice('');
    try {
      const { data, error } = await supabase
        .from('vaga_candidaturas')
        .update({ situacao: stage })
        .eq('id', a.id)
        .eq('situacao', a.situacao)
        .select('id')
        .maybeSingle();
      if (error || !data) throw error ?? new Error();
      setConfirmWithdraw(false);
      setNotice('Situação atualizada.');
    } catch {
      setNotice('A candidatura pode ter mudado. Confira a situação atual.');
    } finally {
      await cache.invalidateQueries({ queryKey: ['jobs'] });
      setBusy(false);
    }
  }
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !draft.trim()) return;
    setBusy(true);
    setNotice('');
    try {
      const { error } = await supabase
        .from('vaga_mensagens')
        .insert({ id: messageId, candidatura_id: a.id, texto: draft.trim() });
      if (error && error.code !== '23505') throw error;
      setMessageId(crypto.randomUUID());
      setDraft('');
      setPage(0);
      await chat.refetch();
    } catch {
      setNotice('Não foi possível enviar a mensagem. Seu texto foi mantido.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="jobs-panel">
      <div>
        <strong>Apresentação</strong>
        <p className="jobs-text">{a.apresentacao}</p>
      </div>
      {(!recruiter || a.situacao !== 'retirada') && (resume.isError ? <LoadError retry={resume.refetch} /> : resume.data ? (
        <button className="ux-link" onClick={downloadResume}>Baixar currículo em PDF</button>
      ) : !recruiter && a.situacao !== 'retirada' && resume.isSuccess && (
        <label>Anexar currículo em PDF (até 5 MB)
          <input type="file" accept=".pdf,application/pdf" disabled={busy} onChange={async e => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            setBusy(true);
            try { await validateResume(file); await uploadResume(a.id, file); await resume.refetch(); setNotice('Currículo anexado.'); }
            catch { setNotice('Não foi possível anexar. Escolha um PDF de até 5 MB e tente novamente.'); }
            finally { setBusy(false); }
          }} />
        </label>
      ))}
      {a.situacao !== 'retirada' &&
        (recruiter ? (
          <form
            key={a.situacao}
            className="jobs-inline"
            onSubmit={(e) => {
              e.preventDefault();
              void change(new FormData(e.currentTarget).get('etapa') as ApplicationStage);
            }}
          >
            <label>
              Etapa da candidatura
              <select name="etapa" defaultValue={a.situacao}>
                {Object.entries(applicationStages)
                  .filter(([k]) => k !== 'retirada' && (k !== 'recebida' || a.situacao === 'recebida'))
                  .map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
              </select>
            </label>
            <button className="ux-secondary" disabled={busy}>
              Salvar etapa
            </button>
          </form>
        ) : confirmWithdraw ? (
          <div>
            <p>Retirar sua candidatura encerra sua participação nesta vaga.</p>
            <div className="jobs-links">
              <button className="ux-secondary" disabled={busy} onClick={() => change('retirada')}>
                Confirmar retirada
              </button>
              <button className="ux-link" onClick={() => setConfirmWithdraw(false)}>
                Voltar
              </button>
            </div>
          </div>
        ) : (
          <button className="ux-link" onClick={() => setConfirmWithdraw(true)}>
            Retirar minha candidatura
          </button>
        ))}
      <h3>Conversa com {recruiter ? 'o profissional' : 'a empresa'}</h3>
      {chat.isPending ? (
        <p>Carregando conversa…</p>
      ) : chat.isError ? (
        <LoadError retry={chat.refetch} />
      ) : (
        <>
          {page > 0 && (
            <button className="ux-link" onClick={() => setPage((n) => n - 1)}>
              Ver mensagens mais recentes
            </button>
          )}
          {chat.data.more && (
            <button className="ux-link" onClick={() => setPage((n) => n + 1)}>
              Ver mensagens anteriores
            </button>
          )}
          {chat.data.rows.length ? (
            <ol className="jobs-chat">
              {chat.data.rows.map((m) => (
                <li key={m.id} data-mine={m.autor_id === user?.id}>
                  <strong>{m.autor_id === user?.id ? 'Você' : recruiter ? a.nome : 'Empresa'}</strong>
                  <p>{m.texto}</p>
                  <small>
                    {new Date(m.criada_em).toLocaleString('pt-BR', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </small>
                </li>
              ))}
            </ol>
          ) : (
            <p>Ainda não há mensagens.</p>
          )}
        </>
      )}
      {a.situacao !== 'retirada' && (
        <form className="ux-form jobs-form" onSubmit={send}>
          <label>
            Mensagem
            <textarea
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={2000}
              required
            />
          </label>
          <button className="ux-primary" disabled={busy || !draft.trim()}>
            Enviar mensagem
          </button>
        </form>
      )}
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}
