import {
  Activity,
  BadgeCheck,
  Bell,
  BookOpen,
  BriefcaseBusiness,
  Boxes,
  CalendarDays,
  ChartColumn,
  CircleHelp,
  ClipboardList,
  Compass,
  CreditCard,
  FileText,
  Handshake,
  Headphones,
  HeartPulse,
  House,
  Info,
  Layers,
  MapPin,
  MessageSquare,
  Package,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  UserRound,
  Truck,
  UsersRound,
  Wallet,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

export type Area = 'cliente' | 'tecnico' | 'loja' | 'admin';
export type Destination = { label: string; to: string; icon: LucideIcon; aliases?: string[] };
const iconTones = new Map<LucideIcon, string>([
  [BriefcaseBusiness,'cyan'], [Bell,'amber'], [CalendarDays,'amber'], [MapPin,'cyan'], [Truck,'cyan'],
  [MessageSquare,'cyan'], [Wallet,'green'], [CreditCard,'green'], [ChartColumn,'green'],
  [Wrench,'blue'], [ClipboardList,'blue'], [FileText,'blue'], [HeartPulse,'cyan'],
  [Boxes,'clay'], [Package,'clay'], [ShoppingBag,'clay'], [Store,'plum'],
  [Handshake,'plum'], [UsersRound,'plum'], [UserRound,'plum'], [BookOpen,'plum'],
  [BadgeCheck,'amber'], [Activity,'rose'],
]);
export const navigationTone = (icon: LucideIcon) => iconTones.get(icon) ?? 'portal';
export type MenuGroup = { label: string; items: Destination[] };
const item = (label: string, to: string, icon: LucideIcon, ...aliases: string[]): Destination => ({
  label,
  to,
  icon,
  aliases,
});

export const publicMenu: MenuGroup[] = [
  {
    label: 'Assistência',
    items: [
      item('Encontrar técnico', '/encontrar-tecnico', Search, '/find-technician'),
      item('Tipos de serviço', '/servicos', Wrench, '/services'),
      item('Abrir chamado', '/cliente/solicitar-servico', ClipboardList),
      item('Acompanhar chamado', '/cliente/servicos', CalendarDays),
    ],
  },
  { label: 'Comunidade', items: [item('Comunidade', '/comunidade', UsersRound)] },
  { label: 'Marketplace', items: [item('Marketplace', '/marketplace', ShoppingBag, '/store')] },
  {
    label: 'Equipamentos',
    items: [
      item('Catálogo de referência', '/catalogo-de-pecas', Boxes),
      item('Lojas com afiliados', '/lojas-parceiras', Handshake),
      item('Compra e venda de máquinas', '/sell-equipment', Store),
      item('Anunciar equipamento', '/sell-equipment/create', Plus),
    ],
  },
  {
    label: 'Oportunidades',
    items: [
      item('Ver vagas', '/oportunidades', BriefcaseBusiness),
      item('Publicar uma vaga', '/oportunidades/empresa/nova', Plus),
      item('Minhas candidaturas', '/oportunidades/candidaturas', FileText),
    ],
  },
  {
    label: 'Ajuda',
    items: [
      item('Central de ajuda', '/support', Headphones),
      item('Perguntas frequentes', '/faq', CircleHelp),
      item('Fale conosco', '/contact', MessageSquare),
      item('Sobre o Instalei', '/about', Info),
    ],
  },
];
export const accessMenu: MenuGroup = {
  label: 'Acessos',
  items: [
    item('Entrar na conta', '/login', UserRound),
    item('Criar conta', '/register', Plus),
    item('Cadastro de cliente', '/cliente/register', Layers),
    item('Cadastro de técnico', '/tecnico/register', Wrench, '/technician'),
    item('Cadastro de loja', '/loja/register', Store),
  ],
};
export const areas: Record<Area, { label: string; home: string; profile: string; groups: MenuGroup[] }> = {
  cliente: {
    label: 'Portal do cliente',
    home: '/cliente/painel',
    profile: '/cliente/perfil',
    groups: [
      {
        label: 'Atendimento',
        items: [
          item('Visão geral', '/cliente/painel', House, '/cliente/dashboard'),
          item('Solicitar atendimento', '/cliente/solicitar-servico', Plus),
          item('Avisos', '/cliente/avisos', Bell),
          item('Mensagens', '/cliente/mensagens', MessageSquare),
          item('Meus serviços', '/cliente/servicos', Wrench, '/cliente/services'),
          item('Ordens de serviço', '/cliente/ordens', FileText, '/cliente/orders'),
          item('Agenda', '/cliente/agenda', CalendarDays, '/cliente/schedule'),
          item('Rastreamento', '/cliente/rastreamento', MapPin, '/cliente/tracking'),
        ],
      },
      {
        label: 'Equipamentos',
        items: [
          item('Minhas máquinas', '/cliente/equipamentos', Boxes, '/cliente/equipment'),
          item('Manutenção preventiva', '/cliente/manutencao-preventiva', HeartPulse),
          item('Atendimento urgente', '/cliente/emergencia', Activity),
        ],
      },
      {
        label: 'Minha conta',
        items: [
          item('Pagamentos', '/cliente/pagamentos', CreditCard, '/cliente/payments'),
          item('Carteira', '/cliente/carteira', Wallet),
          item('Prontuário técnico', '/cliente/clientes', UsersRound),
          item('Relatórios', '/cliente/relatorios', ChartColumn),
          item('Comunidade', '/cliente/comunidade', UsersRound),
          item('Marketplace', '/marketplace', Store),
          item('Minhas compras', '/minhas-compras', ShoppingBag),
          item('Vagas e oportunidades', '/oportunidades', BriefcaseBusiness),
          item('Vagas da minha empresa', '/oportunidades/empresa', Store),
          item('Minhas candidaturas', '/oportunidades/candidaturas', FileText),
          item('Afiliados', '/cliente/afiliados', Handshake),
          item('Meu perfil', '/cliente/perfil', UserRound, '/cliente/profile'),
        ],
      },
    ],
  },
  tecnico: {
    label: 'Portal do técnico',
    home: '/tecnico/painel',
    profile: '/tecnico/perfil',
    groups: [
      {
        label: 'Atendimento',
        items: [
          item('Visão geral', '/tecnico/painel', House, '/tecnico/dashboard'),
          item('Chamados', '/tecnico/servicos', Wrench),
          item('Ordens de serviço', '/tecnico/ordens-servico', ClipboardList, '/tecnico/service-orders'),
          item('Agenda', '/tecnico/agenda', CalendarDays, '/tecnico/schedule'),
          item('Rastreamento', '/tecnico/rastreamento', MapPin),
          item('Avisos', '/tecnico/avisos', Bell),
          item('Mensagens', '/tecnico/mensagens', MessageSquare, '/tecnico/chat'),
        ],
      },
      {
        label: 'Oficina',
        items: [
          item('Clientes', '/tecnico/clientes', UsersRound, '/tecnico/customers'),
          item('Equipamentos', '/tecnico/equipamentos', Boxes, '/tecnico/equipment'),
          item('Peças', '/tecnico/pecas', Package, '/tecnico/parts'),
          item('Simulação de atendimento', '/tecnico/simulacao', BookOpen),
        ],
      },
      {
        label: 'Minha conta',
        items: [
          item('Vagas e oportunidades', '/oportunidades', BriefcaseBusiness),
          item('Minhas candidaturas', '/oportunidades/candidaturas', FileText),
          item('Ganhos', '/tecnico/pagamentos', Wallet, '/tecnico/payments'),
          item('Planos', '/tecnico/planos', BadgeCheck, '/tecnico/subscription'),
          item('Comunidade', '/tecnico/comunidade', UsersRound),
          item('Marketplace', '/marketplace', Store),
          item('Minhas compras', '/minhas-compras', ShoppingBag),
          item('Afiliados', '/tecnico/afiliados', Handshake),
          item('Meu perfil', '/tecnico/perfil', UserRound, '/tecnico/profile'),
          item('Configurações', '/tecnico/configuracoes', Settings, '/tecnico/settings'),
        ],
      },
    ],
  },
  loja: {
    label: 'Portal da loja',
    home: '/loja/dashboard',
    profile: '/loja/profile',
    groups: [
      {
        label: 'Operação',
        items: [
          item('Visão geral', '/loja/dashboard', House),
          item('Produtos', '/loja/products', Package),
          item('Cadastrar produto', '/loja/products/create', Plus),
          item('Pedidos', '/loja/orders', ClipboardList),
          item('Assistência técnica', '/loja/assistencia', Wrench),
          item('Frete e entrega', '/loja/frete', Truck),
          item('Estoque', '/loja/estoque', Boxes),
        ],
      },
      {
        label: 'Minha loja',
        items: [
          item('Vagas da minha empresa', '/oportunidades/empresa', BriefcaseBusiness),
          item('Minhas candidaturas', '/oportunidades/candidaturas', FileText),
          item('Financeiro', '/loja/financeiro', Wallet, '/loja/financial'),
          item('Avaliações', '/loja/avaliacoes', BadgeCheck),
          item('Afiliados', '/loja/afiliados', Handshake),
          item('Comunidade', '/loja/comunidade', UsersRound),
          item('Marketplace', '/marketplace', Store),
          item('Minhas compras', '/minhas-compras', ShoppingBag),
          item('Perfil da loja', '/loja/profile', Store, '/store/profile'),
          item('Configurações', '/loja/configuracoes', Settings),
        ],
      },
    ],
  },
  admin: {
    label: 'Administração',
    home: '/admin/painel',
    profile: '/admin/configuracoes',
    groups: [
      {
        label: 'Gestão',
        items: [
          item('Visão geral', '/admin/painel', House, '/admin/dashboard'),
          item('Usuários', '/admin/usuarios', UsersRound, '/admin/users'),
          item('Perfis de acesso', '/admin/roles', ShieldCheck),
          item('Serviços', '/admin/services', ClipboardList),
          item('Pagamentos', '/admin/payments', CreditCard),
          item('Relatórios', '/admin/reports', ChartColumn),
          item('Configurações', '/admin/configuracoes', Settings, '/admin/settings'),
        ],
      },
    ],
  },
};
export const homeShortcuts: Record<Area, Destination[]> = {
  cliente: [
    item('Abrir chamado', '/cliente/solicitar-servico', Plus),
    item('Acompanhar chamado', '/cliente/servicos', ClipboardList),
    item('Minhas máquinas', '/cliente/equipamentos', Boxes),
  ],
  tecnico: [
    item('Ver chamados', '/tecnico/servicos', Wrench),
    item('Abrir agenda', '/tecnico/agenda', CalendarDays),
    item('Ler mensagens', '/tecnico/mensagens', MessageSquare),
  ],
  loja: [
    item('Cadastrar produto', '/loja/products/create', Plus),
    item('Ver produtos', '/loja/products', Package),
    item('Consultar estoque', '/loja/estoque', Boxes),
  ],
  admin: [
    item('Gerenciar usuários', '/admin/usuarios', UsersRound),
    item('Consultar serviços', '/admin/services', ClipboardList),
    item('Ver relatórios', '/admin/reports', ChartColumn),
  ],
};

export function publicMenuFor(area?: Area): MenuGroup[] {
  if (!area || area === 'cliente') return publicMenu;
  return publicMenu.map((group) => ({
    ...group,
    items: group.items.filter(({ to }) => !to.startsWith('/cliente/')),
  }));
}

export function areaForRole(role?: string | null): Area | undefined {
  return (
    { customer: 'cliente', technician: 'tecnico', company: 'loja', admin: 'admin' } as Record<string, Area>
  )[role ?? ''];
}
export function activePage(groups: MenuGroup[], path: string) {
  const options = groups
    .flatMap((g) => g.items)
    .flatMap((entry) => [entry.to, ...(entry.aliases ?? [])].map((url) => ({ entry, url })));
  return options
    .filter(({ url }) => path === url || path.startsWith(url + '/'))
    .sort((a, b) => b.url.length - a.url.length)[0]?.entry;
}
export function requestedPath(from?: { pathname?: string; search?: string; hash?: string }) {
  return typeof from?.pathname === 'string' ? from.pathname + (from.search || '') + (from.hash || '') : undefined;
}
export const serviceOperations = [
  item('Chamados', '/tecnico/servicos', Wrench),
  item('Agenda', '/tecnico/agenda', CalendarDays, '/tecnico/schedule'),
  item('Mensagens', '/tecnico/mensagens', MessageSquare, '/tecnico/chat'),
  item('Avisos', '/tecnico/avisos', Bell),
  item('Ordens de serviço', '/tecnico/ordens-servico', ClipboardList, '/tecnico/service-orders'),
  item('Rastreamento', '/tecnico/rastreamento', MapPin),
  item('Recebimentos', '/tecnico/pagamentos', CreditCard, '/tecnico/payments'),
];
export const companyOperationTabs = [item('Equipe', '/loja/assistencia', UsersRound), ...serviceOperations];
export const customerOperationTabs = [
  item('Meus serviços', '/cliente/servicos', Wrench, '/cliente/services'),
  item('Agenda', '/cliente/agenda', CalendarDays, '/cliente/schedule'),
  item('Mensagens', '/cliente/mensagens', MessageSquare),
  item('Avisos', '/cliente/avisos', Bell),
];
export const isServiceOperation = (path:string) =>
  serviceOperations.some(entry=>[entry.to,...(entry.aliases ?? [])].includes(path.replace(/\/$/,'')));
export function destinationAfterLogin(role: string, requested?: string) {
  const area = areaForRole(role);
  if (!area) return '/';
  if (!requested || !requested.startsWith('/') || requested.startsWith('//') || /[\\\x00-\x1f]/.test(requested)) return areas[area].home;
  const path = requested.split(/[?#]/)[0];
  if (area==='loja' && isServiceOperation(path)) return requested;
  if (/^\/(?:lojas-parceiras|indicacao|marketplace\/produto|produto)\/[a-f0-9-]{36}$/i.test(path)) return requested;
  if (path === '/oportunidades' || /^\/oportunidades\/(?:[0-9a-f-]{36}|candidaturas|empresa(?:\/(?:nova|[0-9a-f-]{36}(?:\/editar)?))?)$/i.test(path)) return requested;
  if (['/comunidade','/marketplace','/marketplace/comparar','/marketplace/vender','/lojas-parceiras','/minhas-compras','/carrinho','/checkout'].includes(path)) return requested;
  return activePage(areas[area].groups, path) ? requested : areas[area].home;
}
export const extraPages = [
  item('Recuperar senha', '/forgot-password', UserRound),
  item('Carrinho', '/carrinho', ShoppingBag),
  item('Revisar compra', '/checkout', ShoppingBag),
  item('Privacidade', '/privacy', ShieldCheck),
  item('Termos de uso', '/terms', FileText),
  item('Central do vendedor', '/marketplace/vender', Store),
  item('Início', '/', Compass),
];
