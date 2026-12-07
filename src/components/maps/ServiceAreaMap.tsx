import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { MapViewport } from '@/lib/directory-visit';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed } from 'lucide-react';
import { distanceKm, servicePoint, type MapArea, type ServicePoint, type ServicePin, type MapOrigin } from '@/lib/service-location';

type Props = {
  pins: ServicePin[];
  startingView?: MapViewport;
  onViewportChange?: (viewport:MapViewport)=>void;
  compact?: boolean;
  mapControl?: ReactNode;
  selected?: string;
  onSelect?: (id: string) => void;
  onArea?: (area: MapArea) => void;
  viewKey?: string;
  reference?: MapOrigin;
  framePending?: boolean;
  onOrigin?: (point: ServicePoint, device: boolean) => void;
  onPick?: (point: ServicePoint) => void;
};
export default function ServiceAreaMap({ pins, selected, onSelect, onArea, onPick, viewKey, onOrigin, reference, framePending=false, startingView, onViewportChange, compact=false, mapControl }: Props) {
  const node = useRef<HTMLDivElement>(null);
  const restoreView = useRef(startingView);
  const restoredPin = useRef(startingView ? selected : undefined);
  const framedSearch = useRef<string>();
  const originMarker = useRef<L.CircleMarker | null>(null);
  const map = useRef<L.Map | null>(null);
  const markers = useRef(new Map<string, {marker: L.Marker; label: HTMLSpanElement}>());
  const actions = useRef({ onSelect, onArea, onPick, onViewportChange });
  const [locationStatus, setLocationStatus] = useState('');
  const [locating, setLocating] = useState(false);
  useEffect(() => {
    actions.current = { onSelect, onArea, onPick, onViewportChange };
  }, [onSelect, onArea, onPick, onViewportChange]);
  useEffect(() => {
    const container = node.current;
    if (!container) return;
    const instance = L.map(container, { scrollWheelZoom: false, worldCopyJump: true, zoomControl: false }).setView(
      restoreView.current?.center ?? [-14.2, -51.9],
      restoreView.current?.zoom ?? 4,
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
    function recordViewport() {
      const {lat,lng} = instance.getCenter().wrap();
      actions.current.onViewportChange?.({center:[lat,lng],zoom:instance.getZoom()});
    }
    instance.on('moveend', recordViewport);
    // The wheel scrolls the page until the visitor focuses the map.
    if (compact) {
      container.addEventListener('focusin', enableWheel);
      container.addEventListener('focusout', disableWheel);
    }
    function enableWheel() { instance.scrollWheelZoom.enable(); }
    function disableWheel(event: FocusEvent) {
      if (!container.contains(event.relatedTarget as Node | null)) instance.scrollWheelZoom.disable();
    }
    instance.on('click', (event: L.LeafletMouseEvent) => {
      const ll = event.latlng.wrap();
      const point = servicePoint(Number(ll.lat.toFixed(5)), Number(ll.lng.toFixed(5)));
      if (point) actions.current.onPick?.(point);
    });
    const observer = new ResizeObserver(() => instance.invalidateSize());
    observer.observe(container);
    reportArea();
    return () => {
      container.removeEventListener('focusin', enableWheel);
      container.removeEventListener('focusout', disableWheel);
      observer.disconnect();
      map.current = null;
      framedSearch.current = undefined;
      originMarker.current = null;
      markers.current.clear();
      instance.remove();
    };
  }, []);
  const refLat = reference?.point[0], refLng = reference?.point[1], refLabel = reference?.label;
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    originMarker.current?.remove();
    if (refLat == null || refLng == null) return;
    const caption = document.createElement('span');
    caption.textContent = refLabel ?? 'Referência da busca';
    originMarker.current = L.circleMarker([refLat, refLng], {
      radius: 8, color: '#07594c', fillColor: '#82e2cb', fillOpacity: 1, weight: 3,
    }).addTo(instance).bindTooltip(caption);
  }, [refLat, refLng, refLabel]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || framePending) return;
    const frame = viewKey === undefined ? undefined : JSON.stringify([viewKey,refLat,refLng,pins.length > 0]);
    if (frame !== undefined && framedSearch.current === frame) return;
    if (restoreView.current) {
      const saved = restoreView.current;
      restoreView.current=undefined;
      instance.setView(saved.center,saved.zoom,{animate:false});
      framedSearch.current=frame;
      return;
    }
    if (refLat != null && refLng != null) {
      const from: ServicePoint = [refLat, refLng];
      const nearby = pins.map(pin => ({point:pin.point, km:distanceKm(from,pin.point)}))
        .filter(pin => pin.km <= 150).sort((a,b) => a.km-b.km).slice(0,3);
      if (nearby.length) {
        instance.fitBounds(L.latLngBounds([from,...nearby.map(pin => pin.point)]),{padding:[34,34],maxZoom:12,animate:false});
      } else instance.setView(from,11,{animate:false});
    } else if (pins.length) {
      instance.fitBounds(L.latLngBounds(pins.map(p=>p.point)),{padding:[24,24],maxZoom:13,animate:false});
    } else if (viewKey !== undefined) {
      instance.setView([-14.2,-51.9],4,{animate:false});
    }
    framedSearch.current=frame;
  }, [pins,viewKey,refLat,refLng,framePending]);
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
  useEffect(() => {
    if (restoredPin.current === selected && selected) {
      restoredPin.current=undefined;
      return;
    }
    if (!selected) return;
    const marker = markers.current.get(selected)?.marker;
    if (marker && map.current) {
      map.current.panInside(marker.getLatLng(), {padding:[32,32], animate:false});
      marker.openTooltip();
    }
  }, [selected]);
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
        if (onOrigin) onOrigin(point, true);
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
      <button type="button" title="Usar minha localização" aria-label={locating ? 'Localizando…' : 'Usar minha localização'} className="ux-link map-locate" disabled={locating} onClick={locate}>
        <LocateFixed size={16} />
        <span>{locating ? 'Localizando…' : 'Usar minha localização'}</span>
      </button>
      {onOrigin && <button type="button" className="ux-link" onClick={() => {
        const center = map.current?.getCenter().wrap();
        if (center) { setLocationStatus(''); onOrigin([center.lat, center.lng], false); }
      }}>{compact ? 'Buscar nesta área' : 'Buscar a partir do centro do mapa'}</button>}
      </div>
      {mapControl}
      <div
        ref={node}
        className="service-area-canvas"
        aria-label={onPick ? 'Mapa da base de atendimento' : 'Mapa de técnicos'}
      />
      {locationStatus && <p role="status" className="map-location-status">{locationStatus}</p>}
    </div>
  );
}
