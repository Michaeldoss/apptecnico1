import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Toaster as NoticeToaster } from '@/components/ui/toaster';
import { Toaster } from '@/components/ui/sonner';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Workspace from '@/components/layout/Workspace';
import { ScrollToTop } from '@/components/ScrollToTop';

import ProtectedRoute from '@/components/auth/ProtectedRoute';
import { CartProvider } from '@/hooks/useCart';
const TestRunner = import.meta.env.DEV && React.lazy(() => import('@/pages/TestRunner'));

// Pages
import Index from '@/pages/Index';
const JobBoard = React.lazy(() => import('@/pages/opportunities/Board'));
const JobDetail = React.lazy(() => import('@/pages/opportunities/JobDetail'));
const MyApplications = React.lazy(() => import('@/pages/opportunities/Applications'));
const EmployerHome = React.lazy(() => import('@/pages/opportunities/Employer').then(m=>({default:m.EmployerHome})));
const EmployerEdit = React.lazy(() => import('@/pages/opportunities/Employer').then(m=>({default:m.EmployerEdit})));
const EmployerDetail = React.lazy(() => import('@/pages/opportunities/Employer').then(m=>({default:m.EmployerDetail})));
const NotFound = React.lazy(() => import('@/pages/NotFound'));
const UnifiedLogin = React.lazy(() => import('@/pages/UnifiedLogin'));
const UnifiedRegister = React.lazy(() => import('@/pages/UnifiedRegister'));
const GoogleAuthCallback = React.lazy(() => import('@/components/auth/GoogleAuthCallback'));

const PartnerPortal = React.lazy(() => import('@/pages/partners/PartnerPortal'));
const PartnerMarket = React.lazy(() => import('@/pages/partners/PartnerMarket'));
import TechnicianLayout from '@/components/layout/TechnicianLayout';
const MediationAccess = React.lazy(() => import('@/pages/payments/MediationAccess'));
const PixPilot = React.lazy(() => import('@/pages/payments/PixPilot'));
const FindTechnician = React.lazy(() => import('@/pages/FindTechnician'));
const EquipmentCenter = React.lazy(() => import('@/pages/EquipmentCenter'));
const PortalOverview = React.lazy(() => import('@/pages/PortalOverview'));
const AdminRecords = React.lazy(() => import('@/pages/admin/Records'));
const Maintenance=React.lazy(()=>import('@/pages/customer/Maintenance'));
const Worklist=React.lazy(()=>import('@/pages/technician/Worklist'));
const Stock=React.lazy(()=>import('@/pages/store/Stock'));
const AccountProfile=React.lazy(()=>import('@/pages/AccountProfile'));
const PortalSettings=React.lazy(()=>import('@/pages/PortalSettings'));
const OrderTracking=React.lazy(()=>import('@/pages/OrderTracking'));
const OrderAlerts=React.lazy(()=>import('@/pages/OrderAlerts'));
const OrderInbox=React.lazy(()=>import('@/pages/OrderInbox'));
const Contacts=React.lazy(()=>import('@/pages/technician/Contacts'));
const ReputationProfile = React.lazy(() => import('@/pages/ReputationProfile'));
const Comunidade = React.lazy(() => import('@/pages/Comunidade'));
const MarketSeller = React.lazy(() => import('@/pages/marketplace/MarketSeller'));
const MarketCompare = React.lazy(() => import('@/pages/marketplace/Compare'));
const MarketHome = React.lazy(() => import('@/pages/marketplace/MarketHome'));
const MarketProduct = React.lazy(() => import('@/pages/marketplace/MarketProduct'));
const MarketBasket = React.lazy(() => import('@/pages/marketplace/MarketBasket'));
const Catalog = React.lazy(() => import('@/pages/Catalog'));
const CategoryPage = React.lazy(() => import('@/pages/store/CategoryPage'));
const Services = React.lazy(() => import('@/pages/Services'));
const About = React.lazy(() => import('@/pages/About'));
const Contact = React.lazy(() => import('@/pages/Contact'));
const Support = React.lazy(() => import('@/pages/Support'));
const FAQ = React.lazy(() => import('@/pages/FAQ'));

// Customer pages
const CustomerSchedule = React.lazy(() => import('@/pages/customer/Schedule'));
const CustomerOrderCenter = React.lazy(() => import('@/pages/customer/OrderCenter'));
const CustomerServiceRequest = React.lazy(() => import('@/pages/customer/OrderCenter').then(module => ({ default: module.OrderRequest })));
const CustomerProfile = React.lazy(() => import('@/pages/customer/CustomerAccount'));
const CustomerWallet = React.lazy(() => import('@/pages/customer/Wallet'));

// Technician pages
const TechnicianServiceOrders = React.lazy(() => import('@/pages/technician/ServiceOrders'));
const TechnicianParts = React.lazy(() => import('@/pages/technician/Parts'));
const TechnicianPayments = React.lazy(() => import('@/pages/technician/Payments'));
const TechnicianSubscription = React.lazy(() => import('@/pages/technician/Subscription'));
const SimulationDemo = React.lazy(() => import('@/pages/technician/SimulationDemo'));

// Store pages
const AccountRecovery = React.lazy(() => import('@/pages/AccountRecovery'));
const Terms = React.lazy(() => import('@/pages/Terms'));
const Privacy = React.lazy(() => import('@/pages/Privacy'));
const ServiceCompany = React.lazy(() => import('@/pages/store/ServiceCompany'));
const CompanyProducts = React.lazy(() => import('@/pages/store/CompanyProducts'));
const CompanyOrders = React.lazy(() => import('@/pages/store/CompanyOrders'));
const CompanyFinancial = React.lazy(() => import('@/pages/store/CompanyFinancial'));
const CompanyReviews = React.lazy(() => import('@/pages/store/CompanyReviews'));
const StoreShipping = React.lazy(() => import('@/pages/store/StoreShipping'));
const ProductCreate = React.lazy(() => import('@/pages/store/ProductCreate'));

// Admin pages
const AdminRoles = React.lazy(() => import('@/pages/admin/Roles'));

function LegacyLogin() {
  const { search, hash, state } = useLocation();
  return <Navigate to={'/login' + search + hash} state={state} replace />;
}
function TechnicianTools(){return TestRunner ? <Workspace area="admin" title="Diagnóstico"><TestRunner/></Workspace> : null;}
const queryClient = new QueryClient();

function App() {
  return (
    <>
      <QueryClientProvider client={queryClient}>
        <CartProvider>
          <Router future={{v7_startTransition:true}}>
            <ScrollToTop />
            <div className="App">
            <React.Suspense fallback={<main className="journey-loading" role="status"><span/>Abrindo página…</main>}><Routes>
              <Route path="/oportunidades" element={<JobBoard/>}/>
              <Route path="/oportunidades/:id" element={<JobDetail/>}/>
              <Route path="/oportunidades/candidaturas" element={<ProtectedRoute><MyApplications/></ProtectedRoute>}/>
              <Route path="/oportunidades/empresa" element={<ProtectedRoute><EmployerHome/></ProtectedRoute>}/>
              <Route path="/oportunidades/empresa/nova" element={<ProtectedRoute><EmployerEdit create/></ProtectedRoute>}/>
              <Route path="/oportunidades/empresa/:id" element={<ProtectedRoute><EmployerDetail/></ProtectedRoute>}/>
              <Route path="/oportunidades/empresa/:id/editar" element={<ProtectedRoute><EmployerEdit/></ProtectedRoute>}/>
              {/* Public routes */}
              <Route path="/" element={<Index />} />
              <Route path="/login" element={<UnifiedLogin />} />
              <Route path="/forgot-password" element={<AccountRecovery key="request"/>} />
              <Route path="/reset-password" element={<AccountRecovery key="reset" reset/>} />
              <Route path="/terms" element={<Terms/>} /><Route path="/privacy" element={<Privacy/>} />
              <Route path="/auth/callback" element={<GoogleAuthCallback />} />
              <Route path="/register" element={<UnifiedRegister />} />
              {/* Legacy routes - redirecting to new unified system */}
              <Route path="/old-login" element={<LegacyLogin />} />
              <Route path="/old-register" element={<Navigate to="/register" replace />} />
              <Route path="/cliente/register" element={<UnifiedRegister role="client" />} />
              <Route path="/technician" element={<UnifiedRegister role="technician" />} />
              <Route path="/tecnico/register" element={<UnifiedRegister role="technician" />} />
              <Route path="/loja/register" element={<UnifiedRegister role="store" />} />
              <Route path="/find-technician" element={<FindTechnician />} />
              <Route path="/mediacao" element={<MediationAccess/>}/>
              <Route path="/pagamentos/teste-pix" element={<PixPilot />} />
              <Route path="/perfil/:role/:id" element={<ReputationProfile/>}/>
              <Route path="/encontrar-tecnico" element={<FindTechnician />} />
              <Route path="/lojas-parceiras" element={<PartnerMarket mode="directory" />} />
              <Route path="/lojas-parceiras/:shopId" element={<PartnerMarket mode="shop" />} />
              <Route path="/indicacao/:linkId" element={<PartnerMarket mode="referral" />} />
              <Route path="/store" element={<MarketHome/>} />
              <Route path="/catalogo-de-pecas" element={<Catalog mode="parts"/>} />
              <Route path="/store/product/:codigo" element={<Catalog mode="reference"/>} />
              <Route path="/cliente/comunidade" element={<ProtectedRoute userType="customer"><Comunidade area="cliente"/></ProtectedRoute>}/>
              <Route path="/tecnico/comunidade" element={<ProtectedRoute userType="technician"><Comunidade area="tecnico"/></ProtectedRoute>}/>
              <Route path="/loja/comunidade" element={<ProtectedRoute userType="company"><Comunidade area="loja"/></ProtectedRoute>}/>
              <Route path="/comunidade" element={<Comunidade/>} />
              <Route path="/marketplace" element={<MarketHome/>} />
              <Route path="/marketplace/comparar" element={<MarketCompare/>}/>
              <Route path="/marketplace/vender" element={<MarketSeller/>}/>
              <Route path="/marketplace/produto/:id" element={<MarketProduct/>}/>
              <Route path="/produto/:id" element={<MarketProduct/>}/>
              <Route path="/minhas-compras" element={<ProtectedRoute><CompanyOrders buyer /></ProtectedRoute>}/>
              <Route path="/carrinho" element={<MarketBasket/>}/>
              <Route path="/checkout" element={<MarketBasket review/>}/>
              <Route path="/store/register" element={<Navigate to="/loja/register" replace/>}/>
              <Route path="/store/category/:categorySlug" element={<CategoryPage />} />
              <Route path="/sell-equipment" element={<Navigate to="/marketplace?categoria=equipamento-usado" replace/>} />
              <Route path="/sell-equipment/create" element={<Catalog mode="publish"/>} />
              <Route path="/services" element={<Services />} />
              <Route path="/servicos" element={<Services />} />
              <Route path="/about" element={<About />} />
              <Route path="/contact" element={<Contact />} />
              <Route path="/support" element={<Support />} />
              <Route path="/faq" element={<FAQ />} />
              {import.meta.env.DEV && <Route path="/test-runner" element={<ProtectedRoute userType="admin"><TechnicianTools/></ProtectedRoute>}/>}
               
               {/* Store routes */}

               <Route path="/loja/dashboard" element={
                 <ProtectedRoute userType="company">
                   <PortalOverview area="loja"/>
                 </ProtectedRoute>
               } />
               <Route path="/loja/products" element={
                 <ProtectedRoute userType="company">
                   <CompanyProducts />
                 </ProtectedRoute>
               } />
               <Route path="/loja/products/create" element={
                 <ProtectedRoute userType="company">
                   <ProductCreate />
                 </ProtectedRoute>
               } />
               <Route path="/loja/assistencia" element={<ProtectedRoute userType="company"><ServiceCompany/></ProtectedRoute>}/>
               <Route path="/loja/frete" element={<ProtectedRoute userType="company"><StoreShipping/></ProtectedRoute>}/>
               <Route path="/loja/orders" element={
                 <ProtectedRoute userType="company">
                   <CompanyOrders />
                 </ProtectedRoute>
               } />
               <Route path="/loja/financeiro" element={
                 <ProtectedRoute userType="company">
                   <CompanyFinancial />
                 </ProtectedRoute>
               } />
               <Route path="/loja/financial" element={
                 <ProtectedRoute userType="company">
                   <CompanyFinancial />
                 </ProtectedRoute>
               } />
               <Route path="/loja/avaliacoes" element={
                 <ProtectedRoute userType="company">
                   <CompanyReviews />
                 </ProtectedRoute>
               } />
                <Route path="/loja/estoque" element={
                  <ProtectedRoute userType="company">
                    <Stock/>
                  </ProtectedRoute>
                } />
                 <Route path="/loja/afiliados" element={
                   <ProtectedRoute userType="company">
                     <PartnerPortal area="loja" />
                   </ProtectedRoute>
                 } />
                 <Route path="/loja/profile" element={
                   <ProtectedRoute userType="company">
                     <AccountProfile area="loja"/>
                  </ProtectedRoute>
                } />
                <Route path="/loja/configuracoes" element={
                  <ProtectedRoute userType="company">
                    <PortalSettings area="loja"/>
                  </ProtectedRoute>
                } />
                  <Route path="/store/profile" element={
                   <ProtectedRoute userType="company">
                     <AccountProfile area="loja"/>
                   </ProtectedRoute>
                 } />
               
               {/* Customer routes */}
              <Route path="/cliente/painel" element={
                <ProtectedRoute userType="customer">
                  <PortalOverview area="cliente"/>
                </ProtectedRoute>
              } />
              <Route path="/cliente/dashboard" element={
                <ProtectedRoute userType="customer">
                  <PortalOverview area="cliente"/>
                </ProtectedRoute>
              } />
               <Route path="/cliente/perfil" element={
                 <ProtectedRoute userType="customer">
                   <CustomerProfile/>
                 </ProtectedRoute>
               } />
                <Route path="/cliente/afiliados" element={
                  <ProtectedRoute userType="customer">
                    <PartnerPortal area="cliente" />
                  </ProtectedRoute>
                } />
              <Route path="/cliente/profile" element={
                <ProtectedRoute userType="customer">
                  <CustomerProfile/>
                </ProtectedRoute>
              } />
              <Route path="/cliente/avisos" element={<ProtectedRoute userType="customer"><OrderAlerts area="cliente"/></ProtectedRoute>}/>
              <Route path="/cliente/mensagens" element={<ProtectedRoute userType="customer"><OrderInbox area="cliente"/></ProtectedRoute>} />
              <Route path="/cliente/servicos" element={
                <ProtectedRoute userType="customer">
                  <CustomerOrderCenter view="list"/>
                </ProtectedRoute>
              } />
              <Route path="/cliente/services" element={
                <ProtectedRoute userType="customer">
                  <CustomerOrderCenter view="list"/>
                </ProtectedRoute>
              } />
              <Route path="/cliente/servicos/:id" element={
                <ProtectedRoute userType="customer">
                  <CustomerOrderCenter view="detail"/>
                </ProtectedRoute>
              } />
              <Route path="/cliente/services/:id" element={
                <ProtectedRoute userType="customer">
                  <CustomerOrderCenter view="detail"/>
                </ProtectedRoute>
              } />
              <Route path="/cliente/equipamentos" element={
                <ProtectedRoute userType="customer">
                  <EquipmentCenter area="cliente"/>
                </ProtectedRoute>
              } />
              <Route path="/cliente/equipment" element={
                <ProtectedRoute userType="customer">
                  <EquipmentCenter area="cliente"/>
                </ProtectedRoute>
              } />
              <Route path="/cliente/ordens" element={
                <ProtectedRoute userType="customer">
                  <CustomerOrderCenter view="orders"/>
                </ProtectedRoute>
              } />
              <Route path="/cliente/orders" element={
                <ProtectedRoute userType="customer">
                  <CustomerOrderCenter view="orders"/>
                </ProtectedRoute>
              } />
              <Route path="/cliente/pagamentos" element={
                <ProtectedRoute userType="customer">
                  <CustomerOrderCenter view="payments"/>
                </ProtectedRoute>
              } />
              <Route path="/cliente/payments" element={
                <ProtectedRoute userType="customer">
                  <CustomerOrderCenter view="payments"/>
                </ProtectedRoute>
              } />
              <Route path="/cliente/pagamentos/:id" element={
                <ProtectedRoute userType="customer">
                  <CustomerOrderCenter view="payment"/>
                </ProtectedRoute>
              } />
              <Route path="/cliente/payments/:id" element={
                <ProtectedRoute userType="customer">
                  <CustomerOrderCenter view="payment"/>
                </ProtectedRoute>
              } />
              <Route path="/cliente/rastreamento" element={
                <ProtectedRoute userType="customer">
                  <OrderTracking role="cliente"/>
                </ProtectedRoute>
              } />
              <Route path="/cliente/tracking" element={
                <ProtectedRoute userType="customer">
                  <OrderTracking role="cliente"/>
                </ProtectedRoute>
              } />
              <Route path="/cliente/clientes" element={
                <ProtectedRoute userType="customer">
                  <Maintenance mode="history"/>
                </ProtectedRoute>
              } />
              <Route path="/cliente/agenda" element={
                <ProtectedRoute userType="customer">
                  <CustomerSchedule />
                </ProtectedRoute>
              } />
              <Route path="/cliente/schedule" element={
                <ProtectedRoute userType="customer">
                  <CustomerSchedule />
                </ProtectedRoute>
              } />
              <Route path="/cliente/solicitar-servico" element={
                <ProtectedRoute userType="customer">
                  <CustomerServiceRequest />
                </ProtectedRoute>
              } />
              <Route path="/cliente/emergencia" element={
                <ProtectedRoute userType="customer">
                  <Maintenance mode="urgent"/>
                </ProtectedRoute>
              } />
              <Route path="/cliente/manutencao-preventiva" element={
                <ProtectedRoute userType="customer">
                  <Maintenance mode="preventive"/>
                </ProtectedRoute>
              } />
              <Route path="/cliente/relatorios" element={
                <ProtectedRoute userType="customer">
                  <Maintenance mode="reports"/>
                </ProtectedRoute>
              } />
              <Route path="/cliente/carteira" element={
                <ProtectedRoute userType="customer">
                  <CustomerWallet />
                </ProtectedRoute>
              } />

              {/* Technician routes */}
              <Route path="/tecnico/painel" element={
                <ProtectedRoute userType="technician">
                  <PortalOverview area="tecnico"/>
                </ProtectedRoute>
              } />
              <Route path="/tecnico/dashboard" element={
                <ProtectedRoute userType="technician">
                  <PortalOverview area="tecnico"/>
                </ProtectedRoute>
              } />
              <Route path="/tecnico/perfil" element={
                <ProtectedRoute userType="technician">
                  <AccountProfile area="tecnico"/>
                </ProtectedRoute>
              } />
              <Route path="/tecnico/profile" element={
                <ProtectedRoute userType="technician">
                  <AccountProfile area="tecnico"/>
                </ProtectedRoute>
              } />
              <Route path="/tecnico/rastreamento" element={<ProtectedRoute userType="technician"><OrderTracking role="tecnico"/></ProtectedRoute>}/>
              <Route path="/tecnico/servicos" element={
                <ProtectedRoute userType="technician">
                  <Worklist/>
                </ProtectedRoute>
              } />
              <Route path="/tecnico/ordens-servico" element={
                <ProtectedRoute userType="technician">
                  <TechnicianServiceOrders />
                </ProtectedRoute>
              } />
              <Route path="/tecnico/service-orders" element={
                <ProtectedRoute userType="technician">
                  <TechnicianServiceOrders />
                </ProtectedRoute>
              } />
              <Route path="/tecnico/avisos" element={<ProtectedRoute userType="technician"><OrderAlerts area="tecnico"/></ProtectedRoute>}/>
              <Route path="/tecnico/mensagens" element={
                <ProtectedRoute userType="technician">
                  <OrderInbox area="tecnico"/>
                </ProtectedRoute>
              } />
              <Route path="/tecnico/chat" element={
                <ProtectedRoute userType="technician">
                  <OrderInbox area="tecnico"/>
                </ProtectedRoute>
              } />
              <Route path="/tecnico/pecas" element={
                <ProtectedRoute userType="technician">
                  <TechnicianParts />
                </ProtectedRoute>
              } />
              <Route path="/tecnico/parts" element={
                <ProtectedRoute userType="technician">
                  <TechnicianParts />
                </ProtectedRoute>
              } />
              <Route path="/tecnico/pagamentos" element={
                <ProtectedRoute userType="technician">
                  <TechnicianPayments />
                </ProtectedRoute>
              } />
              <Route path="/tecnico/payments" element={
                <ProtectedRoute userType="technician">
                  <TechnicianPayments />
                </ProtectedRoute>
              } />
              <Route path="/tecnico/planos" element={
                <ProtectedRoute userType="technician">
                  <TechnicianSubscription />
                </ProtectedRoute>
              } />
              <Route path="/tecnico/subscription" element={
                <ProtectedRoute userType="technician">
                  <TechnicianSubscription />
                </ProtectedRoute>
              } />
              <Route path="/tecnico/agenda" element={
                <ProtectedRoute userType="technician">
                  <Worklist schedule/>
                </ProtectedRoute>
              } />
              <Route path="/tecnico/simulacao" element={
                <ProtectedRoute userType="technician">
                  <SimulationDemo />
                </ProtectedRoute>
              } />
              <Route path="/tecnico/schedule" element={
                <ProtectedRoute userType="technician">
                  <Worklist schedule/>
                </ProtectedRoute>
              } />
              <Route path="/tecnico/clientes" element={
                <ProtectedRoute userType="technician">
                  <Contacts/>
                </ProtectedRoute>
              } />
              <Route path="/tecnico/customers" element={
                <ProtectedRoute userType="technician">
                  <Contacts/>
                </ProtectedRoute>
              } />
              <Route path="/tecnico/equipamentos" element={
                <ProtectedRoute userType="technician">
                  <EquipmentCenter area="tecnico"/>
                </ProtectedRoute>
              } />
              <Route path="/tecnico/equipment" element={
                <ProtectedRoute userType="technician">
                  <EquipmentCenter area="tecnico"/>
                </ProtectedRoute>
              } />
              <Route path="/tecnico/configuracoes" element={
                <ProtectedRoute userType="technician">
                  <PortalSettings area="tecnico"/>
                </ProtectedRoute>
              } />
               <Route path="/tecnico/settings" element={
                 <ProtectedRoute userType="technician">
                   <PortalSettings area="tecnico"/>
                 </ProtectedRoute>
               } />
               <Route path="/tecnico/afiliados" element={
                 <ProtectedRoute userType="technician">
                   <PartnerPortal area="tecnico" />
                 </ProtectedRoute>
               } />

              {/* Admin routes */}
              <Route path="/admin/painel" element={
                <ProtectedRoute userType="admin">
                  <PortalOverview area="admin"/>
                </ProtectedRoute>
              } />
              <Route path="/admin/dashboard" element={
                <ProtectedRoute userType="admin">
                  <PortalOverview area="admin"/>
                </ProtectedRoute>
              } />
              <Route path="/admin/usuarios" element={
                <ProtectedRoute userType="admin">
                  <AdminRecords view="users"/>
                </ProtectedRoute>
              } />
              <Route path="/admin/users" element={
                <ProtectedRoute userType="admin">
                  <AdminRecords view="users"/>
                </ProtectedRoute>
              } />
              <Route path="/admin/payments" element={
                <ProtectedRoute userType="admin">
                  <AdminRecords view="payments"/>
                </ProtectedRoute>
              } />
              <Route path="/admin/services" element={
                <ProtectedRoute userType="admin">
                  <AdminRecords view="services"/>
                </ProtectedRoute>
              } />
              <Route path="/admin/reports" element={
                <ProtectedRoute userType="admin">
                  <AdminRecords view="reports"/>
                </ProtectedRoute>
              } />
              <Route path="/admin/roles" element={
                <ProtectedRoute userType="admin">
                  <AdminRoles />
                </ProtectedRoute>
              } />
              <Route path="/admin/configuracoes" element={
                <ProtectedRoute userType="admin">
                  <PortalSettings area="admin"/>
                </ProtectedRoute>
              } />
              <Route path="/admin/settings" element={
                <ProtectedRoute userType="admin">
                  <PortalSettings area="admin"/>
                </ProtectedRoute>
              } />

              {/* 404 route */}
              <Route path="*" element={<NotFound />} />
            </Routes></React.Suspense>
          </div>
          <Toaster /><NoticeToaster/>
        </Router>
      </CartProvider>
    </QueryClientProvider>
    </>
  );
}

export default App;
