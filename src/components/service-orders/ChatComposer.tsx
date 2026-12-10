import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Camera, LoaderCircle, Mic, Send, Square, Trash2, X } from 'lucide-react';
export type ChatDraft = { text: string; photo: File | null; voice: Blob | null; id: string };

function usePreview(file: Blob | null) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    if (!file) {
      setSrc('');
      return;
    }
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return src;
}
export default function ChatComposer({ onSend,draftKey }: { draftKey:string[]; onSend: (draft: ChatDraft) => Promise<void> }) {
  const cache=useQueryClient();
  const key=['chat-draft',...draftKey];
  // Keep keystrokes synchronous. Only restore the cached text when opening a thread.
  useQuery<string>({queryKey:key,enabled:false,gcTime:30*60_000,queryFn:async()=>'',notifyOnChangeProps:[]});
  const [text,setText]=useState(()=>cache.getQueryData<string>(key)??'');
  const [photo, setPhoto] = useState<File | null>(null),
    [voice, setVoice] = useState<Blob | null>(null);
  const [stage, setStage] = useState<'idle' | 'asking' | 'recording'>('idle'),
    [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [status, setStatus] = useState('');
  const id = useRef(''),
    sending = useRef(false),
    recorder = useRef<MediaRecorder | null>(null),
    token = useRef(0);
  const field = useRef<HTMLInputElement>(null),
    entry = useRef<HTMLTextAreaElement>(null);
  const src = usePreview(photo || voice);
  useEffect(
    () => () => {
      ++token.current;
      const rec = recorder.current;
      if (rec) {
        rec.onstop = null;
        if (rec.state !== 'inactive') rec.stop();
        rec.stream.getTracks().forEach((track) => track.stop());
      }
    },
    [],
  );
  useEffect(() => {
    if (stage !== 'recording') return;
    const started = Date.now();
    const timer = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - started) / 1000);
      setSeconds(elapsed);
      if (elapsed >= 90 && recorder.current?.state === 'recording') recorder.current.stop();
    }, 250);
    return () => window.clearInterval(timer);
  }, [stage]);
  function edit() {
    id.current = '';
    setError('');
    setStatus('');
  }
  function clearMedia() {
    edit();
    setPhoto(null);
    setVoice(null);
    if (field.current) field.current.value = '';
  }
  async function record() {
    if (stage !== 'idle' || sending.current) return;
    edit();
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('A gravação não está disponível neste navegador. Você pode enviar texto ou foto.');
      return;
    }
    const request = ++token.current;
    setStage('asking');
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (request !== token.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) =>
        MediaRecorder.isTypeSupported(t),
      );
      if (!mime) throw new Error('Formato indisponível');
      const rec = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 48000 });
      const chunks: BlobPart[] = [];
      recorder.current = rec;
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onstop = () => {
        rec.stream.getTracks().forEach((t) => t.stop());
        if (recorder.current === rec) recorder.current = null;
        if (request !== token.current) return;
        setStage('idle');
        const blob = new Blob(chunks, { type: mime.split(';')[0] });
        if (blob.size < 12 || blob.size > 1048576) {
          setError('Grave novamente um áudio mais curto.');
          return;
        }
        setVoice(blob);
      };
      rec.onerror = () => {
        ++token.current;
        rec.stream.getTracks().forEach((t) => t.stop());
        if (rec.state !== 'inactive') rec.stop();
        setStage('idle');
        setError('A gravação foi interrompida. Tente novamente.');
      };
      rec.start();
      setSeconds(0);
      setStage('recording');
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      recorder.current = null;
      if (request !== token.current) return;
      setStage('idle');
      setError(
        e instanceof DOMException && e.name === 'NotAllowedError'
          ? 'Permita o microfone no navegador para gravar um áudio.'
          : 'Não foi possível abrir o microfone neste dispositivo.',
      );
    }
  }
  function cancel() {
    ++token.current;
    const rec = recorder.current;
    if (rec?.state === 'recording') rec.stop();
    setStage('idle');
    setSeconds(0);
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    if (sending.current || stage !== 'idle' || (!text.trim() && !photo && !voice)) return;
    sending.current = true;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await onSend({ id: (id.current ||= crypto.randomUUID()), text: text.trim(), photo, voice });
      if(cache.getQueryData(key)===text)cache.setQueryData(key,'');
      setText('');
      clearMedia();
      setStatus('Mensagem enviada.');
      if (entry.current) entry.current.style.height = '';
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível confirmar o envio. Tente novamente.');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  const ready = !!(text.trim() || photo || voice);
  return (
    <form className="mc-compose" onSubmit={send}>
      {(photo || voice) && (
        <div className="mc-preview">
          {photo && src ? (
            <>
              <img src={src} alt="Foto selecionada" />
              <span>{photo.name}</span>
            </>
          ) : voice && src ? (
            <audio controls src={src} aria-label="Ouvir gravação antes de enviar" />
          ) : null}
          <button type="button" disabled={busy} aria-label="Remover anexo" onClick={clearMedia}>
            <X size={18} />
          </button>
        </div>
      )}
      {error && (
        <p className="mc-error" role="alert">
          {error}
        </p>
      )}
      <p className="sr-only" role="status">
        {status}
      </p>
      {stage === 'idle' ? (
        <div className="mc-compose-row">
          <div className="mc-input-box">
            <button
              type="button"
              className="mc-icon"
              aria-label="Adicionar foto"
              title="Adicionar foto"
              disabled={busy || !!voice}
              onClick={() => field.current?.click()}
            >
              <Camera size={20} />
            </button>
            <input
              hidden
              type="file"
              ref={field}
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  edit();
                  setPhoto(f);
                }
              }}
            />
            <textarea
              ref={entry}
              aria-label="Mensagem"
              rows={1}
              maxLength={3000}
              value={text}
              readOnly={busy}
              placeholder="Mensagem"
              onChange={(e) => {
                edit();
                setText(e.target.value);
                cache.setQueryData(key,e.target.value);
                const el = e.target;
                el.style.height = 'auto';
                el.style.height = Math.min(el.scrollHeight, 104) + 'px';
              }}
              onKeyDown={(e) => {
                if (
                  e.key === 'Enter' &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing &&
                  window.matchMedia('(pointer:fine)').matches
                ) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
            />
          </div>
          {ready || busy ? (
            <button
              type="submit"
              className="mc-send"
              aria-label="Enviar mensagem"
              title="Enviar mensagem"
              disabled={busy}
            >
              {busy ? <LoaderCircle size={20} /> : <Send size={19} />}
            </button>
          ) : (
            <button
              type="button"
              className="mc-send"
              aria-label="Gravar áudio"
              title="Gravar áudio"
              onClick={() => void record()}
            >
              <Mic size={21} />
            </button>
          )}
        </div>
      ) : (
        <div className="mc-record">
          <button type="button" aria-label="Descartar gravação" onClick={cancel}>
            <Trash2 size={18} />
          </button>
          <span role="status">
            {stage === 'asking'
              ? 'Aguardando microfone…'
              : 'Gravando ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')}
          </span>
          {stage === 'recording' && (
            <button
              type="button"
              className="mc-stop"
              onClick={() => recorder.current?.state === 'recording' && recorder.current.stop()}
            >
              <Square size={15} /> Parar
            </button>
          )}
        </div>
      )}
    </form>
  );
}
