import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';

export const percent = (n: number) => n.toLocaleString('pt-BR') + '%';
export const validId = (s: string | undefined) =>
  !!s && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s);
export const unwrap = <T,>(result: { data: T; error: { message: string } | null }): T => {
  if (result.error) throw result.error;
  return result.data;
};
export function usePartnerLinks() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['partner-links', user?.id],
    enabled: !!user,
    queryFn: async () => unwrap(await supabase.rpc('partner_links')) ?? [],
  });
}
export function LoadError({ retry }: { retry: () => unknown }) {
  return (
    <div role="alert" className="ux-empty">
      Não foi possível carregar os dados.{' '}
      <button className="ux-link" onClick={() => void retry()}>
        Tentar novamente
      </button>
    </div>
  );
}
export function ShareLink({ id }: { id: string }) {
  const [qr, setQr] = useState(false),
    [notice, setNotice] = useState('');
  const url = window.location.origin + '/indicacao/' + id;
  return (
    <div className="partner-share">
      <label>
        Seu link de indicação
        <input readOnly value={url} onFocus={(e) => e.target.select()} />
      </label>
      <div className="ux-inline">
        <button
          type="button"
          className="ux-link"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setNotice('Link copiado.');
            } catch {
              setNotice('Selecione o endereço para copiar.');
            }
          }}
        >
          Copiar link
        </button>
        <button type="button" className="ux-link" aria-expanded={qr} onClick={() => setQr(!qr)}>
          {qr ? 'Ocultar QR Code' : 'Mostrar QR Code'}
        </button>
        <a className="ux-link" href={url} target="_blank" rel="noreferrer">
          Abrir indicação
        </a>
      </div>
      {qr && <QRCodeSVG value={url} size={140} marginSize={4} title="QR Code de indicação" />}
      {notice && <small role="status">{notice}</small>}
    </div>
  );
}
