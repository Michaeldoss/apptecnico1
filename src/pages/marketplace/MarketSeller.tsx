import { Link } from 'react-router-dom';
import { Boxes, ClipboardList, PackagePlus, ShoppingBag, Truck, Wallet, ArrowUpRight } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import MarketLayout from './MarketLayout';
const tools = [
  {
    title: 'Criar anúncio',
    path: '/loja/products/create',
    icon: PackagePlus,
    detail: 'Fotos, preço, compatibilidade e estoque.',
  },
  {
    title: 'Meus anúncios',
    path: '/loja/products',
    icon: ShoppingBag,
    detail: 'Editar produtos e pausar anúncios.',
  },
  {
    title: 'Pedidos e pré-pedidos',
    path: '/loja/orders',
    icon: ClipboardList,
    detail: 'Responder ao comprador e acompanhar pedidos.',
  },
  {
    title: 'Frete e entrega',
    path: '/loja/frete',
    icon: Truck,
    detail: 'Configurar origem, caixas e Melhor Envio.',
  },
  { title: 'Estoque', path: '/loja/estoque', icon: Boxes, detail: 'Conferir quantidades disponíveis.' },
  { title: 'Financeiro', path: '/loja/financeiro', icon: Wallet, detail: 'Consultar movimentações da loja.' },
];
export default function MarketSeller() {
  const { user, userType, isLoading } = useAuth();
  return (
    <MarketLayout>
      <section className="mk-sell-head">
        <h1>Central do vendedor</h1>
        <p>Gerencie os anúncios e pedidos da sua loja no Instalei.</p>
      </section>
      {isLoading ? (
        <p role="status">Carregando sua conta…</p>
      ) : userType === 'company' ? (
        <>
          <Link className="ux-link" to={'/marketplace?loja=' + user!.id}>
            Ver minha vitrine <ArrowUpRight size={14} />
          </Link>
          <div className="mk-seller-tools">
            {tools.map(({ title, path, icon: Icon, detail }) => (
              <Link key={path} to={path}>
                <Icon size={22} />
                <h2>{title}</h2>
                <p>{detail}</p>
              </Link>
            ))}
          </div>
        </>
      ) : (
        <section className="mk-panel">
          <h2>
            {user ? 'A venda de produtos exige um perfil de lojista' : 'Venda peças e máquinas no Instalei'}
          </h2>
          <p>
            {user
              ? 'Sua conta atual pode comprar. Para anunciar, acesse o Instalei com o cadastro da sua loja.'
              : 'Entre na conta da sua loja ou faça o cadastro de lojista para publicar o primeiro anúncio.'}
          </p>
          <div className="mk-links">
            {!user && (
              <>
                <Link
                  className="mk-primary"
                  to="/login"
                  state={{ from: { pathname: '/marketplace/vender' } }}
                >
                  Entrar como lojista
                </Link>
                <Link
                  className="ux-link"
                  to="/loja/register"
                  state={{ from: { pathname: '/marketplace/vender' } }}
                >
                  Cadastrar loja
                </Link>
              </>
            )}
            {user && (
              <Link className="ux-link" to="/marketplace">
                Ver anúncios do Marketplace
              </Link>
            )}
          </div>
        </section>
      )}
    </MarketLayout>
  );
}
