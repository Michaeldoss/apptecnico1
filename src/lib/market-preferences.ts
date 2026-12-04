import { useSyncExternalStore } from 'react';
import { validProductId } from './marketplace';

type Preference = 'favorites' | 'compare' | 'seen' | 'searches' | 'cep';
function key(scope: string | undefined, name: Preference) {
  return 'instalei.market.' + (scope || 'visitante') + '.' + name;
}
function stored(scope: string | undefined, name: Preference) {
  try {
    return localStorage.getItem(key(scope, name)) || '[]';
  } catch {
    return '[]';
  }
}
function values(raw: string, name: Preference): string[] {
  try {
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data
      .filter(
        (v): v is string =>
          typeof v === 'string' &&
          (name === 'cep'
            ? /^\d{8}$/.test(v)
            : name === 'searches'
              ? v.length <= 100 && !!v.trim()
              : validProductId(v)),
      )
      .slice(0, name === 'compare' ? 3 : 40);
  } catch {
    return [];
  }
}
export function savePreference(scope: string | undefined, name: Preference, value: string, toggle = false) {
  const previous = values(stored(scope, name), name);
  if (name === 'compare' && !previous.includes(value) && previous.length >= 3 && value) return false;
  const others = previous.filter((v) => v !== value);
  const next = value && !(toggle && previous.includes(value)) ? [value, ...others] : value ? others : [];
  try {
    localStorage.setItem(key(scope, name), JSON.stringify(next.slice(0, name === 'cep' ? 1 : 40)));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event('instalei-market-change'));
  return true;
}
function subscribe(update: () => void) {
  window.addEventListener('instalei-market-change', update);
  window.addEventListener('storage', update);
  return () => {
    window.removeEventListener('instalei-market-change', update);
    window.removeEventListener('storage', update);
  };
}
export function useMarketPreference(scope: string | undefined, name: Preference) {
  const raw = useSyncExternalStore(
    subscribe,
    () => stored(scope, name),
    () => '[]',
  );
  return values(raw, name);
}
