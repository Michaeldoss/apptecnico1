import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';

const labels: Record<string, string> = {
  os: 'Ordem de serviço',
  relatorio: 'Relatório técnico',
  nf: 'Nota fiscal',
};
const storage = supabase.storage.from('documentos-atendimento');

export default function OrderDocuments({
  order,
  technician = false,
}: {
  order: string;
  technician?: boolean;
}) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const docs = useQuery({
    queryKey: ['documentos-os', user?.id, order],
    enabled: open && !!user,
    queryFn: async () => {
      const files = [];
      for (let offset = 0; ; offset += 100) {
        const { data, error } = await storage.list(order, {
          limit: 100,
          offset,
          sortBy: { column: 'created_at', order: 'desc' },
        });
        if (error) throw error;
        files.push(...data);
        if (data.length < 100) return files;
      }
    },
  });
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget,
      fields = new FormData(form),
      file = fields.get('file'),
      kind = String(fields.get('kind'));
    if (
      !(file instanceof File) ||
      !file.size ||
      file.size > 8 * 1024 * 1024 ||
      !Object.prototype.hasOwnProperty.call(labels, kind)
    ) {
      setNotice('Selecione um PDF de até 8 MB.');
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      if ((await file.slice(0, 5).text()) !== '%PDF-') {
        setNotice('O arquivo selecionado precisa estar em PDF.');
        return;
      }
      const { error } = await storage.upload(
        order + '/' + kind + '-' + crypto.randomUUID() + '.pdf',
        file,
        { contentType: 'application/pdf', upsert: false },
      );
      if (error) throw error;
      form.reset();
      await docs.refetch();
      setNotice('Documento disponível para o cliente.');
    } catch {
      setNotice('O envio não foi confirmado. Consulte os documentos antes de tentar novamente.');
    } finally {
      setBusy(false);
    }
  }
  async function download(name: string) {
    if (busy) return;
    setBusy(true);
    setNotice('');
    try {
      const { data, error } = await storage.download(order + '/' + name);
      if (error || !data) throw error;
      const link = document.createElement('a'),
        url = URL.createObjectURL(data);
      link.href = url;
      link.download = name;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      setNotice('Não foi possível baixar o arquivo. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      className="ux-order-sheet service-documents"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>
        <FileText size={18} /> Documentos do atendimento
      </summary>
      {open && (
        <div>
          {docs.isPending ? (
            <p role="status">Consultando documentos…</p>
          ) : docs.isError ? (
            <button className="ux-link" onClick={() => void docs.refetch()}>
              Tentar consultar novamente
            </button>
          ) : docs.data.length ? (
            <ul>
              {docs.data.map((f) => (
                <li key={f.name}>
                  <button disabled={busy} className="ux-link" onClick={() => void download(f.name)}>
                    Baixar {labels[f.name.split('-')[0]] ?? 'documento'} ·{' '}
                    {new Date(f.created_at).toLocaleString('pt-BR')}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p>O técnico ainda não anexou documentos.</p>
          )}
          {technician && (
            <form className="ux-form" onSubmit={upload}>
              <label>
                Tipo de documento
                <select name="kind">
                  {Object.entries(labels).map(([key, value]) => (
                    <option key={key} value={key}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Arquivo PDF (até 8 MB)
                <input required name="file" type="file" accept=".pdf,application/pdf" />
              </label>
              <button disabled={busy} className="ux-secondary">
                Anexar ao atendimento
              </button>
            </form>
          )}
          {notice && <p role="status">{notice}</p>}
        </div>
      )}
    </details>
  );
}
