import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed } from 'lucide-react';
import { distanceKm, servicePoint, type MapArea, type ServicePoint, type ServicePin } from '@/lib/service-location';

type Props = {
  pins: ServicePin[];
  selected?: string;
  onSelect?: (id: string) => void;
  onArea?: (area: MapArea) => void;
  viewKey?: string;
  onOrigin?: (point: ServicePoint, device: boolean) => void;
  onPick?: (point: ServicePoint) => void;
};
export default function ServiceAreaMap({ pins, selected, onSelect, onArea, onPick, viewKey, onOrigin }: Props) {
  const node = useRef<HTMLDivElement>(null);
  const framedSearch = useRef<string>();
  const originMarker = useRef<L.CircleMarker | null>(null);
  const map = useRef<L.Map | null>(null);
  const markers = useRef(new Map<string, {marker: L.Marker; label: HTMLSpanElement}>());
  const actions = useRef({ onSelect, onArea, onPick });
  const [locationStatus, setLocationStatus] = useState('');
  const [locating, setLocating] = useState(false);
  useEffect(() => {
    actions.current = { onSelect, onArea, onPick };
  }, [onSelect, onArea, onPick]);
  useEffect(() => {
    const container = node.current;
    if (!container) return;
    const instance = L.map(container, { scrollWheelZoom: false, worldCopyJump: true, zoomControl: false }).setView(
      [-14.2, -51.9],
      4,
    );
    L.control.zoom({zoomInTitle: 'Aproximar mapa', zoomOutTitle: 'Afastar mapa'}).addTo(instance);
    map.current = instance;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(instance);
    function reportArea() {
      const b = instance.getBounds();
      actions.current.onArea?.({
        north: b.getNorth(),
        south: b.getSouth(),
        west: b.getWest(),
        east: b.getEast(),
      });
    }
    instance.on('moveend resize', reportArea);
    instance.on('click', (event: L.LeafletMouseEvent) => {
      const ll = event.latlng.wrap();
      const point = servicePoint(Number(ll.lat.toFixed(5)), Number(ll.lng.toFixed(5)));
      if (point) actions.current.onPick?.(point);
    });
    const observer = new ResizeObserver(() => instance.invalidateSize());
    observer.observe(container);
    reportArea();
    return () => {
      observer.disconnect();
      map.current = null;
      framedSearch.current = undefined;
      originMarker.current = null;
      markers.current.clear();
      instance.remove();
    };
  }, []);
  // Fit only when the search results change, so choosing a pin preserves the customer's zoom.
  useEffect(() => {
    if (!map.current || !pins.length) return;
    if (viewKey !== undefined && framedSearch.current === viewKey) return;
    framedSearch.current = viewKey;
    map.current.fitBounds(L.latLngBounds(pins.map((p) => p.point)), {
      padding: [24, 24],
      maxZoom: 13,
      animate: false,
    });
  }, [pins, viewKey]);
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    const currentIds = new Set(pins.map(pin => pin.id));
    for (const [id, entry] of markers.current) {
      if (!currentIds.has(id)) {
        entry.marker.remove();
        markers.current.delete(id);
      }
    }
    for (const pin of pins) {
      let entry = markers.current.get(pin.id);
      if (!entry) {
        const label = document.createElement('span');
        const icon = L.divIcon({className: 'instalei-pin', iconSize: [22,22], iconAnchor: [11,11]});
        const marker = L.marker(pin.point, {icon, title: pin.label, keyboard: true})
          .bindTooltip(label, {direction: 'top', offset: [0,-10],className:'instalei-review-tooltip'})
          .addTo(instance)
          .on('click', () => actions.current.onSelect?.(pin.id));
        entry = {marker, label};
        markers.current.set(pin.id,entry);
      }
      if (!entry.marker.getLatLng().equals(pin.point)) entry.marker.setLatLng(pin.point);
      entry.label.textContent = pin.label;
      const element = entry.marker.getElement();
      if (element) {
        element.title = pin.label;
        element.setAttribute('aria-label', pin.label);
        element.classList.toggle('is-regional', !!pin.regional);
        element.classList.toggle('is-selected', pin.id === selected);
      }
    }
  }, [pins, selected]);
  function useOrigin(point: ServicePoint, device: boolean) {
    const instance = map.current;
    if (!instance || !onOrigin) return;
    framedSearch.current = viewKey;
    originMarker.current?.remove();
    originMarker.current = L.circleMarker(point, {radius: 6, color: '#10233d', fillColor: 'white', fillOpacity: 1, weight: 3})
      .addTo(instance).bindTooltip(device ? 'Sua localização' : 'Ponto de referência');
    const closest = pins.reduce<ServicePin | undefined>((best, pin) =>
      !best || distanceKm(point, pin.point) < distanceKm(point, best.point) ? pin : best, undefined);
    if (closest) instance.fitBounds(L.latLngBounds([point, closest.point]), { padding: [32, 32], maxZoom: 14, animate: false });
    else instance.setView(point, 11);
    onOrigin(point, device);
  }
  function locate() {
    const instance = map.current;
    if (!instance) return;
    if (!navigator.geolocation) {
      setLocationStatus('Localização indisponível neste navegador. Você pode mover o mapa.');
      return;
    }
    setLocating(true);
    setLocationStatus('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (map.current !== instance) return;
        setLocating(false);
        const point = servicePoint(
          Number(pos.coords.latitude.toFixed(5)),
          Number(pos.coords.longitude.toFixed(5)),
        );
        if (!point) {
          setLocationStatus('Localização inválida. Escolha uma região no mapa.');
          return;
        }
        if (onOrigin) useOrigin(point, true);
        else instance.setView(point, 12, { animate: false });
        actions.current.onPick?.(point);
      },
      () => {
        if (map.current === instance) {
          setLocating(false);
          setLocationStatus('Não foi possível usar sua localização. Você pode mover o mapa.');
        }
      },
      { maximumAge: 60000, timeout: 10000 },
    );
  }
  return (
    <div className="service-area-map">
      <div className="ux-inline map-tools">
      <button type="button" className="ux-link" disabled={locating} onClick={locate}>
        <LocateFixed size={16} />
        {locating ? 'Localizando…' : 'Usar minha localização'}
      </button>
      {onOrigin && <button type="button" className="ux-link" onClick={() => {
        const center = map.current?.getCenter().wrap();
        if (center) { setLocationStatus(''); useOrigin([center.lat, center.lng], false); }
      }}>Buscar a partir do centro do mapa</button>}
      </div>
      {locationStatus && <p role="status">{locationStatus}</p>}
      <div
        ref={node}
        className="service-area-canvas"
        aria-label={onPick ? 'Mapa da base de atendimento' : 'Mapa de técnicos'}
      />
    </div>
  );
}
