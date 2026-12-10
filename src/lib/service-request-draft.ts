// A precise map point belongs to the history entry. Never copy it to the draft.
export function requestDraftKey(client: string, params: URLSearchParams, mapEntry?: string) {
  return 'instalei.request.v1.' + JSON.stringify([
    client, params.get('tecnico'), params.get('tipo'), params.get('cidade'), params.get('estado'),
    params.get('equipamento') ?? params.get('equipment'), mapEntry ?? null,
  ]);
}

export function newRequestDraft(params: URLSearchParams, category: string, usePoint: boolean) {
  return {
    id: crypto.randomUUID() as string,
    attempted: false,
    choice: params.get('tecnico') ?? '',
    serviceCity: params.get('cidade') ? [params.get('cidade'), params.get('estado')].filter(Boolean).join('/') : '',
    usePoint,
    category,
    title: '',
    description: '',
    region: '',
    address: '',
    cep: '',
    addressBeforeLookup: null as string | null,
    day: '',
    machine: null as string | null,
  };
}

export type RequestDraft = ReturnType<typeof newRequestDraft>;
type DraftStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function requestDraftStore(): DraftStore | null {
  try { return window.sessionStorage; } catch { return null; }
}

export function readRequestDraft(store: DraftStore | null, key: string): RequestDraft | null {
  try {
    const draft = JSON.parse(store?.getItem(key) ?? 'null');
    if (!draft || typeof draft.id !== 'string' || !/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(draft.id)) return null;
    if (typeof draft.attempted !== 'boolean' || typeof draft.usePoint !== 'boolean') return null;
    if (draft.addressBeforeLookup !== null && typeof draft.addressBeforeLookup !== 'string') return null;
    if (draft.machine !== null && typeof draft.machine !== 'string') return null;
    for (const field of ['category','choice','serviceCity','title','description','region','address','cep','day']) {
      if (typeof draft[field] !== 'string') return null;
    }
    return draft as RequestDraft;
  } catch { return null; }
}

export function writeRequestDraft(store: DraftStore | null, key: string, draft: RequestDraft) {
  if (!store) return false;
  try {
    store.setItem(key, JSON.stringify(draft));
    return true;
  } catch { return false; }
}

export function clearRequestDraft(store: DraftStore | null, key: string, id: string) {
  try {
    // A late response from a previous request must never delete a newer one.
    if (readRequestDraft(store, key)?.id === id) store?.removeItem(key);
  } catch { /* Storage may be unavailable in a private browser. */ }
}

// Only an explicit user submission may call insert. A failed read must never be
// interpreted as proof that the previous attempt was rejected.
export async function submitServiceRequest(
  attempted: boolean, exists: () => Promise<boolean>, insert: () => Promise<void>,
) {
  if (attempted && await exists()) return 'existing';
  try {
    await insert();
    return 'created';
  } catch (error) {
    if (await exists()) return 'existing';
    throw error;
  }
}
