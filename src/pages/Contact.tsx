import { useState, type FormEvent } from 'react';
import { Mail, MapPin, Phone } from 'lucide-react';
import PublicLayout from '@/components/layout/PublicLayout';
import PhotoHeading from '@/components/layout/PhotoHeading';
const email = 'comercial@dossgroup.com.br';
export default function Contact() {
  const [draft, setDraft] = useState('');
  function compose(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const href =
      'mailto:' +
      email +
      '?subject=' +
      encodeURIComponent(String(fields.get('subject'))) +
      '&body=' +
      encodeURIComponent(
        String(fields.get('message')) + '\n\n' + fields.get('name') + '\n' + fields.get('email'),
      );
    setDraft(href);
    window.location.href = href;
  }
  return (
    <PublicLayout>
      <PhotoHeading
        title="Fale com o Instalei"
        description="Escolha um canal ou prepare sua mensagem para a equipe."
        photo="grafica"
      />
      <section className="in-frame ux-section ux-contact">
        <div className="ux-contact-info">
          <h2>Canais de contato</h2>
          <a href={'mailto:' + email}>
            <Mail />
            {email}
          </a>
          <a href="tel:+5547992307367">
            <Phone />
            (47) 99230-7367
          </a>
          <a
            href="https://maps.google.com/?q=Rua+Victor+Konder+208+Comasa+Joinville+SC"
            target="_blank"
            rel="noreferrer"
          >
            <MapPin />
            Rua Victor Konder, 208 · Joinville, SC
          </a>
        </div>
        <form className="ux-form" onSubmit={compose} onChange={() => setDraft('')}>
          <h2>Escrever por e-mail</h2>
          <label>
            Nome
            <input required name="name" autoComplete="name" />
          </label>
          <label>
            Seu e-mail
            <input required name="email" type="email" autoComplete="email" />
          </label>
          <label>
            Assunto
            <input required name="subject" maxLength={140} />
          </label>
          <label>
            Mensagem
            <textarea required name="message" rows={4} maxLength={2400} />
          </label>
          <button className="ux-primary" type="submit">
            Abrir no meu e-mail
          </button>
          {draft && (
            <p role="status">
              Envie a mensagem pelo seu aplicativo de e-mail. <a href={draft}>Abrir rascunho novamente</a>.
            </p>
          )}
        </form>
      </section>
    </PublicLayout>
  );
}
