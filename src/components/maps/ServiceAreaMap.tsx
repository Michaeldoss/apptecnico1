import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed } from 'lucide-react';
import { servicePoint, type MapArea, type ServicePoint, type ServicePin } from '@/lib/service-location';

type Props = {
  pins: ServicePin[];
  selected?: string;
  onSelect?: (id: string) => void;
  onArea?: (area: MapArea) => void;
  onPick?: (point: ServicePoint) => void;
};
export default function ServiceAreaMap({ pins, selected, onSelect, onArea, onPick }: Props) {
  const node = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const actions = useRef({ onSelect, onArea, onPick });
  const [locationStatus, setLocationStatus] = useState('');
  const [locating, setLocating] = useState(false);
  useEffect(() => {
    actions.current = { onSelect, onArea, onPick };
  }, [onSelect, onArea, onPick]);
  useEffect(() => {
    const container = node.current;
    if (!container) return;
    const instance = L.map(container, { scrollWheelZoom: false, worldCopyJump: true }).setView(
      [-14.2, -51.9],
      4,
    );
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
      instance.remove();
    };
  }, []);
  // Fit only when the search results change, so choosing a pin preserves the customer's zoom.
  useEffect(() => {
    if (!map.current || !pins.length) return;
    map.current.fitBounds(L.latLngBounds(pins.map((p) => p.point)), {
      padding: [24, 24],
      maxZoom: 13,
      animate: false,
    });
  }, [pins]);
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    const layer = L.layerGroup().addTo(instance);
    for (const pin of pins) {
      const label = document.createElement('span');
      label.textContent = pin.label;
      const icon = L.divIcon({
        className: pin.id === selected ? 'instalei-pin is-selected' : 'instalei-pin',
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });
      L.marker(pin.point, { icon, title: pin.label, alt: pin.label, keyboard: true })
        .bindTooltip(label, { direction: 'top', offset: [0, -10] })
        .addTo(layer)
        .on('click', () => actions.current.onSelect?.(pin.id));
    }
    return () => {
      layer.remove();
    };
  }, [pins, selected]);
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
        instance.setView(point, 12, { animate: false });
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
      <button type="button" className="ux-link" disabled={locating} onClick={locate}>
        <LocateFixed size={16} />
        {locating ? 'Localizando…' : 'Usar minha localização'}
      </button>
      {locationStatus && <p role="status">{locationStatus}</p>}
      <div
        ref={node}
        className="service-area-canvas"
        aria-label={onPick ? 'Mapa da base de atendimento' : 'Mapa de técnicos'}
      />
    </div>
  );
}
