import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
export function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    const target = document.getElementById(window.location.hash.slice(1));
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
    const update = () => {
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
  }, [pathname]);
  return null;
}
