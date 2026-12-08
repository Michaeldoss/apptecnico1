import {useCommunityPreference,CommunityPreference} from './CommunityPreference';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown, ChevronRight, House, LayoutGrid, Store, Wrench, UserRound, ShieldCheck } from 'lucide-react';
import { areas, activePage, navigationTone, type Area } from './navigation';
import { Sheet, SheetContent, SheetTitle, SheetDescription, SheetTrigger } from '@/components/ui/sheet';
import Navbar from './Navbar';
import { useAuth } from '@/context/AuthContext';
import Footer from './Footer';
import OperationTabs from './OperationTabs';
import './workspace-navigation.css';

export type WorkspaceProps = { title: string; subtitle?: string; action?: ReactNode; children: ReactNode };
export default function Workspace({
  area: requestedArea,
  inbox=false,
  title,
  subtitle,
  action,
  children,
}: WorkspaceProps & { area: Area; inbox?:boolean }) {
  const { pathname } = useLocation();
  const {userType}=useAuth();
  const companyService=requestedArea==='tecnico' && userType==='company';
  const area=companyService?'loja':requestedArea;
  const preference=useCommunityPreference();
  const section = areas[area];
  const PortalIcon = { loja: Store, tecnico: Wrench, cliente: UserRound, admin: ShieldCheck }[area];
  const selected = activePage(section.groups, companyService?'/loja/assistencia':pathname);
  const parentPage = selected && [selected.to, ...(selected.aliases ?? [])].some(path => pathname.startsWith(path + '/')) ? selected : undefined;
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    setMobile(false);
  }, [pathname]);
  const frame=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const viewport=window.visualViewport;
    if(!inbox || !viewport || !frame.current)return;
    const element=frame.current;
    const resize=()=>element.style.setProperty('--inbox-viewport',viewport.height+'px');
    resize();
    viewport.addEventListener('resize',resize);
    return ()=>viewport.removeEventListener('resize',resize);
  },[inbox]);
  const navigation = (
    <nav aria-label={'Páginas de ' + section.label}>
      {section.groups.map((group) => (
        <section key={group.label}>
          <h3>{group.label}</h3>
          {group.items.filter(entry=>!entry.to.endsWith('/comunidade') || preference.data===true).map((entry) => (
            <Link
              key={entry.to}
              aria-current={entry === selected ? (companyService?'location':'page') : undefined}
              to={entry.to}
              onClick={() => setMobile(false)}
            >
              <entry.icon className="portal-nav-icon" data-ink={navigationTone(entry.icon)} size={17} aria-hidden="true"/>
              {entry.label}
            </Link>
          ))}
        </section>
      ))}
    </nav>
  );
  const panel = (
    <>
      <Navbar area={area} />
      <div className="ux-work-frame">
        <aside className="ux-rail">
          <Link className="ux-rail-heading" to={section.home}>
            <span className="portal-emblem"><PortalIcon size={20} aria-hidden="true" /></span>
            {section.label}
          </Link>
          {navigation}
        </aside>
        <main className="ux-work-main" id="conteudo">
          <nav className="ux-work-trail" aria-label="Caminho da página">
            <Link to="/" aria-label="Início">
              <House size={15} />
            </Link>
            <ChevronRight size={13} />
            <Link to={section.home}>{section.label}</Link>
            <ChevronRight size={13} />
            {companyService && <><Link to="/loja/assistencia">Assistência técnica</Link><ChevronRight size={13}/></>}
            {parentPage && <>
              <Link to={parentPage.to}>{parentPage.label}</Link>
              <ChevronRight size={13} aria-hidden="true" />
            </>}
            <span aria-current="page">{title === section.label ? 'Visão geral' : title}</span>
          </nav>
          <Sheet open={mobile} onOpenChange={setMobile}>
            <SheetTrigger asChild>
              <button type="button" className="ux-work-menu"><LayoutGrid size={17} aria-hidden="true"/> {section.label} <ChevronDown size={15} aria-hidden="true"/></button>
            </SheetTrigger>
            <SheetContent side="left" className="portal-drawer" data-portal={area}>
              <SheetTitle>{section.label}</SheetTitle>
              <SheetDescription className="sr-only">Escolha uma página do seu painel.</SheetDescription>
              {navigation}
            </SheetContent>
          </Sheet>
          <OperationTabs area={area} companyService={companyService}/>
          {inbox ? <h1 className="ux-inbox-title">{title}</h1> : <header className="ux-work-heading">
            <div>
              <h1>{title}</h1>
              {subtitle && <p>{subtitle}</p>}
            </div>
            {action && <div className="ux-work-action">{action}</div>}
          </header>}
          <div className="ux-work-content">
            {area!=='admin' && pathname===section.profile && <CommunityPreference/>}
            {children}
          </div>
        </main>
      </div>
    </>
  );
  return (
    <div className={'in-workspace ux-workspace in-' + area} data-page={pathname} data-portal={area}>
      {inbox ? <div ref={frame} className="ux-inbox-frame">{panel}</div> : panel}
      <Footer />
    </div>
  );
}
