import { useEffect, useRef, type MouseEvent } from 'react';
import type { DirectoryResults } from '@/lib/directory-visit';

// Several results can point to the same professional (e.g. different rankings).
// Remember the link, not page pixels, so returning works after rotating a phone too.
export function useDirectoryReturn<T extends HTMLElement>(saved: DirectoryResults, section: string, ready = true) {
  const ref = useRef<T>(null);
  function remember(event: MouseEvent<T>) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const link = event.target instanceof Element ? event.target.closest('a') : null;
    if (!link || link.target === '_blank' || !/^\/(perfil\/tecnico\/|cliente\/solicitar-servico)/.test(link.pathname)) return;
    const same = Array.from(event.currentTarget.querySelectorAll('a')).filter(a => a.href === link.href);
    saved.returnTo = {section, href: link.href, index: same.indexOf(link)};
  }

  useEffect(() => {
    const target = saved.returnTo;
    if (!ready || target?.section !== section) return;
    const frame = requestAnimationFrame(() => {
      if (!ref.current || saved.returnTo !== target) return;
      const same = Array.from(ref.current.querySelectorAll('a')).filter(a => a.href === target.href);
      const link = same[target.index] ?? same[0];
      if (!link) return;
      delete saved.returnTo;
      link.focus({preventScroll: true});
      link.scrollIntoView({block: 'center', inline: 'nearest', behavior: 'instant'});
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, saved, section]);
  return { ref, onClickCapture: remember };
}
