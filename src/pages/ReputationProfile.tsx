import { useParams } from 'react-router-dom';
import PublicLayout from '@/components/layout/PublicLayout';
import { SocialCard } from '@/components/reputation/Reputation';
import { validProductId } from '@/lib/marketplace';
export default function ReputationProfile(){
  const {role,id}=useParams();
  return <PublicLayout><div className={role==='tecnico' || role==='cliente'?'ts-page':'rep-page'}>{validProductId(id ?? null) && id && (role==='loja' || role==='tecnico' || role==='cliente')
    ? <SocialCard key={role+id} role={role} id={id}/>
    : <p>Perfil indisponível.</p>}</div></PublicLayout>;
}
