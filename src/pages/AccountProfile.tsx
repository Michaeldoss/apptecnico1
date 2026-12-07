import ServiceCoverage from '@/components/technician/ServiceCoverage';
import { servicePoint } from '@/lib/service-location';
import { SocialCard } from '@/components/reputation/Reputation';
import FormAutofill from '@/components/address/FormAutofill';
import { readContactDraft, type ScoreContact } from '@/components/verification/profileScore';
import IdentityVerification from '@/components/verification/IdentityVerification';
import ServiceBase from '@/components/technician/ServiceBase';
import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import Workspace from '@/components/layout/Workspace';
import TechnicianExpensesConfig from '@/components/technician/TechnicianExpensesConfig';
import { brazilianStates } from '@/types/technician';
import { equipmentTypeLabels } from '@/types/equipment';
type Area = 'cliente' | 'loja' | 'tecnico';
export default function AccountProfile({ area }: { area: Area }) {
  const { user } = useAuth();
  const cache = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [contactDraft, setContactDraft] = useState<ScoreContact | null>(null);
  const previewContact = (form: HTMLFormElement) => setContactDraft(readContactDraft(form));
  const [feedback, setFeedback] = useState('');
  const table = area === 'loja' ? 'lojas' : area === 'tecnico' ? 'tecnicos' : 'clientes';
  const id = user?.id;
  const info = useQuery({
    queryKey: ['editable-profile', area, id],
    enabled: !!id,
    queryFn: async () => {
      if (area === 'loja') {
        const { data, error } = await supabase
          .from('lojas')
          .select('cnpj,nome_empresa,nome_contato,cep,endereco,numero,complemento,bairro,cidade,estado,telefone,email,descricao')
          .eq('id', id!)
          .single();
        if (error) throw error;
        return {
          ...data,
          name: data.nome_empresa,
          contact: data.nome_contato,
          about: data.descricao,
          specialties: [] as string[],
        };
      }
      if (area === 'tecnico') {
        const { data, error } = await supabase
          .from('tecnicos')
          .select('cpf_cnpj,nome,cep,endereco,numero,complemento,bairro,cidade,estado,telefone,email,especialidades,latitude,longitude,experiencia_anos')
          .eq('id', id!)
          .single();
        if (error) throw error;
        return { ...data, name: data.nome, contact: '', about: '', specialties: data.especialidades ?? [] };
      }
      const { data, error } = await supabase
        .from('clientes')
        .select('cpf_cnpj,nome,cep,endereco,numero,complemento,bairro,cidade,estado,telefone,email')
        .eq('id', id!)
        .single();
      if (error) throw error;
      return { ...data, name: data.nome, contact: '', about: '', specialties: [] as string[] };
    },
  });
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!id || busy) return;
    const data = new FormData(e.currentTarget);
    const field = (k: string) => String(data.get(k) ?? '').trim();
    if (!field('name')) return;
    setBusy(true);
    setFeedback('');
    try {
      const common = { cep:field('cep') || null,endereco:field('endereco') || null, numero:field('numero') || null, complemento:field('complemento') || null, bairro:field('bairro') || null, cidade: field('city'), estado: field('state'), telefone: field('phone') };
      const extra =
        area === 'loja'
          ? { cnpj:field('businessId') || null, nome_empresa: field('name'), nome_contato: field('contact'), descricao: field('about') }
          : area === 'tecnico'
            ? { cpf_cnpj:field('businessId') || null, nome: field('name'), experiencia_anos: field('experience') ? Number(field('experience')) : null, especialidades: data.getAll('specialty').map(String) }
            : { nome: field('name') };
      const { error } = await supabase
        .from(table)
        .update({ ...common, ...extra })
        .eq('id', id)
        .select('id')
        .single();
      if (error) throw error;
      await Promise.all([info.refetch(), cache.invalidateQueries({queryKey:['identity-verification',id]}), cache.invalidateQueries({queryKey:['shipping-address',id]}), cache.invalidateQueries({ queryKey: ['technician-card-previews'] }), cache.invalidateQueries({ queryKey: ['social-profile'] }), cache.invalidateQueries({ queryKey: ['directory'] }), cache.invalidateQueries({ queryKey: ['order-technician-options'] })]);
      setContactDraft(null);
      setFeedback('Cadastro atualizado.');
    } catch {
      setFeedback('Não foi possível salvar o cadastro. Confira os campos e tente novamente.');
    } finally {
      setBusy(false);
    }
  }
  const p = info.data;
  return (
    <Workspace
      area={area}
      title={area === 'loja' ? 'Perfil da loja' : 'Meu perfil'}
      subtitle="Mantenha seus dados de contato e sua região de atendimento atualizados."
    >
      {id && p && <SocialCard key={area+id} role={area} id={id} compact/>}
      {id && p && <IdentityVerification key={id} area={area} id={id} contact={{...p, nome:p.name, email:user?.email ?? p.email, documento:'cnpj' in p ? p.cnpj : p.cpf_cnpj}} contactDraft={contactDraft}/>}
      {info.isLoading ? (
        <p role="status">Consultando cadastro…</p>
      ) : !p ? (
        <div className="ux-empty">
          Não foi possível consultar seu cadastro.{' '}
          <button className="ux-link" onClick={() => void info.refetch()}>
            Tentar novamente
          </button>
        </div>
      ) : (
        <form id="contato-cadastral" className="ux-form ux-order-form" onChange={e=>previewContact(e.currentTarget)} onSubmit={submit}>
          <FormAutofill onFilled={previewContact} cep="cep" cnpj="businessId" fields={{cidade:'city',estado:'state',fantasia:area==='loja'?'name':'empresa'}}/>
          <label>{area==='loja'?'CNPJ da loja':'CPF ou CNPJ'}<input name="businessId" maxLength={18} defaultValue={('cnpj' in p ? p.cnpj : p.cpf_cnpj) ?? ''}/></label>
          <label>
            {area === 'loja' ? 'Nome da loja' : 'Nome'}
            <input name="name" defaultValue={p.name} required maxLength={160} />
          </label>
          <label>
            E-mail de acesso
            <input value={user?.email ?? p.email ?? ''} readOnly />
          </label>
          <label>
            Telefone
            <input type="tel" autoComplete="tel" name="phone" defaultValue={p.telefone ?? ''} />
          </label>
          <label>{area==='loja'?'CEP do cadastro da loja':'CEP'}<input name="cep" autoComplete="postal-code" inputMode="numeric" pattern="[0-9]{5}-?[0-9]{3}" placeholder="00000-000" defaultValue={p.cep??''}/></label>
          <label>Rua ou avenida<input name="endereco" defaultValue={p.endereco??''}/></label>
          <label>Número<input name="numero" defaultValue={p.numero??''}/></label>
          <label>Complemento<input name="complemento" defaultValue={p.complemento??''}/></label>
          <label>Bairro<input name="bairro" defaultValue={p.bairro??''}/></label>
          <label>
            Cidade
            <input name="city" defaultValue={p.cidade ?? ''} />
          </label>
          <label>
            Estado
            <select name="state" defaultValue={p.estado ?? ''}>
              <option value="">Selecione</option>
              {brazilianStates.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          {area === 'loja' && (
            <>
              <label>
                Responsável
                <input name="contact" required defaultValue={p.contact} />
              </label>
              <label className="ux-wide">
                Descrição da loja
                <textarea name="about" defaultValue={p.about ?? ''} />
              </label>
            </>
          )}
          {area==='tecnico' && <label>Anos de experiência<input type="number" name="experience" min="0" max="99" step="1"
            defaultValue={'experiencia_anos' in p ? p.experiencia_anos ?? '' : ''}/></label>}
          {area === 'tecnico' && (
            <fieldset className="ux-wide">
              <legend>Especialidades atendidas</legend>
              <div className="ux-checks">
                {Array.from(new Set([...p.specialties, ...Object.keys(equipmentTypeLabels)])).map((v) => (
                  <label key={v}>
                    <input
                      type="checkbox"
                      name="specialty"
                      value={v}
                      defaultChecked={p.specialties.includes(v)}
                    />
                    {equipmentTypeLabels[v as keyof typeof equipmentTypeLabels] ?? v}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <div className="ux-inline ux-wide">
            <button className="ux-primary" disabled={busy}>
              {busy ? 'Salvando…' : 'Salvar alterações'}
            </button>
            {feedback && <p role="status">{feedback}</p>}
          </div>
        </form>
      )}
      {area === 'tecnico' && id && p && 'latitude' in p && (
        <>
          <ServiceCoverage key={id} id={id} city={p.cidade} uf={p.estado} hasBase={!!servicePoint(p.latitude,p.longitude)}/>
          <ServiceBase key={id+'-base'} id={id} latitude={p.latitude} longitude={p.longitude}/>
        </>
      )}
      {area === 'tecnico' && (
        <details className="ux-overview">
          <summary>Custos de deslocamento e despesas</summary>
          <TechnicianExpensesConfig />
        </details>
      )}
    </Workspace>
  );
}
