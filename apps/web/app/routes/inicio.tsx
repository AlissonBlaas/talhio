import { Navigate } from "react-router";

/** A tela inicial do computador é a dos talhões. */
export default function Inicio() {
  return <Navigate to="/talhoes" replace />;
}
