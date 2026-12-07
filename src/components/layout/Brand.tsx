import { Link } from 'react-router-dom';

export function Brand({ marketplace = false }: { marketplace?: boolean }) {
  const wordmark = <>
    <span className="in-word">instalei</span>
    <span className="in-symbol" aria-hidden="true"><i /><i /><i /></span>
  </>;
  return (
    <Link to="/" className={marketplace ? 'ret-brand' : 'in-brand'} aria-label="Instalei, início">
      {marketplace ? <>
        <span className="in-brand">{wordmark}</span>
        <span className="ret-brand-caption">Marketplace</span>
      </> : wordmark}
    </Link>
  );
}
