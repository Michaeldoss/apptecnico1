import { lazy, Suspense, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { servicePoint, type ServicePoint } from '@/lib/service-location';
const ServiceAreaMap = lazy(() => import('@/components/maps/ServiceAreaMap'));

export default function ServiceBase({
  id,
  latitude,
  longitude,
}: {
  id: string;
  latitude: number | null;
  longitude: number | null;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ServicePoint | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const cache = useQueryClient();
  const saved = servicePoint(latitude, longitude);
  const pins = useMemo(
    () => (draft ? [{ id: 'base', label: 'Sua base de atendimento', point: draft }] : []),
    [draft],
  );
  async function save() {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const { error } = await supabase
        .from('tecnicos')
        .update({ latitude: draft?.[0] ?? null, longitude: draft?.[1] ?? null })
        .eq('id', id)
        .select('id')
        .single();
      if (error) throw error;
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['editable-profile', 'tecnico', id] }),
        cache.invalidateQueries({ queryKey: ['order-technician-options'] }),
        cache.invalidateQueries({ queryKey: ['directory'] }),
      ]);
      setEditing(false);
      setMessage(draft ? 'Base publicada no mapa.' : 'Base removida. A busca passa a usar as regras de cobertura do perfil.');
    } catch (error) {
      setMessage(error?.code === 'P0001' ? error.message : 'Não foi possível salvar a base. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section id="base-de-atendimento" className="ux-order-sheet tech-search-panel">
      <h2>Base de atendimento no mapa</h2>
      <p>Marque sua base comercial. Esse ponto aparece no mapa e serve de origem para os raios de atendimento e de deslocamento gratuito.</p>
      {editing ? (
        <>
          <Suspense fallback={<p role="status">Abrindo mapa…</p>}>
            <ServiceAreaMap pins={pins} selected="base" onPick={setDraft} />
          </Suspense>
          <p>
            {draft
              ? 'Ponto escolhido: ' + draft.map((n) => n.toFixed(5)).join(', ')
              : 'Toque no mapa para marcar a base ou use sua localização.'}
          </p>
          <div className="ux-inline">
            <button
              type="button"
              className="ux-primary"
              disabled={busy || (!draft && !saved)}
              onClick={() => void save()}
            >
              {busy ? 'Salvando…' : draft ? 'Publicar base' : 'Confirmar remoção'}
            </button>
            {draft && saved && (
              <button type="button" className="ux-link" disabled={busy} onClick={() => setDraft(null)}>
                Retirar ponto
              </button>
            )}
            <button
              type="button"
              className="ux-link"
              disabled={busy}
              onClick={() => {
                setEditing(false);
                setMessage('');
              }}
            >
              Cancelar
            </button>
          </div>
        </>
      ) : (
        <button
          type="button"
          className="ux-secondary"
          onClick={() => {
            setDraft(saved);
            setMessage('');
            setEditing(true);
          }}
        >
          {saved ? 'Editar base no mapa' : 'Marcar minha base'}
        </button>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
