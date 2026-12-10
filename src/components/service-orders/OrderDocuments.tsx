import { useLocation } from 'react-router-dom';
import { useEffect, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';

const labels: Record<string, string> = {
  os: 'Ordem de serviço',
  relatorio: 'Relatório técnico',
  nf: 'Nota fiscal',
  orcamento: 'Orçamento',
};


export default function OrderDocuments({
  order,
  technician = false,
  context = 'atendimento',
}: {
  order: string;
  technician?: boolean;
  context?: 'atendimento' | 'marketplace' | 'loja';
}) {
  const purchase = context!=='atendimento';
  const options = purchase ? {nf:labels.nf,orcamento:labels.orcamento} : labels;
  const storage = supabase.storage.from(purchase?'documentos-pedido':'documentos-atendimento');
  const folder = purchase ? context+'/'+order : order;
  const { user } = useAuth();
  const [kindChoice,setKindChoice] = useState(purchase?'nf':'os');
  const {hash}=useLocation();
  const anchor=purchase?undefined:'documentos-'+order;
  const [open,setOpen]=useState(!!anchor && hash==='#'+anchor);
  useEffect(()=>{if(anchor && hash==='#'+anchor)setOpen(true)},[anchor,hash]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const docs = useQuery({
    queryKey: ['documentos-os', user?.id, context, order],
    enabled: open && !!user,
    queryFn: async () => {
      const files = [];
      for (let offset = 0; ; offset += 100) {
        const { data, error } = await storage.list(folder, {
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
      !Object.prototype.hasOwnProperty.call(options, kind)
    ) {
      setNotice('Selecione um arquivo de até 8 MB.');
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      const xml = kind==='nf' && /\.xml$/i.test(file.name);
      if (xml) {
        const text=await file.text();
        if(/<!DOCTYPE/i.test(text) || new DOMParser().parseFromString(text,'application/xml').querySelector('parsererror')) {
          setNotice('Confira o XML da nota fiscal.'); return;
        }
      } else if ((await file.slice(0, 5).text()) !== '%PDF-') {
        setNotice('O arquivo selecionado precisa estar em PDF.');
        return;
      }
      const { error } = await storage.upload(
        folder + '/' + kind + '-' + crypto.randomUUID() + (xml?'.xml':'.pdf'),
        file,
        { contentType: xml?'application/xml':'application/pdf', upsert: false },
      );
      if (error) throw error;
      form.reset(); setKindChoice(purchase?'nf':'os');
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
      const { data, error } = await storage.download(folder + '/' + name);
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
      id={anchor} className="ux-order-sheet service-documents"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>
        <FileText size={18} /> {purchase?'Documentos do pedido':'Documentos do atendimento'}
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
            <p>{purchase?'A loja ainda não anexou documentos.':'O técnico ainda não anexou documentos.'}</p>
          )}
          {technician && (
            <form className="ux-form" onSubmit={upload}>
              <p>{purchase?'Envie a nota fiscal já emitida em PDF ou XML. Para orçamento, use PDF.':'Use PDF para os documentos ou XML para a nota fiscal. O cliente aprova o orçamento na proposta do chamado.'}</p>
              <label>
                Tipo de documento
                <select name="kind" value={kindChoice} onChange={e=>setKindChoice(e.target.value)}>
                  {Object.entries(options).map(([key, value]) => (
                    <option key={key} value={key}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {kindChoice==='nf'?'Nota fiscal em PDF ou XML':'Arquivo PDF'} (até 8 MB)
                <input required key={kindChoice} name="file" type="file" accept={kindChoice==='nf'?'.pdf,.xml,application/pdf,application/xml,text/xml':'.pdf,application/pdf'} />
              </label>
              <button disabled={busy} className="ux-secondary">
                {purchase?'Enviar ao comprador':'Enviar ao cliente'}
              </button>
            </form>
          )}
          {notice && <p role="status">{notice}</p>}
        </div>
      )}
    </details>
  );
}
