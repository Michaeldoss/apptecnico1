import CustomerDesk from './customer/CustomerDesk';
import TechnicianDesk from './technician/TechnicianDesk';
import SellerOverview from './store/SellerOverview';
import { SalesActivity, ServiceActivity } from './PortalActivity';
import PortalNextSteps from './PortalNextSteps';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { myVerification, stages } from '@/components/verification/model';
import { ArrowUpRight } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import Workspace from '@/components/layout/Workspace';
import { areas, navigationTone, type Area } from '@/components/layout/navigation';
import { supabase } from '@/integrations/supabase/client';

const priorities: Record<Area, string[]> = {
  cliente: ['/cliente/solicitar-servico', '/cliente/equipamentos', '/cliente/agenda'],
  tecnico: ['/tecnico/servicos', '/tecnico/mensagens', '/tecnico/agenda'],
  loja: ['/loja/products/create', '/loja/products', '/loja/estoque'],
  admin: ['/admin/usuarios', '/admin/services', '/admin/reports'],
};
const actionPhoto: Record<Area, string> = {
  loja: '/marca/pecas.webp', cliente: '/fotografia/manutencao.webp',
  tecnico: '/fotografia/tecnico-720.webp', admin: '/fotografia/bancada.webp',
};
export default function PortalOverview({ area }: { area: Area }) {
  const { user } = useAuth();
  const verification = useQuery({
    queryKey: ['identity-verification',user?.id], queryFn: myVerification,
    enabled: !!user && area !== 'admin', retry: false,
  });
  const sheet = verification.data?.ficha;
  const config = areas[area];
  const all = config.groups.flatMap((g) => g.items);
  const overview = useQuery({
    queryKey: ['portal-overview', area, user?.id],
    enabled: !!user,
    queryFn: async () => {
      const database = supabase,
        who = user!.id;
      const entries =
        area === 'loja'
          ? ([
              [
                'Produtos cadastrados',
                database.from('produtos').select('id', { count: 'exact', head: true }).eq('loja_id', who),
                '/loja/products',
              ],
              [
                'Anúncios ativos',
                database
                  .from('produtos')
                  .select('id', { count: 'exact', head: true })
                  .eq('loja_id', who)
                  .eq('ativo', true),
                '/loja/products',
              ],
            ] as const)
          : area === 'admin'
            ? ([
                [
                  'Contas',
                  database.from('usuarios').select('id', { count: 'exact', head: true }),
                  '/admin/usuarios',
                ],
                [
                  'Ordens de serviço',
                  database.from('ordens_servico').select('id', { count: 'exact', head: true }),
                  '/admin/services',
                ],
                [
                  'Transações',
                  database.from('transacoes').select('id', { count: 'exact', head: true }),
                  '/admin/payments',
                ],
              ] as const)
            : ([
                [
                  'Ordens de serviço',
                  database
                    .from('ordens_servico')
                    .select('id', { count: 'exact', head: true })
                    .eq(area === 'cliente' ? 'cliente_id' : 'tecnico_id', who),
                  area === 'cliente' ? '/cliente/ordens' : '/tecnico/ordens-servico',
                ],
                [
                  'Equipamentos cadastrados',
                  database
                    .from('portal_equipamentos')
                    .select('id', { count: 'exact', head: true })
                    .eq('owner_id', who),
                  '/' + area + '/equipamentos',
                ],
              ] as const);
      return Promise.all(
        entries.map(async ([label, request, to]) => {
          const { error, count } = await request;
          return { label, count: error ? null : count, to };
        }),
      );
    },
  });
  return (
    <Workspace
      area={area}
      title={config.label}
      subtitle={
        {
          cliente: 'Abra um pedido, acompanhe o atendimento e consulte suas máquinas.',
          tecnico: 'Organize as visitas e as ordens de serviço da sua oficina.',
          loja: 'Acompanhe pedidos, organize o estoque e publique produtos.',
          admin: 'Consulte as contas, os atendimentos e as transações da plataforma.',
        }[area]
      }
    >
      {area==="cliente" && <CustomerDesk/>}
      {area==="tecnico" && <TechnicianDesk/>}
      {area==='loja' ? <><SellerOverview/><SalesActivity/></> : area!=='admin' && <ServiceActivity area={area}/>}
      <section className="ux-overview">
        <h2>Ações principais</h2>
        <div className="ux-operations portal-actions">
          {priorities[area].map((url, index) => {
            const page = all.find((i) => i.to === url)!;
            return (
              <Link to={url} key={url} data-ink={navigationTone(page.icon)} className={index === 0 ? "portal-featured-action" : undefined}>
                {index === 0 && <img src={actionPhoto[area]} alt="" loading="lazy" />}
                <page.icon size={24} />
                <strong>{page.label}</strong>
                <ArrowUpRight size={17} />
              </Link>
            );
          })}
        </div>
      </section>
      <section className="ux-overview">
        <h2>Resumo {area === 'admin' ? 'da plataforma' : 'da conta'}</h2>
        {overview.isLoading ? (
          <p role="status">Consultando…</p>
        ) : (
          <div className="ux-counts">
            {overview.data?.map((s) => (
              <Link key={s.to + s.label} to={s.to}>
                <span>{s.label}</span>
                <strong>{s.count ?? 'Indisponível'}</strong>
              </Link>
            ))}
          </div>
        )}
      </section>
      {area!=='admin' && verification.data && sheet?.estado!=='aprovado' && <section className="ux-overview pa-identity">
        <h2>Verificação do cadastro</h2>
        <p>{sheet ? stages[sheet.estado] : 'Envie os documentos que comprovam sua identidade.'}</p>
        <Link className="ux-link" to={(area==='loja'?'/loja/profile':'/'+area+'/perfil')+'#identidade'}>Abrir identidade e documentos</Link>
      </section>}
      {user && area!=='admin' && <PortalNextSteps area={area} id={user.id}
        equipmentCount={overview.data?.find(s=>s.to==='/cliente/equipamentos')?.count}
        activeProducts={overview.data?.find(s=>s.label==='Anúncios ativos')?.count}
        productCount={overview.data?.find(s=>s.label==='Produtos cadastrados')?.count}/>}
    </Workspace>
  );
}
