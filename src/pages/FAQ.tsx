import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import PublicLayout from '@/components/layout/PublicLayout';
import PhotoHeading from '@/components/layout/PhotoHeading';
const topics = [
  [
    'Como encontro um técnico?',
    'Escolha o equipamento e informe a cidade. Na busca, confira as especialidades do profissional.',
    'Buscar técnico',
    '/encontrar-tecnico',
  ],
  [
    'Onde acompanho um chamado?',
    'Entre como cliente e abra Meus serviços para ver os dados do atendimento.',
    'Meus serviços',
    '/cliente/servicos',
  ],
  [
    'Como cadastro minha máquina?',
    'No portal do cliente, abra Minhas máquinas e preencha os dados do equipamento.',
    'Minhas máquinas',
    '/cliente/equipamentos',
  ],
  [
    'Sou técnico. Onde vejo minha agenda?',
    'A agenda fica em Atendimento, no menu do portal do técnico.',
    'Abrir agenda',
    '/tecnico/agenda',
  ],
  [
    'Como cadastro uma loja?',
    'Use o cadastro de loja. Depois de entrar, acesse Produtos para organizar seu catálogo.',
    'Cadastrar loja',
    '/loja/register',
  ],
  [
    'Como recupero minha senha?',
    'Informe o e-mail de cadastro na recuperação de senha e abra o link recebido.',
    'Recuperar senha',
    '/forgot-password',
  ],
];
const clean = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
export default function FAQ() {
  const [query, setQuery] = useState('');
  const filtered = topics.filter((t) => clean(t.slice(0, 2).join(' ')).includes(clean(query.trim())));
  return (
    <PublicLayout section="ajuda">
      <PhotoHeading
        title="Perguntas frequentes"
        description="Encontre uma orientação e abra a página para resolver."
        photo="impressora"
      />
      <section className="in-frame ux-section ux-faq">
        <div className="ux-find-box">
          <Search size={18} />
          <input
            aria-label="Pesquisar dúvidas"
            placeholder="Pesquisar por assunto"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {filtered.map(([title, text, label, to]) => (
          <details key={title}>
            <summary>{title}</summary>
            <div>
              <p>{text}</p>
              <Link className="ux-link" to={to}>
                {label}
              </Link>
            </div>
          </details>
        ))}
        {!filtered.length && <div className="ux-empty">
          <p role="status">Nenhuma orientação encontrada para essa busca.</p>
          <button type="button" className="ux-link" onClick={() => setQuery('')}>Ver todas as perguntas</button>
        </div>}
        <Link className="ux-link" to="/contact">
          Falar com o Instalei
        </Link>
      </section>
    </PublicLayout>
  );
}
