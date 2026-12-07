import { lookupKey } from '../../lib/brasil-cadastro.ts';
import type { Category, Sheet } from './model';

type ContactKey = 'nome' | 'documento' | 'email' | 'telefone' | 'cep' | 'endereco' | 'numero' | 'bairro' | 'cidade' | 'estado';
export type ScoreContact = Partial<Record<ContactKey, string | null>>;
type Identity = Partial<Pick<Sheet, 'pessoa' | 'nome' | 'documento' | 'responsavel' | 'cpf_responsavel' | 'constituicao' | 'vinculo'>>;

export function readContactDraft(form: HTMLFormElement): ScoreContact {
  const values = new FormData(form);
  const field = (...names: string[]) => String(names.map(name => values.get(name)).find(v => v != null) ?? '');
  return {
    nome: field('nome', 'name'), documento: field('cpf_cnpj', 'businessId'), telefone: field('telefone', 'phone'),
    cep: field('cep'), endereco: field('endereco'), numero: field('numero'), bairro: field('bairro'),
    cidade: field('cidade', 'city'), estado: field('estado', 'state'),
  };
}

function validCpf(raw = '') {
  const digits = raw.replace(/[.\s-]/g, '');
  if (!/^\d{11}$/.test(digits) || /^(\d)\1+$/.test(digits)) return false;
  for (const size of [9, 10]) {
    let sum = 0;
    for (let i = 0; i < size; i++) sum += Number(digits[i]) * (size + 1 - i);
    if ((sum * 10 % 11) % 10 !== Number(digits[size])) return false;
  }
  return true;
}

type Criterion = [label: string, points: number, complete: boolean];
function group(label: string, items: Criterion[]) {
  return {
    label,
    earned: items.reduce((sum, [, points, complete]) => sum + (complete ? points : 0), 0),
    max: items.reduce((sum, [, points]) => sum + points, 0),
    missing: items.filter(([, , complete]) => !complete).map(([label]) => label),
  };
}

export function basicScore(contact: ScoreContact, identity: Identity) {
  const has = (value?: string | null, min = 1) => (value?.trim().length ?? 0) >= min;
  const name = identity.nome ?? contact.nome;
  const document = identity.documento ?? contact.documento ?? '';
  const phone = (contact.telefone ?? '').replace(/[()\s.-]/g, '');
  const basic = group('Contato e endereço', [
    ['E-mail', 4, /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email?.trim() ?? '')],
    ['Telefone com DDD', 4, /^(?:\+?55)?[1-9]\d{9,10}$/.test(phone)],
    ['CEP', 3, !!lookupKey('cep', contact.cep ?? '')],
    ['Rua ou avenida', 2, has(contact.endereco)], ['Número', 1, has(contact.numero)],
    ['Bairro', 1, has(contact.bairro)], ['Cidade', 3, has(contact.cidade, 2)], ['Estado', 2, has(contact.estado, 2)],
  ]);
  const holder = group('Identificação do titular', identity.pessoa === 'PJ' ? [
    ['Razão social', 4, has(name, 3)], ['CNPJ', 6, !!lookupKey('cnpj', document)],
    ['Nome do representante', 3, has(identity.responsavel, 3)],
    ['CPF do representante', 3, validCpf(identity.cpf_responsavel)],
    ['Constituição da empresa', 2, !!identity.constituicao],
    ['Vínculo do representante', 2, !!identity.vinculo],
  ] : [['Nome', 8, has(name, 3)], ['CPF', 12, validCpf(document)]]);
  return [holder, basic];
}

export function profileScore(contact: ScoreContact, identity: Identity, required: Category[], files: Category[],
  sheet?: Pick<Sheet, 'estado' | 'complementos_aprovados'> | null) {
  const approved = sheet?.estado === 'aprovado';
  const extra = approved ? sheet.complementos_aprovados : [];
  // Approved evidence is removed by the review workflow. Approval preserves its contribution.
  const received = required.filter(category => files.includes(category)).length;
  const uploads = {label: 'Comprovantes obrigatórios', earned: approved ? 10 : Math.floor(10 * received / Math.max(1, required.length)), max: 10, missing: [] as string[]};
  const review = group('Conferência dos documentos', [
    ['Identidade aprovada', 20, approved], ['Selfie conferida', 15, extra.includes('selfie')],
    ['Certificado, registro ou vínculo de atividade conferido', 15, extra.includes('qualificacao') || extra.includes('registro')],
  ]);
  const groups = [...basicScore(contact, identity), uploads, review];
  return {total: groups.reduce((sum, item) => sum + item.earned, 0), groups};
}
