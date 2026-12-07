import { Link } from 'react-router-dom';
import { BookOpen, Headphones, KeyRound, ClipboardList } from 'lucide-react';
import PublicLayout from '@/components/layout/PublicLayout';
import PhotoHeading from '@/components/layout/PhotoHeading';
const links = [
  {
    title: 'Acessar minha conta',
    text: 'Receba por e-mail um link para criar uma nova senha.',
    to: '/forgot-password',
    icon: KeyRound,
  },
  {
    title: 'Acompanhar um atendimento',
    text: 'Consulte seus serviços pelo portal do cliente.',
    to: '/cliente/servicos',
    icon: ClipboardList,
  },
  {
    title: 'Perguntas frequentes',
    text: 'Veja orientações sobre contas, máquinas, agenda e serviços.',
    to: '/faq',
    icon: BookOpen,
  },
  {
    title: 'Falar com a equipe',
    text: 'Veja os canais de contato do Instalei.',
    to: '/contact',
    icon: Headphones,
  },
];
export default function Support() {
  return (
    <PublicLayout section="ajuda">
      <PhotoHeading
        title="Central de ajuda"
        description="Escolha o assunto que você precisa resolver."
        photo="bancada"
      />
      <section className="ux-section in-frame ux-help-grid">
        {links.map(({ title, text, to, icon: Icon }) => (
          <Link key={to} className="ux-help-card" to={to}>
            <Icon size={24} />
            <h2>{title}</h2>
            <p>{text}</p>
          </Link>
        ))}
      </section>
    </PublicLayout>
  );
}
