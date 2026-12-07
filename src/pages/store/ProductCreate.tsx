import ProductBoxes, {readBoxes} from '@/components/commerce/ProductBoxes';
import { useState, type FormEvent, type ChangeEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import StoreLayout from '@/components/layout/StoreLayout';
import { prepareProductPhoto } from '@/lib/productPhoto';
import { categoryOptions, categoryGroups, normalizeSearch, typesForCategory } from '@/lib/marketplace';
const packageFields = [
  {key:'peso_kg',label:'Peso embalado (kg)',step:'0.001'},
  {key:'altura_cm',label:'Altura (cm)',step:'0.01'},
  {key:'largura_cm',label:'Largura (cm)',step:'0.01'},
  {key:'comprimento_cm',label:'Comprimento (cm)',step:'0.01'},
] as const;


function ProductTypeField({category, initial}: {category:string; initial:string}) {
  const types = typesForCategory(category);
  const known = types.find(type => normalizeSearch(type) === normalizeSearch(initial));
  const [selected, setSelected] = useState(known ?? (initial ? 'outros' : ''));
  const [custom, setCustom] = useState(known ? '' : initial);
  const other = selected === 'outros';
  return <>
    <label>Tipo dentro da categoria
      <select aria-label="Tipo dentro da categoria" disabled={!category} name={other ? undefined : 'tipo_peca'}
        value={selected} onChange={e => setSelected(e.target.value)}>
        <option value="">{category ? 'Selecione o tipo' : 'Escolha a categoria primeiro'}</option>
        {types.map(type => <option key={type}>{type}</option>)}
        <option value="outros">Outros</option>
      </select>
    </label>
    {other && <label>Qual é o tipo do produto?
      <input name="tipo_peca" required pattern={'.*\\S.*'} maxLength={100} value={custom}
        onChange={e => setCustom(e.target.value)} placeholder={category === 'sensores' ? 'Ex.: Sensor de pressão' : 'Digite o nome do tipo'}/>
    </label>}
  </>;
}

export default function ProductCreate() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const id = params.get('editar');
  const product = useQuery({
    queryKey: ['edit-product', user?.id, id],
    enabled: !!user && !!id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('produtos')
        .select('id,nome,categoria,tipo_peca,codigo_peca,retirada_local,prazo_postagem_dias,descricao,marca,modelo,modelos_compativeis,preco,estoque,imagens_url,updated_at,peso_kg,altura_cm,largura_cm,comprimento_cm,peso_liquido_kg,caixas_por_quantidade')
        .eq('loja_id', user!.id)
        .eq('id', id!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const row = product.data;
  const [chosenCategory, setCategory] = useState<string>();
  const category = chosenCategory ?? row?.categoria ?? (params.get('categoria') === 'equipamento-usado' ? 'equipamento-usado' : '');
  const [images, setImages] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState('');
  const [cost, setCost] = useState('');
  const [markup, setMarkup] = useState('');
  const photos =
    images ??
    (Array.isArray(row?.imagens_url)
      ? row.imagens_url.filter(
          (i): i is string =>
            typeof i === 'string' && /^(https:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(i),
        )
      : []);
  async function choose(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!files.length) return;
    setProblem('');
    if (photos.length + files.length > 5) {
      setProblem('Escolha até cinco fotos por produto.');
      return;
    }
    setReading(true);
    try {
      const added = await Promise.all(files.map(file => prepareProductPhoto(file)));
      setImages([...photos, ...added]);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Não foi possível preparar a foto.');
    } finally {
      setReading(false);
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!user || busy || reading) return;
    const form = new FormData(e.currentTarget);
    const read = (k: string) => String(form.get(k) ?? '').trim();
    const measure = (key:string) => read(key) ? Number(read(key)) : null;
    if (packageFields.some(f=>read(f.key)) && !packageFields.every(f=>Number(read(f.key))>0)) {
      setProblem('Para calcular o frete, preencha o peso e as três medidas da embalagem.');
      return;
    }
    let boxes;
    try{boxes=readBoxes(form);}catch(err){setProblem((err as Error).message);return;}
    if(measure('peso_kg')!==null && Number(measure('peso_liquido_kg'))>Number(measure('peso_kg'))){setProblem('Confira o peso líquido e o peso bruto da unidade.');return;}
    const models = [...new Set(read('compatibilidade').split(/[,;\n]/).map(m=>m.trim()).filter(Boolean))];
    if(models.length>40 || models.some(m=>m.length>80)){
      setProblem('Informe até 40 modelos, com até 80 caracteres por modelo.'); return;
    }
    const record = {
      modelos_compativeis:models,
      caixas_por_quantidade:boxes, peso_liquido_kg:measure('peso_liquido_kg'),
      peso_kg:measure('peso_kg'), altura_cm:measure('altura_cm'), largura_cm:measure('largura_cm'), comprimento_cm:measure('comprimento_cm'),
      nome: read('nome'),
      categoria: read('categoria'),
      tipo_peca: read('tipo_peca') || null,
      codigo_peca: read('codigo_peca') || null,
      retirada_local: form.has('retirada_local'),
      prazo_postagem_dias: measure('prazo_postagem_dias'),
      descricao: read('descricao'),
      marca: read('marca'),
      modelo: read('modelo'),
      preco: Number(read('preco')),
      estoque: Number(read('estoque')),
      imagens_url: photos,
    };
    if (
      !record.nome ||
      !record.descricao ||
      !record.categoria ||
      record.preco <= 0 ||
      !Number.isInteger(record.estoque) ||
      record.estoque < 0
    ) {
      setProblem('Confira o nome, a categoria, a descrição, o preço e o estoque.');
      return;
    }
    setBusy(true);
    setProblem('');
    try {
      const table = supabase.from('produtos');
      const operation =
        id && row
          ? table
              .update({ ...record, updated_at: new Date().toISOString() })
              .eq('loja_id', user.id)
              .eq('id', id)
              .eq('updated_at', row.updated_at)
          : table.insert({ ...record, loja_id: user.id, ativo: true });
      const { error } = await operation.select('id').single();
      if (error) throw error;
      navigate('/loja/products', { replace: true });
    } catch (error) {
      const message = error && typeof error === 'object' && 'message' in error ? String(error.message) : '';
      setProblem(message.startsWith('Verificação cadastral') ? message : 'Não foi possível salvar. Confira os dados e tente novamente.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <StoreLayout
      title={id ? 'Editar produto' : 'Cadastrar produto'}
      action={
        <Link className="ux-primary" to="/loja/products">
          Meus produtos
        </Link>
      }
    >
      {id && product.isLoading ? (
        <p role="status">Consultando produto…</p>
      ) : id && (!row || product.isError) ? (
        <p className="ux-empty">Produto indisponível nesta loja.</p>
      ) : (
        <form className="ux-form ux-order-form listing-editor" key={id ?? 'novo'} onSubmit={submit}>
          <fieldset className="listing-fields"><legend>Identificação do produto</legend>
          <label>
            Nome do produto
            <input name="nome" maxLength={150} defaultValue={row?.nome} required />
          </label>
          <label>
            Categoria
            <select
              name="categoria" aria-label="Categoria"
              value={category} onChange={e => setCategory(e.target.value)}
              required
            >
              <option value="">Selecione</option>
              {category && !categoryOptions.some(c => c.value === category) && <option value={category}>{category}</option>}
              {categoryGroups.map(group=><optgroup key={group.label} label={group.label}>{group.categories.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}</optgroup>)}
            </select>
          </label>
          <ProductTypeField key={category} category={category}
            initial={category === row?.categoria ? row.tipo_peca ?? '' : ''}/>
          <label>
            Código ou referência da peça
            <input name="codigo_peca" maxLength={100} defaultValue={row?.codigo_peca ?? ''} placeholder="Ex.: LC-042 ou HR-120"/>
          </label>
          <label>
            Marca
            <input name="marca" defaultValue={row?.marca ?? ''} />
          </label>
          <label>
            Modelo do produto
            <input name="modelo" defaultValue={row?.modelo ?? ''} />
          </label>
          <label className="ux-wide">
            Máquinas compatíveis
            <textarea name="compatibilidade" rows={2} maxLength={3240} placeholder="Um modelo por linha" defaultValue={row?.modelos_compativeis?.join('\n') ?? ''} />
            <small>Informe apenas os modelos cuja compatibilidade você confirmou. Eles aparecem na busca por máquina.</small>
          </label>
          <label className="ux-wide">
            Descrição e condições
            <textarea name="descricao" required rows={4} defaultValue={row?.descricao ?? ''} />
          </label>
          </fieldset>
          <fieldset className="listing-fields"><legend>Preço e disponibilidade</legend>
          <label>
            Preço de venda (R$)
            <input name="preco" type="number" min=".01" step=".01" required defaultValue={row?.preco} />
          </label>
          <label>
            Estoque disponível
            <input
              name="estoque"
              type="number"
              min="0"
              step="1"
              required
              defaultValue={row?.estoque ?? 1}
            />
          </label>
          <label>Prazo de postagem (dias úteis)
            <input name="prazo_postagem_dias" type="number" min="0" max="90" step="1" placeholder="Ex.: 2" defaultValue={row?.prazo_postagem_dias ?? ''}/>
            <small>Conte da confirmação do pedido até a postagem. Para postar no mesmo dia útil, informe 0.</small>
          </label>
          <label><span><input name="retirada_local" type="checkbox" defaultChecked={row?.retirada_local ?? false}/> Ofereço retirada na loja sem frete</span>
            <small>Combine o local e o horário da retirada com o comprador.</small>
          </label>
          <details className="ux-wide">
            <summary>Calcular preço por acréscimo sobre o custo</summary>
            <div className="ux-inline">
              <label>
                Custo (R$)
                <input
                  type="number"
                  min="0"
                  step=".01"
                  value={cost}
                  onChange={(e) => setCost(e.target.value)}
                />
              </label>
              <label>
                Acréscimo (%)
                <input
                  type="number"
                  step=".1"
                  min="0"
                  value={markup}
                  onChange={(e) => setMarkup(e.target.value)}
                />
              </label>
              {cost && markup && (
                <strong>
                  {(Number(cost) * (1 + Number(markup) / 100)).toLocaleString('pt-BR', {
                    style: 'currency',
                    currency: 'BRL',
                  })}
                </strong>
              )}
            </div>
          </details>
          </fieldset>
          <fieldset className="ux-wide"><legend>Embalagem para cotação de frete</legend>
            <p>Meça e pese uma unidade com sua proteção individual. O Instalei acrescenta o peso da caixa da loja uma vez por volume.</p>
            <div className="ux-inline">{packageFields.map(f=><label key={f.key}>{f.label}<input name={f.key} type="number" min={f.step} step={f.step} defaultValue={row?.[f.key]??''}/></label>)}</div>
            <ProductBoxes initial={row?.caixas_por_quantidade} net={row?.peso_liquido_kg}/>
          </fieldset>
          <label className="ux-wide">
            Fotos do produto <small>Até 5 fotos JPG, PNG ou WebP</small>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={reading || busy}
              onChange={choose}
            />
          </label>
          {photos.length > 0 && (
            <div className="ux-inline ux-wide">
              {photos.map((photo, i) => (
                <div key={i}>
                  <img width="100" src={photo} alt={'Foto ' + (i + 1)} />
                  <button
                    type="button"
                    className="ux-link"
                    onClick={() => setImages(photos.filter((_, n) => n !== i))}
                  >
                    Remover foto {i + 1}
                  </button>
                </div>
              ))}
            </div>
          )}
          {problem && (
            <p role="alert" className="ux-wide">
              {problem}
            </p>
          )}
          <button className="ux-primary" disabled={busy || reading}>
            {reading ? 'Preparando fotos…' : busy ? 'Salvando…' : 'Salvar produto'}
          </button>
        </form>
      )}
    </StoreLayout>
  );
}
