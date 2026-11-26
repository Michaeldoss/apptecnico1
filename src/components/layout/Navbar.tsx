import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { ArrowUpRight, ChevronDown, Menu, X } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Brand } from "./Brand";

const mainLinks = [
  { to: "/encontrar-tecnico", label: "Encontrar técnico" },
  { to: "/servicos", label: "Serviços" },
  { to: "/store", label: "Loja" },
];
const moreLinks = [
  { to: "/sell-equipment", label: "Vender equipamento" },
  { to: "/about", label: "Sobre o Instalei" },
  { to: "/contact", label: "Contato" },
];
const Navbar = () => {
  const { isAuthenticated, userType, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  const profile = userType === "customer" ? "/cliente/perfil" : userType === "technician" ? "/tecnico/perfil" : "/store/profile";
  const dashboard = userType === "technician" ? "/tecnico/painel" : userType === "company" ? "/loja/dashboard" : userType === "admin" ? "/admin/painel" : "/cliente/painel";
  return <header className="in-nav">
    <div className="in-frame in-nav-row">
      <Brand />
      <nav className="in-desktop-links" aria-label="Navegação principal">
        {mainLinks.map(item => <NavLink key={item.to} to={item.to}>{item.label}</NavLink>)}
        <DropdownMenu>
          <DropdownMenuTrigger className="in-nav-more">Mais <ChevronDown size={14} /></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="in-dropdown">
            {moreLinks.map(item => <DropdownMenuItem key={item.to} asChild><Link to={item.to}>{item.label}</Link></DropdownMenuItem>)}
          </DropdownMenuContent>
        </DropdownMenu>
      </nav>
      <div className="in-nav-end">
        {isAuthenticated ? <DropdownMenu>
          <DropdownMenuTrigger className="in-nav-join">Minha conta <ChevronDown size={15} /></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="in-dropdown">
            <DropdownMenuItem asChild><Link to={dashboard}>Meu painel</Link></DropdownMenuItem>
            <DropdownMenuItem asChild><Link to={profile}>Meu perfil</Link></DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void logout()}>Sair</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu> : <><Link className="in-nav-login" to="/login">Entrar</Link><Link className="in-nav-join" to="/register">Criar conta <ArrowUpRight size={16}/></Link></>}
        <button type="button" className="in-menu" aria-label={open ? "Fechar menu" : "Abrir menu"} aria-expanded={open} aria-controls="instalei-mobile-menu" onClick={() => setOpen(!open)}>{open ? <X/> : <Menu/>}</button>
      </div>
    </div>
    {open && <nav id="instalei-mobile-menu" className="in-mobile-links" aria-label="Navegação móvel" onKeyDown={e => { if (e.key === "Escape") setOpen(false); }}>
      {[...mainLinks,...moreLinks].map(item => <Link to={item.to} key={item.to} onClick={() => setOpen(false)}>{item.label}<ArrowUpRight size={15}/></Link>)}
      {!isAuthenticated && <Link to="/login" onClick={() => setOpen(false)}>Entrar na conta <ArrowUpRight size={15}/></Link>}
    </nav>}
  </header>;
};
export default Navbar;
