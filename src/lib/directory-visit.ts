import type { MapOrigin, ServicePoint } from './service-location';

export type MapViewport = { center: ServicePoint; zoom: number };
export type DirectoryVisit = { filters: string; viewport?: MapViewport; origin?: MapOrigin; pin?: string };

// Keep the previous map in its own history entry without putting a device location in a shareable URL.
const visits = new Map<string, DirectoryVisit>();

export function directoryFilters(params: URLSearchParams) {
  const filters = new URLSearchParams(params);
  filters.sort();
  return filters.toString();
}

// Share only the basic finder values with the homepage and with map history.
export function homeDirectoryParams(search: string | URLSearchParams) {
  const source = new URLSearchParams(search);
  const basic = new URLSearchParams();
  for (const key of ['cidade', 'estado', 'equipamento', 'categoria']) {
    const value = source.get(key);
    if (value) basic.set(key, value);
  }
  return basic;
}

export function serviceRequestUrl(id: string, type: string, search: URLSearchParams) {
  const request = new URLSearchParams({tecnico: id, tipo: type});
  for (const key of ['cidade', 'estado', 'equipamento']) {
    const value = search.get(key);
    if (value) request.set(key, value);
  }
  return '/cliente/solicitar-servico?' + request;
}

export function previousVisit(key: string): DirectoryVisit | undefined {
  return visits.get(key);
}

// Expansion and position belong to a single history entry, never to a shared link
// or the next tab. The state is released together with its visit.
export type DirectoryResults = {
  pages: Map<string, number>;
  limit: number;
  open: boolean;
  expanded: boolean;
  allRegions: boolean;
  returnTo?: { section: string; href: string; index: number };
};
const results = new WeakMap<DirectoryVisit, DirectoryResults>();
export function resultsFor(visit: DirectoryVisit): DirectoryResults {
  const saved = results.get(visit);
  if (saved) return saved;
  const fresh = { pages: new Map<string, number>(), limit: 3, open: false, expanded: false, allRegions: false };
  results.set(visit, fresh);
  return fresh;
}

export function openVisit(key: string, filters: string, inherited?: DirectoryVisit): DirectoryVisit {
  const existing = visits.get(key);
  if (existing?.filters === filters) return existing;
  const source = existing ?? inherited;
  const visit: DirectoryVisit = source?.filters === filters ? {...source} : {filters};
  if (source?.origin && source.filters !== filters) {
    const previous = new URLSearchParams(source.filters);
    const next = new URLSearchParams(filters);
    // A different machine at the same address still needs the chosen service point.
    if (['cidade', 'estado'].every(field => previous.get(field) === next.get(field))) {
      visit.origin = source.origin;
    }
  }
  visits.set(key, visit);
  if (visits.size > 32) visits.delete(visits.keys().next().value);
  return visit;
}
