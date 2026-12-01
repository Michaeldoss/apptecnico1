import { supabase } from '@/integrations/supabase/client';

export type Role = 'cliente' | 'tecnico' | 'loja' | 'admin' | 'desconhecido';

export async function buscarTipoUsuario(_userId: string): Promise<{ role: Role }> {
  const { data, error } = await supabase.rpc('instalei_account_role');
  if (error) throw error;
  const roles: Role[] = ['cliente', 'tecnico', 'loja', 'admin'];
  return { role: roles.includes(data as Role) ? data as Role : 'desconhecido' };
}
