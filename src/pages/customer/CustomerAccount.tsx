import { SocialCard } from '@/components/reputation/Reputation';
import FormAutofill from '@/components/address/FormAutofill';
import { readContactDraft, type ScoreContact } from '@/components/verification/profileScore';
import IdentityVerification from '@/components/verification/IdentityVerification';
import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import CustomerLayout from '@/components/layout/CustomerLayout';
import { supabase } from '@/integrations/supabase/client';
import { brazilianStates } from '@/types/technician';
import './customer-portal.css';

const fields =
  'nome,email,empresa,cpf_cnpj,telefone,contato_local,cep,endereco,numero,complemento,bairro,cidade,estado,referencia_endereco,horario_atendimento' as const;
export default function CustomerProfile() {
  const { user } = useAuth();
  const cache = useQueryClient();
  const key = ['customer-profile', user?.id];
  const profile = useQuery({
    queryKey: key,
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from('clientes').select(fields).eq('id', user!.id).single();
      if (error) throw error;
      return data;
    },
  });
  const [saving, setSaving] = useState(false);
  const [contactDraft, setContactDraft] = useState<ScoreContact | null>(null);
  const previewContact = (form: HTMLFormElement) => setContactDraft(readContactDraft(form));
  const [feedback, setFeedback] = useState('');
  const p = profile.data;
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!user || !p || saving) return;
    const values = new FormData(e.currentTarget);
    const field = (name: string) => String(values.get(name) ?? '').trim() || null;
    const nome = field('nome');
    if (!nome) {
      setFeedback('Preencha seu nome.');
      return;
    }
    setSaving(true);
    setFeedback('');
    try {
      const { data, error } = await supabase
        .from('clientes')
        .update({
          nome,
          empresa: field('empresa'),
          cpf_cnpj: field('cpf_cnpj'),
          telefone: field('telefone'),
          contato_local: field('contato_local'),
          cep: field('cep'),
          endereco: field('endereco'),
          numero: field('numero'),
          complemento: field('complemento'),
          bairro: field('bairro'),
          cidade: field('cidade'),
          estado: field('estado'),
          referencia_endereco: field('referencia_endereco'),
          horario_atendimento: field('horario_atendimento'),
        })
        .eq('id', user.id)
        .select(fields)
        .single();
      if (error) throw error;
      cache.setQueryData(key, data);
      await Promise.all([cache.invalidateQueries({queryKey:['social-profile']}),cache.invalidateQueries({queryKey:['shipping-address',user.id]}), cache.invalidateQueries({queryKey:['identity-verification',user.id]})]);
      setContactDraft(null);
      setFeedback('Alterações salvas.');
    } catch {
      setFeedback('Não foi possível salvar. Os campos continuam preenchidos para você tentar novamente.');
    } finally {
      setSaving(false);
    }
  }
  return (
    <CustomerLayout
      title="Meu perfil"
      subtitle="Mantenha os contatos e o endereço onde sua equipe recebe assistência."
    >
      {user && p && <SocialCard key={user.id} role="cliente" id={user.id} compact/>}
      {user && p && <IdentityVerification key={user.id} id={user.id} area="cliente" contact={{...p, email:user.email ?? p.email, documento:p.cpf_cnpj}} contactDraft={contactDraft}/>}
      {profile.isPending ? (
        <p role="status">Consultando cadastro…</p>
      ) : !p || profile.isError ? (
        <div className="ux-empty" role="alert">
          Não foi possível consultar o cadastro.{' '}
          <button className="ux-link" onClick={() => void profile.refetch()}>
            Tentar novamente
          </button>
        </div>
      ) : (
        <form id="contato-cadastral" key={user?.id} className="cp-profile ux-form" onSubmit={save} onChange={e => {setFeedback(''); previewContact(e.currentTarget);}}>
          <FormAutofill onFilled={previewContact} cep="cep" cnpj="cpf_cnpj" fields={{fantasia:'empresa'}}/>
          <fieldset>
            <legend>Identificação</legend>
            <div className="cp-fields">
              <label>
                Nome completo
                <input name="nome" autoComplete="name" defaultValue={p.nome} required maxLength={200} />
              </label>
              <label>
                Empresa ou nome fantasia
                <input
                  name="empresa"
                  autoComplete="organization"
                  defaultValue={p.empresa ?? ''}
                  maxLength={160}
                />
              </label>
              <label>
                CPF ou CNPJ
                <input name="cpf_cnpj" defaultValue={p.cpf_cnpj ?? ''} maxLength={18} />
              </label>
              <label>
                E-mail de acesso
                <input type="email" readOnly value={user?.email ?? p.email} />
              </label>
            </div>
          </fieldset>
          <fieldset>
            <legend>Contato para atendimento</legend>
            <div className="cp-fields">
              <label>
                Telefone de cadastro
                <input
                  type="tel"
                  autoComplete="tel"
                  name="telefone"
                  defaultValue={p.telefone ?? ''}
                  maxLength={20}
                />
              </label>
              <label>
                Responsável no local
                <input name="contato_local" defaultValue={p.contato_local ?? ''} maxLength={120} />
              </label>
              <label>
                Horário para visitas
                <input
                  name="horario_atendimento"
                  placeholder="Ex.: segunda a sexta, das 8h às 17h"
                  defaultValue={p.horario_atendimento ?? ''}
                  maxLength={120}
                />
              </label>
            </div>
          </fieldset>
          <fieldset>
            <legend>Endereço de atendimento</legend>
            <div className="cp-fields">
              <label>
                CEP
                <input
                  name="cep"
                  autoComplete="postal-code"
                  inputMode="numeric"
                  placeholder="00000-000"
                  pattern="[0-9]{5}-?[0-9]{3}"
                  title="Informe o CEP com oito dígitos"
                  defaultValue={p.cep ?? ''}
                  maxLength={9}
                />
              </label>
              <label>
                Rua ou avenida
                <input
                  name="endereco"
                  autoComplete="address-line1"
                  defaultValue={p.endereco ?? ''}
                  maxLength={240}
                />
              </label>
              <label>
                Número
                <input name="numero" defaultValue={p.numero ?? ''} maxLength={30} />
              </label>
              <label>
                Complemento
                <input
                  name="complemento"
                  autoComplete="address-line2"
                  placeholder="Sala, galpão, bloco…"
                  defaultValue={p.complemento ?? ''}
                  maxLength={160}
                />
              </label>
              <label>
                Bairro
                <input name="bairro" defaultValue={p.bairro ?? ''} maxLength={120} />
              </label>
              <label>
                Cidade
                <input
                  name="cidade"
                  autoComplete="address-level2"
                  defaultValue={p.cidade ?? ''}
                  maxLength={120}
                />
              </label>
              <label>
                Estado
                <select name="estado" autoComplete="address-level1" defaultValue={p.estado ?? ''}>
                  <option value="">Selecione</option>
                  {p.estado && !brazilianStates.some((s) => s.value === p.estado) && (
                    <option>{p.estado}</option>
                  )}
                  {brazilianStates.map((s) => (
                    <option value={s.value} key={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Ponto de referência
                <input
                  name="referencia_endereco"
                  defaultValue={p.referencia_endereco ?? ''}
                  maxLength={240}
                />
              </label>
            </div>
          </fieldset>
          <div className="ux-inline">
            <button className="ux-primary" disabled={saving}>
              {saving ? 'Salvando…' : 'Salvar alterações'}
            </button>
            <span role="status">{feedback}</span>
          </div>
        </form>
      )}
    </CustomerLayout>
  );
}
