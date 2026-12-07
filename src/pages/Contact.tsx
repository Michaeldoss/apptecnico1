import { useState, type FormEvent } from 'react';
import { MessageCircle, MapPin, Phone } from 'lucide-react';
import PublicLayout from '@/components/layout/PublicLayout';
import PhotoHeading from '@/components/layout/PhotoHeading';
import { supportPhone, whatsappDraft } from '@/lib/supportContact';
export default function Contact() {
  const [draft, setDraft] = useState('');
  function compose(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const replyEmail = String(fields.get('email') ?? '').trim();
    const signature = [fields.get('name'), replyEmail].filter(Boolean).join('\n');
    const href = whatsappDraft(String(fields.get('subject')), String(fields.get('message')) + '\n\n' + signature);
    setDraft(href);
    window.location.href = href;
  }
  return (
    <PublicLayout section="ajuda">
      <PhotoHeading
        title="Fale com o Instalei"
        description="Escolha um canal ou prepare sua mensagem para a equipe."
        photo="grafica"
      />
      <section className="in-frame ux-section ux-contact">
        <div className="ux-contact-info">
          <h2>Canais de contato</h2>
          <a href={supportPhone.whatsapp}>
            <MessageCircle />
            Conversar pelo WhatsApp
          </a>
          <a href={supportPhone.tel}>
            <Phone />
            {supportPhone.display}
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
          <h2>Preparar mensagem</h2>
          <label>
            Nome
            <input required name="name" autoComplete="name" />
          </label>
          <label>
            E-mail para retorno (opcional)
            <input name="email" type="email" autoComplete="email" />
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
            Continuar no WhatsApp
          </button>
          {draft && (
            <p role="status">
              Envie a mensagem pelo WhatsApp. <a href={draft}>Abrir rascunho novamente</a>.
            </p>
          )}
        </form>
      </section>
    </PublicLayout>
  );
}
