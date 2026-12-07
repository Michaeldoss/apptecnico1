import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
export function ScrollToTop() {
  const { pathname, hash } = useLocation();
  // Older links to a social profile use the hash as a tab identifier.
  const anchor = /^\/perfil\/(tecnico|cliente)\//.test(pathname) ? '' : hash;
  useEffect(() => {
    let pendingAnchor = anchor.slice(1);
    if (!pendingAnchor) window.scrollTo(0, 0);
    const update = () => {
      if (pendingAnchor) {
        const target = document.getElementById(pendingAnchor);
        if (target) {
          target.scrollIntoView();
          pendingAnchor = '';
        }
      }
      const heading = document.querySelector('h1')?.textContent?.trim();
      document.title =
        pathname === '/'
          ? 'Instalei — Assistência para sua máquina'
          : heading
            ? heading + ' | Instalei'
            : 'Instalei';
    };
    update();
    const observer = new MutationObserver(update);
    const root = document.getElementById('root');
    if (root) observer.observe(root, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [pathname, anchor]);
  return null;
}
