import { Link, useSearchParams } from 'react-router-dom';
import Workspace from '@/components/layout/Workspace';
import { useAuth } from '@/context/AuthContext';
import { ShopDirectory } from './PartnerMarket';
import AffiliateActivity from './AffiliateActivity';
import SellerProgram from './SellerProgram';
import { LoadError, ShareLink, percent, usePartnerLinks } from './partnerUi';
import './partners.css';

function MyLinks() {
  const links = usePartnerLinks();
  if (links.isPending) return <p role="status">Consultando afiliações…</p>;
  if (links.isError) return <LoadError retry={links.refetch} />;
  if (!links.data.length)
    return (
      <div className="cp-section">
        <h2>Você ainda não escolheu um produto</h2>
        <p>Abra a vitrine de uma loja, confira a comissão e escolha o produto que deseja indicar.</p>
        <Link className="ux-primary" to="?aba=lojas">
          Escolher uma loja
        </Link>
      </div>
    );
  return (
    <div className="ux-help-grid">
      {links.data.map((l) => (
        <article className="cp-section" key={l.link_id}>
          <Link className="ux-link" to={'/lojas-parceiras/' + l.shop_id}>
            {l.shop ?? 'Loja'}
          </Link>
          <h2>{l.product}</h2>
          {l.active && l.rate !== null ? (
            <>
              <strong className="partner-rate">{percent(l.rate)} em novas cotações</strong>
              <ShareLink id={l.link_id} />
            </>
          ) : (
            <p>Oferta pausada. Novas cotações estão indisponíveis.</p>
          )}
        </article>
      ))}
    </div>
  );
}
export default function PartnerPortal({ area }: { area: 'cliente' | 'tecnico' | 'loja' }) {
  const [params] = useSearchParams(),
    { user } = useAuth();
  const tabs = [
    ...(area === 'loja' ? [['vender', 'Vender por afiliados']] : []),
    ['lojas', 'Escolher loja'],
    ['links', 'Meus links'],
    ['historico', 'Vendas e comissões'],
  ];
  const selected = tabs.find(([id]) => id === params.get('aba'))?.[0] ?? tabs[0][0];
  return (
    <Workspace
      area={area}
      title="Afiliados"
      subtitle={
        area === 'loja'
          ? 'Ofereça seus produtos ou indique os de outras lojas.'
          : 'Escolha uma loja para indicar produtos e acompanhar suas comissões.'
      }
    >
      <div className="cp-stack" key={user?.id}>
        <nav className="partner-nav" aria-label="Programa de afiliados">
          {tabs.map(([id, label]) => (
            <Link key={id} aria-current={id === selected ? 'page' : undefined} to={'?aba=' + id}>
              {label}
            </Link>
          ))}
        </nav>
        {selected === 'vender' ? (
          <SellerProgram />
        ) : selected === 'links' ? (
          <MyLinks />
        ) : selected === 'historico' ? (
          <AffiliateActivity />
        ) : (
          <ShopDirectory />
        )}
      </div>
    </Workspace>
  );
}
