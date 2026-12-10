import { createContext } from 'react';
import type { MapOrigin } from '@/lib/service-location';

type DirectoryProfileContext = { search: URLSearchParams; serviceOrigin?: MapOrigin };
export const DirectoryProfileContext = createContext<DirectoryProfileContext | undefined>(undefined);

export function directoryProfileTarget(id: string, directory?: DirectoryProfileContext, reviews = false) {
  const query = new URLSearchParams(directory?.search);
  if (reviews) query.set('aba', 'avaliacoes');
  return {
    to: { pathname: '/perfil/tecnico/' + id, search: query.toString() },
    state: directory ? {fromDirectory:true,serviceOrigin:directory.serviceOrigin} : undefined,
  };
}
