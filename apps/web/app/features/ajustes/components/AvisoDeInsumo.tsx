import { useSouAdmin } from "~/shared/lib/sessao";

import { useAjustes } from "../hooks/useAjustes";

/** Liga e desliga o aviso no grupo do WhatsApp quando um insumo com compra lançada vai faltar. */
export function AvisoDeInsumo() {
  const admin = useSouAdmin();
  const { ajustes, mudar, mudando } = useAjustes();
  // API antiga não tem este ajuste: o interruptor não aparece.
  if (ajustes?.avisoDeInsumoNoGrupo === undefined) return null;
  return (
    <div className="cartao">
      <label className="interruptor">
        <input type="checkbox" role="switch" checked={ajustes.avisoDeInsumoNoGrupo} disabled={!admin || mudando} onChange={(e) => mudar({ avisoDeInsumoNoGrupo: e.target.checked })} />
        <span>
          <strong>Insumo acabando no WhatsApp</strong>
          <span className="apoio">
            Quando o estoque de um insumo com compra lançada não cobre o que os planos ainda vão usar, ou fica abaixo do mínimo, o Talhio avisa no grupo da fazenda. O aviso no celular de cada pessoa é escolhido nos filtros das notificações.
          </span>
        </span>
      </label>
    </div>
  );
}
