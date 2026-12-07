import { covers, stateAt, municipalityAt, municipalFile, type MunicipalBorders, type Destination, type StateBorders } from '@/lib/service-coverage';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { cityCandidates, nearbyTechnicians, parseCityRegion, type MapOrigin } from '@/lib/service-location';
import type { loadOrderTechnicians } from '@/components/service-orders/OrderTechnician';

type Directory = Awaited<ReturnType<typeof loadOrderTechnicians>>;

export function useNearbyDirectory(technicians: Directory, cityInput: string, stateInput: string, initialOrigin?: MapOrigin, confirmedPoint?: MapOrigin) {
  const { city, state } = parseCityRegion(cityInput, stateInput);
  const key = city + '/' + state;
  const [chosen, setChosen] = useState<{key:string; origin:MapOrigin}>(() => initialOrigin && {key,origin:initialOrigin});
  const lookup = useQuery({
    queryKey: ['municipal-centres-br'],
    queryFn: async () => (await import('@/lib/municipal-map-data')).default,
    staleTime: Infinity,
  });
  const candidates = useMemo(() => cityCandidates(lookup.data ?? {}, city, state),[lookup.data,city,state]);
  const match = candidates.length === 1 ? candidates[0] : undefined;
  const origin = useMemo<MapOrigin | undefined>(() => confirmedPoint ?? (chosen?.key === key ? chosen.origin
    : match && {point:match.point, label:city + ' / ' + match.state, kind:'city'}),[confirmedPoint,chosen,key,match,city]);
  const byPoint=!!origin && origin.kind!=='city';
  const borders=useQuery({
    queryKey:['brazil-state-borders'],enabled:byPoint,staleTime:Infinity,
    queryFn:async()=>{
      const response=await fetch('/mapa/limites-estaduais.json');
      if(!response.ok) throw new Error('Falha ao localizar estado');
      return await response.json() as StateBorders;
    },
  });
  const pointState=useMemo(()=>byPoint && borders.data ? stateAt(origin.point,borders.data) : undefined,[byPoint,borders.data,origin]);
  const municipalities=useQuery({
    queryKey:['municipal-boundaries',pointState],enabled:!!pointState,staleTime:Infinity,retry:1,
    queryFn:async({signal})=>{
      const response=await fetch('https://raw.githubusercontent.com/tbrugz/geodata-br/56dca53e56a8082a2d388c9b7f0464c708f6e5d9/geojson/'+'geojs-'+municipalFile[pointState]+'-mun.json',{signal,referrerPolicy:'no-referrer'});
      if(!response.ok) throw new Error('Falha ao localizar município');
      return await response.json() as MunicipalBorders;
    },
  });
  const destination=useMemo<Destination | undefined>(()=>{
    if(byPoint) return {point:origin.point,state:pointState,city:municipalities.data && municipalityAt(origin.point,municipalities.data)};
    if(city) return match ? {city,state:match.state,point:match.point} : {};
    return state ? {state:lookup.data?.[state]?state:undefined} : undefined;
  },[byPoint,origin,pointState,municipalities.data,city,match,state,lookup.data]);
  const rows = useMemo(() => nearbyTechnicians(technicians.filter(t=>covers(t,destination)),lookup.data ?? {},origin),
    [technicians,lookup.data,origin,destination]);
  function chooseOrigin(origin:MapOrigin) { setChosen({key,origin}); }
  return {lookup, city, candidates, origin, rows, chooseOrigin, destination, byPoint, borders, municipalities};
}
