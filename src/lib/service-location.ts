export type ServicePoint = [number, number];
export type ServicePin = {
  id: string; label: string; point: ServicePoint; regional?: boolean;
  bubble?: {caption:string; count:number; points:ServicePoint[]};
};
export type MapArea = { north: number; south: number; west: number; east: number };

export function servicePoint(
  latitude: number | string | null,
  longitude: number | string | null,
): ServicePoint | null {
  if (
    latitude == null ||
    longitude == null ||
    String(latitude).trim() === '' ||
    String(longitude).trim() === ''
  )
    return null;
  const lat = Number(latitude),
    lng = Number(longitude);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180 ||
    (lat === 0 && lng === 0)
  )
    return null;
  return [lat, lng];
}

export function withinArea([lat, lng]: ServicePoint, area: MapArea | null) {
  if (!area) return true;
  const offset = (((lng - area.west) % 360) + 360) % 360;
  return lat <= area.north && lat >= area.south && offset <= area.east - area.west;
}

type PastOrder = {
  tecnico_id: string | null;
  data_conclusao: string | null;
  updated_at: string | null;
  created_at: string;
};
export function summarizeVisits(orders: PastOrder[]) {
  const byTech = new Map<string, { count: number; last: string }>();
  for (const o of orders) {
    if (!o.tecnico_id) continue;
    const last = o.data_conclusao ?? o.updated_at ?? o.created_at;
    const previous = byTech.get(o.tecnico_id);
    byTech.set(o.tecnico_id, {
      count: (previous?.count ?? 0) + 1,
      last: previous && Date.parse(previous.last) > Date.parse(last) ? previous.last : last,
    });
  }
  return byTech;
}

export function distanceKm(a: ServicePoint, b: ServicePoint) {
  const radians = Math.PI / 180;
  const lat = (b[0] - a[0]) * radians;
  const lng = (b[1] - a[1]) * radians;
  const h = Math.sin(lat / 2) ** 2 +
    Math.cos(a[0] * radians) * Math.cos(b[0] * radians) * Math.sin(lng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function cityKey(city: string) {
  return city.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export type MunicipalityIndex = Record<string, Record<string, ServicePoint>>;
export type MapOrigin = { point: ServicePoint; label: string; kind: 'city' | 'device' | 'map' };

export function parseCityRegion(value: string, state = '') {
  const match = value.trim().match(/^(.+?)\s*[/,–-]\s*([a-z]{2})$/i);
  return { city: (match?.[1] ?? value).trim(), state: (match?.[2] ?? state).trim().toUpperCase() };
}

export function cityCandidates(catalog: MunicipalityIndex, city: string, state: string) {
  const key = cityKey(city);
  if (!key) return [];
  return Object.entries(catalog).flatMap(([uf, cities]) => {
    const coords = cities[key];
    if ((state && state !== uf) || !Array.isArray(coords)) return [];
    return [{state:uf, point:coords}];
  });
}

type LocatedTechnician = { latitude: number | null; longitude: number | null; cidade: string | null; estado: string | null };
export function nearbyTechnicians<T extends LocatedTechnician>(technicians: T[], catalog: MunicipalityIndex, origin?: MapOrigin) {
  return technicians.map(tech => {
    const base = servicePoint(tech.latitude, tech.longitude);
    const city = catalog[tech.estado?.trim().toUpperCase() ?? '']?.[cityKey(tech.cidade ?? '')];
    const point = base ?? (Array.isArray(city) ? city : null);
    return { tech, point, regional: !!point && !base, distance: origin && point ? distanceKm(origin.point,point) : null };
  }).sort((a,b) => {
    if (!origin || a.distance === b.distance) return 0;
    if (a.distance === null) return 1;
    if (b.distance === null) return -1;
    return a.distance-b.distance;
  });
}
