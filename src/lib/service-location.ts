export type ServicePoint = [number, number];
export type ServicePin = { id: string; label: string; point: ServicePoint; regional?: boolean };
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
