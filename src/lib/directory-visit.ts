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

export function previousVisit(key: string): DirectoryVisit | undefined {
  return visits.get(key);
}

export function openVisit(key: string, filters: string, inherited?: DirectoryVisit): DirectoryVisit {
  const existing = visits.get(key);
  if (existing?.filters === filters) return existing;
  const visit = inherited?.filters === filters ? {...inherited} : {filters};
  visits.set(key, visit);
  if (visits.size > 32) visits.delete(visits.keys().next().value);
  return visit;
}
