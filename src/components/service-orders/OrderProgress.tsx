import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { recordStep, stepError } from '@/lib/service-workflow';

export function CustomerAcceptance({
  id,
  version,
  client,
}: {
  id: string;
  version: number;
  client: string;
}) {
  const cache = useQueryClient();
  const [contest, setContest] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function decide(step: 'concluida' | 'contestada') {
    if (busy) return;
    if (step === 'contestada' && note.trim().length < 10) {
      setError('Descreva o que precisa ser corrigido em pelo menos 10 caracteres.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await recordStep(id, version, step, step === 'contestada' ? note : undefined);
    } catch (e) {
      setError(stepError(e));
    } finally {
      await cache.invalidateQueries({ queryKey: ['customer-orders', client] });
      setBusy(false);
    }
  }
  return (
    <section className="ux-order-sheet space-y-3">
      <h3>Conferir o serviço entregue</h3>
      <p>Confira o relato do técnico no histórico. Sua confirmação encerra a ordem de serviço.</p>
      {contest ? (
        <form
          className="ux-form"
          onSubmit={(e) => {
            e.preventDefault();
            void decide('contestada');
          }}
        >
          <label>
            O que precisa ser corrigido?
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              required
              minLength={10}
              maxLength={2000}
              rows={3}
            />
          </label>
          <div className="ux-inline">
            <button className="ux-primary" disabled={busy}>
              Enviar contestação
            </button>
            <button
              type="button"
              className="ux-link"
              disabled={busy}
              onClick={() => {
                setContest(false);
                setError('');
              }}
            >
              Voltar
            </button>
          </div>
        </form>
      ) : (
        <div className="ux-inline">
          <button className="ux-primary" disabled={busy} onClick={() => void decide('concluida')}>
            Confirmar conclusão
          </button>
          <button className="ux-secondary" disabled={busy} onClick={() => setContest(true)}>
            Contestar serviço
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export function CustomerCancellation({id,version,client}:{id:string;version:number;client:string}) {
  const [open,setOpen]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const cache=useQueryClient();
  if(!open) return <button className="ux-link" onClick={()=>setOpen(true)}>Cancelar serviço</button>;
  return <form className="ux-form" onSubmit={async e=>{
    e.preventDefault();
    if(busy) return;
    const reason=String(new FormData(e.currentTarget).get('motivo')||'');
    setBusy(true);setError('');
    try { await recordStep(id,version,'cancelada',reason); setOpen(false); }
    catch(err){setError(stepError(err));}
    finally { await cache.invalidateQueries({queryKey:['customer-orders',client]});setBusy(false); }
  }}><label>Motivo do cancelamento<textarea name="motivo" required minLength={10} maxLength={2000}/></label>
    <p>Ao confirmar, o chamado será encerrado. Você poderá consultar a decisão financeira no rastreamento.</p>
    <div className="ux-inline"><button className="ux-secondary" disabled={busy}>Confirmar cancelamento</button>
      <button type="button" className="ux-link" disabled={busy} onClick={()=>setOpen(false)}>Manter chamado</button></div>{error && <p role="alert">{error}</p>}
  </form>;
}
