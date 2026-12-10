import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { lookupKey, registryLookup } from '@/lib/brasil-cadastro';
import {
  clearRequestDraft, readRequestDraft, requestDraftStore, submitServiceRequest,
  writeRequestDraft, type RequestDraft,
} from '@/lib/service-request-draft';

const unconfirmed = 'Não foi possível confirmar o envio. Confira sua conexão e tente novamente. Vamos consultar o mesmo protocolo antes de reenviar.';

export function useServiceRequestDraft(client: string, scope: string, fresh: () => RequestDraft) {
  const navigate = useNavigate();
  const cache = useQueryClient();
  const [store] = useState(requestDraftStore);
  const [loaded] = useState(() => readRequestDraft(store, scope));
  const [draft, setDraft] = useState(() => loaded ?? fresh());
  const current = useRef(draft);
  const active = useRef(false);
  const lock = useRef(!!loaded?.attempted);
  const [busy, setBusy] = useState(lock.current);
  const [problem, setProblem] = useState('');
  const [storageFailed, setStorageFailed] = useState(false);
  const [addressNote, setAddressNote] = useState('');
  const restored = loaded?.id === draft.id;
  const lookingUp = draft.addressBeforeLookup !== null;

  const save = useCallback((fields: Partial<Omit<RequestDraft, 'id'>>) => {
    const next = { ...current.current, ...fields };
    current.current = next;
    setDraft(next);
    setStorageFailed(!writeRequestDraft(store, scope, next));
  }, [store, scope]);

  // Keep the lookup part of the same draft. A reload resumes only an unfinished
  // lookup, so the customer's street number is not overwritten on return.
  useEffect(() => {
    if (!lookingUp || busy) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const timeout = setTimeout(() => controller.abort('timeout'), 6500);
      try {
        const result = await registryLookup('cep', lookupKey('cep', draft.cep), controller.signal);
        const latest = current.current;
        if (controller.signal.aborted || latest.addressBeforeLookup === null || latest.cep !== draft.cep) return;
        if (!result.cidade || !result.estado) throw Error('CEP sem município');
        const serviceCity = result.cidade + '/' + result.estado;
        const address = latest.address === latest.addressBeforeLookup ? result.endereco ?? '' : latest.address;
        save({serviceCity, address, usePoint:false, addressBeforeLookup:null});
        setAddressNote([address, result.bairro, serviceCity].filter(Boolean).join(' · ') + '. Confira os dados antes de salvar.');
      } catch {
        if ((controller.signal.aborted && controller.signal.reason !== 'timeout') ||
            current.current.addressBeforeLookup === null || current.current.cep !== draft.cep) return;
        save({addressBeforeLookup:null});
        setAddressNote('Não foi possível consultar o CEP. Confira a cidade e preencha o endereço manualmente.');
      } finally { clearTimeout(timeout); }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [draft.cep, lookingUp, busy, save]);

  const exists = useCallback(async () => {
    const { data, error } = await supabase.from('ordens_servico').select('id')
      .eq('id', draft.id).eq('cliente_id', client).maybeSingle();
    if (error) throw error;
    return data?.id === draft.id;
  }, [draft.id, client]);

  const finish = useCallback(() => {
    clearRequestDraft(store, scope, draft.id);
    void cache.invalidateQueries({ queryKey: ['customer-orders', client] });
    if (active.current) navigate('/cliente/servicos/' + draft.id, { replace: true });
  }, [store, scope, draft.id, cache, client, navigate]);

  useEffect(() => {
    active.current = true;
    let cancelled = false;
    // Reopening an interrupted request performs only a read, never a submission.
    if (restored && loaded.attempted) {
      exists().then(found => {
        if (cancelled) return;
        if (found) finish();
        else setProblem('O envio anterior ainda não foi localizado. Confira os dados e tente novamente.');
      }).catch(() => {
        if (!cancelled) setProblem(unconfirmed);
      }).finally(() => {
        if (!cancelled) { lock.current = false; setBusy(false); }
      });
    }
    return () => { cancelled = true; active.current = false; };
  }, [restored, loaded, exists, finish]);

  async function send(insert: () => Promise<void>) {
    if (lock.current || current.current.addressBeforeLookup !== null) return;
    lock.current = true;
    setBusy(true);
    setProblem('');
    const attempted = current.current.attempted;
    save({attempted: true});
    try {
      await submitServiceRequest(attempted, exists, insert);
      finish();
    } catch {
      if (active.current) setProblem(unconfirmed);
    } finally {
      lock.current = false;
      if (active.current) setBusy(false);
    }
  }

  async function discard() {
    if (lock.current || !window.confirm('Descartar os dados deste rascunho?')) return;
    lock.current = true;
    setBusy(true);
    try {
      if (draft.attempted && await exists()) { finish(); return; }
      if (!active.current) return;
      clearRequestDraft(store, scope, draft.id);
      current.current = fresh();
      setDraft(current.current);
      setProblem('');
      setStorageFailed(false);
      setAddressNote('');
    } catch {
      if (active.current) setProblem('Confira sua conexão. O rascunho foi mantido até confirmarmos se o chamado já existe.');
    } finally {
      lock.current = false;
      if (active.current) setBusy(false);
    }
  }
  return { draft, restored, storageFailed, busy, problem, setProblem, send, discard,
    lookingUp, addressNote: lookingUp ? 'Consultando CEP…' : addressNote,
    update(fields: Partial<Omit<RequestDraft, 'id' | 'attempted' | 'addressBeforeLookup'>>) {
      if (lock.current) return;
      if (fields.cep !== undefined) {
        setAddressNote('');
        save({...fields, addressBeforeLookup: lookupKey('cep', fields.cep) ? current.current.address : null});
      } else if (fields.serviceCity !== undefined || fields.usePoint !== undefined) {
        setAddressNote('');
        save({...fields, addressBeforeLookup:null});
      } else {
        if (fields.address !== undefined) setAddressNote('');
        save(fields);
      }
    },
  };
}
