import Workspace from '@/components/layout/Workspace';
import { useAuth } from '@/context/AuthContext';
import { SocialCard } from '@/components/reputation/Reputation';

export default function CompanyReviews(){
  const {user}=useAuth();
  return <Workspace area="loja" title="Avaliações da loja" subtitle="Consulte as experiências dos compradores e responda aos comentários.">
    {user && <SocialCard role="loja" id={user.id}/>}
  </Workspace>;
}
