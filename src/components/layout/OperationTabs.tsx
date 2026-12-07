import { useLayoutEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useServiceAccess } from '@/components/assistance/team';
import { activePage, companyOperationTabs, customerOperationTabs, serviceOperations, type Area } from './navigation';

type Props = { area: Area; companyService: boolean };

export default function OperationTabs({ area, companyService }: Props) {
  const { pathname } = useLocation();
  const access = useServiceAccess();
  const company = companyService || (pathname.replace(/\/$/, '') === '/loja/assistencia' && access.data === true);
  const items = company ? companyOperationTabs : area === 'tecnico' ? serviceOperations : customerOperationTabs;
  const active = activePage([{ label: 'Atendimento', items }], pathname);
  const strip = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const nav = strip.current;
    const tab = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !tab) return;
    // Scroll the tabs horizontally without moving the page or the message history.
    const revealTab = () => {
      if (!nav.clientWidth) return;
      const parent = nav.getBoundingClientRect();
      const child = tab.getBoundingClientRect();
      if (child.left < parent.left) nav.scrollLeft += child.left - parent.left - 4;
      else if (child.right > parent.right) nav.scrollLeft += child.right - parent.right + 4;
    };
    revealTab();
    const observer = new ResizeObserver(revealTab);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [active, company]);

  if (!company && area !== 'tecnico' && area !== 'cliente') return null;
  return (
    <nav ref={strip} className={'ux-operation-tabs' + (company ? ' ux-company-tabs' : '')}
      aria-label={company ? 'Operação da assistência' : 'Atalhos de atendimento'}>
      {items.map(entry => (
        <Link key={entry.to} to={entry.to} aria-current={active === entry ? 'page' : undefined}>
          <entry.icon aria-hidden="true" size={16} />
          {entry.label}
        </Link>
      ))}
    </nav>
  );
}
