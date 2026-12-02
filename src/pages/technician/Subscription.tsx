import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

import React from 'react';
import TechnicianLayout from '@/components/layout/TechnicianLayout';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import SubscriptionPlans from '@/components/subscription/SubscriptionPlans';
import CurrentPlanStatus from '@/components/subscription/CurrentPlanStatus';
import CommissionSummary from '@/components/subscription/CommissionSummary';
import { useSubscription } from '@/hooks/useSubscription';

const TechnicianSubscription = () => {
  const availability=useQuery({queryKey:['subscription-checkout-available'],queryFn:async()=>{
    const {data,error}=await supabase.functions.invoke('pagamento-assinatura',{method:'GET'});
    if(error)throw error;
    return data?.disponivel===true;
  },staleTime:60000});
  const [tab, setTab] = React.useState('current');
  const { subscription, plans, loading, upgradePlan, checkLimit } = useSubscription();

  const handleUpgrade = async (planId: string, paymentMethod: string) => {
    console.log('Upgrade para plano:', planId, 'Método:', paymentMethod);
    
    // Mapear planId para o nome do plano esperado pelo upgradePlan
    const planMap: Record<string, string> = {
      'basic': 'basic',
      'professional': 'professional', 
      'corporate': 'premium'
    };
    
    const mappedPlan = planMap[planId] || planId;
    
    if (mappedPlan === 'basic' || mappedPlan === 'professional' || mappedPlan === 'premium') {
      if (!await upgradePlan(mappedPlan, paymentMethod)) throw new Error('Pagamento indisponível.');
    }
  };

  // Verificar se deve mostrar alerta de limite
  const shouldShowServiceCallAlert = () => {
    if (!subscription) return false;
    return subscription.planType === 'free' && !checkLimit('serviceCalls');
  };

  if (loading) {
    return (
      <TechnicianLayout title="Planos">
        <div className="flex items-center justify-center h-64">
          <div className="text-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-tech-primary mx-auto"></div>
            <p className="mt-2 text-gray-600">Carregando informações do plano...</p>
          </div>
        </div>
      </TechnicianLayout>
    );
  }

  return (
    <TechnicianLayout title="Planos" subtitle="Consulte seu plano atual, os limites de atendimento e as opções disponíveis.">
      <div>
        {/* Alerta de limite atingido */}
        {shouldShowServiceCallAlert() && (
          <div className="p-5 bg-gradient-to-r from-warning/10 via-warning/5 to-transparent border-l-4 border-warning rounded-xl mb-6 shadow-sm animate-fade-in">
            <div className="flex items-start gap-3">
              <div className="flex-shrink-0 mt-0.5">
                <span className="text-warning text-xl">⚠️</span>
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground mb-1">
                  Limite de chamados atingido
                </p>
                <p className="text-sm text-muted-foreground">
                  Você atingiu o limite de chamados do seu plano. Faça upgrade para continuar usando todos os recursos.
                </p>
              </div>
            </div>
          </div>
        )}

        <Tabs value={tab} onValueChange={setTab} className="w-full">
          <TabsList className="grid w-full grid-cols-2 bg-card border border-border p-1 rounded-xl shadow-sm">
            <TabsTrigger 
              value="current"
              className="rounded-lg font-medium transition-all data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md"
            >
              Meu plano
            </TabsTrigger>
            <TabsTrigger 
              value="plans"
              className="rounded-lg font-medium transition-all data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md"
            >
              Comparar planos
            </TabsTrigger>
          </TabsList>

          <TabsContent value="current" className="mt-8 space-y-6 animate-fade-in">
            {subscription && (
              <>
                <CurrentPlanStatus
                  planName={subscription.planName}
                  planType={subscription.planType}
                  expiresAt={subscription.expiresAt}
                  daysRemaining={subscription.daysRemaining}
                  limits={subscription.limits}
                  onUpgrade={() => setTab('plans')}
                />
                
                <CommissionSummary commissions={subscription.commissions} />
              </>
            )}
          </TabsContent>

          <TabsContent value="plans" className="mt-8 animate-fade-in">
            {availability.isError ? <button className="ux-link" onClick={()=>availability.refetch()}>Consultar disponibilidade do pagamento novamente</button> :
              availability.data === false ? <p className="ux-notice">A contratação de planos pagos está temporariamente indisponível. Você pode comparar as opções abaixo.</p> : null}
            <SubscriptionPlans
              available={availability.data === true}
              offers={plans}
              currentPlan={subscription?.planType === 'premium' ? 'corporate' : subscription?.planType}
              onUpgrade={handleUpgrade}
            />
          </TabsContent>
        </Tabs>
      </div>
    </TechnicianLayout>
  );
};

export default TechnicianSubscription;
