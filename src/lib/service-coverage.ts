import { cityKey, distanceKm, parseCityRegion, servicePoint, type ServicePoint } from './service-location.ts';

export type Coverage = {
  cobertura_modo: 'cidade' | 'estados' | 'brasil' | 'raio';
  cobertura_estados: string[];
  cobertura_raio_km: number | null;
  deslocamento_modo: 'orcamento' | 'gratis' | 'raio';
  deslocamento_gratis_km: number | null;
};
export type CoverageTech = Partial<Coverage> & {
  cidade: string | null; estado: string | null; latitude: number | null; longitude: number | null;
};
export type Destination = { city?:string; state?:string; point?:ServicePoint };
export function covers(tech:CoverageTech, destination?:Destination) {
  if (!destination) return true; // Browsing the directory without a destination.
  const {city,state,point} = destination;
  if (!state) return false;
  switch (tech.cobertura_modo) {
    case 'brasil': return true;
    case 'estados': return tech.cobertura_estados?.includes(state) === true;
    case 'raio': {
      const base = servicePoint(tech.latitude,tech.longitude);
      return !!base && !!point && !!tech.cobertura_raio_km && distanceKm(base,point) <= tech.cobertura_raio_km;
    }
    default: return !!city && cityKey(tech.cidade ?? '') === cityKey(city) && tech.estado?.trim().toUpperCase() === state;
  }
}
export function coverageText(t:Partial<Coverage>) {
  switch(t.cobertura_modo) {
    case 'brasil': return 'Atende todo o Brasil';
    case 'estados': return 'Atende ' + (t.cobertura_estados ?? []).join(', ');
    case 'raio': return 'Atende até ' + t.cobertura_raio_km + ' km da base';
    case 'cidade': return 'Atende a cidade da base';
    default: return 'Cidade da base · cobertura a confirmar';
  }
}
export function travelText(t:CoverageTech, destination?:Destination) {
  if (t.deslocamento_modo === 'gratis') return 'Deslocamento gratuito na área atendida';
  if (t.deslocamento_modo === 'raio' && t.deslocamento_gratis_km) {
    const base = servicePoint(t.latitude,t.longitude);
    if (base && destination?.point) {
      return distanceKm(base,destination.point) <= t.deslocamento_gratis_km
        ? 'Deslocamento gratuito no ponto consultado' : 'Deslocamento sob orçamento neste ponto';
    }
    return 'Deslocamento gratuito até ' + t.deslocamento_gratis_km + ' km da base';
  }
  return 'Deslocamento sob orçamento';
}
// Address autofill appends the municipality as the last comma-separated address component.
export function orderCity(address:string) {
  const parts=address.trim().split(/,\s*/);
  if (parts.length>1 && /^[a-z]{2}$/i.test(parts.at(-1))) return parseCityRegion(parts.slice(-2).join('/'));
  return parseCityRegion(parts.at(-1) ?? '');
}

type Ring = [number,number][];
export type StateBorders = Record<string,Ring[][]>;
function insideRing([latitude,longitude]:ServicePoint, ring:Ring) {
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const [x,y]=ring[i], [prevX,prevY]=ring[j];
    if ((y>latitude)!==(prevY>latitude) && longitude<(prevX-x)*(latitude-y)/(prevY-y)+x) inside=!inside;
  }
  return inside;
}
export function stateAt(point:ServicePoint, borders:StateBorders) {
  for (const [uf,polygons] of Object.entries(borders)) {
    if(polygons.some(([outline,...holes])=>insideRing(point,outline) && !holes.some(h=>insideRing(point,h)))) return uf;
  }
  return undefined;
}

export function orderMapOrigin(address:string) {
  const match=address.match(/(?:^|, )Ponto escolhido no mapa \((-?[\d.]+) \/ (-?[\d.]+)\)(?:,|$)/);
  const point=match && servicePoint(match[1],match[2]);
  return point ? {kind:'map' as const,point,label:'Local da visita'} : undefined;
}

export const municipalFile:Record<string,number>={
  RO:11,AC:12,AM:13,RR:14,PA:15,AP:16,TO:17,MA:21,PI:22,CE:23,RN:24,PB:25,PE:26,AL:27,SE:28,BA:29,
  MG:31,ES:32,RJ:33,SP:35,PR:41,SC:42,RS:43,MS:50,MT:51,GO:52,DF:53,
};
export type MunicipalBorders={features:{
  properties:{name:string};
  geometry:{type:'Polygon';coordinates:Ring[]} | {type:'MultiPolygon';coordinates:Ring[][]};
}[]};
export function municipalityAt(point:ServicePoint, borders:MunicipalBorders) {
  return borders.features.find(({geometry})=>{
    const polygons=geometry.type==='Polygon' ? [geometry.coordinates] : geometry.coordinates;
    return polygons.some(([outline,...holes])=>insideRing(point,outline) && !holes.some(h=>insideRing(point,h)));
  })?.properties.name;
}
