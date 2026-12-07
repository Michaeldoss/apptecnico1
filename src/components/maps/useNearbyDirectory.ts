import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { cityCandidates, nearbyTechnicians, parseCityRegion, type MapOrigin } from '@/lib/service-location';
import type { loadOrderTechnicians } from '@/components/service-orders/OrderTechnician';

type Directory = Awaited<ReturnType<typeof loadOrderTechnicians>>;

export function useNearbyDirectory(technicians: Directory, cityInput: string, stateInput: string, initialOrigin?: MapOrigin) {
  const { city, state } = parseCityRegion(cityInput, stateInput);
  const key = city + '/' + state;
  const [chosen, setChosen] = useState<{key:string; origin:MapOrigin}>(() => initialOrigin && {key,origin:initialOrigin});
  const lookup = useQuery({
    queryKey: ['municipal-centres-br'],
    queryFn: async () => (await import('@/lib/municipal-map-data')).default,
    staleTime: Infinity,
  });
  const candidates = cityCandidates(lookup.data ?? {}, city, state);
  const match = candidates.length === 1 ? candidates[0] : undefined;
  const origin: MapOrigin | undefined = chosen?.key === key ? chosen.origin
    : match && {point:match.point, label:city + ' / ' + match.state, kind:'city'};
  const rows = nearbyTechnicians(technicians,lookup.data ?? {},origin);
  function chooseOrigin(origin:MapOrigin) { setChosen({key,origin}); }
  return {lookup, city, candidates, origin, rows, chooseOrigin};
}
