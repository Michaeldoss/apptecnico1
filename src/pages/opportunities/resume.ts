import { supabase } from '@/integrations/supabase/client';

export const resumes = supabase.storage.from('curriculos-vagas');

export async function validateResume(file: File) {
  if (file.size > 5 * 1024 * 1024 || (await file.slice(0, 5).text()) !== '%PDF-') {
    throw new Error('Escolha um PDF de até 5 MB.');
  }
}

export async function uploadResume(id: string, file: File) {
  const { error } = await resumes.upload(id + '/curriculo.pdf', file, { contentType: 'application/pdf' });
  if (error) throw error;
}
