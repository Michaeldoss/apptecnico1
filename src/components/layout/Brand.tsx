import { Link } from "react-router-dom";

export function Brand({ to = "/" }: { to?: string }) {
  return <Link to={to} className="in-brand" aria-label={to === "/marketplace" ? "Início do Marketplace Instalei" : "Instalei, início"}>
    <span className="in-word">instalei</span>
    <span className="in-symbol" aria-hidden="true"><i /><i /><i /></span>
  </Link>;
}
