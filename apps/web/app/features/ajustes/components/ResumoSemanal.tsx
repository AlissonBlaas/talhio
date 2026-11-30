import { useSouAdmin } from "~/shared/lib/sessao";

import { useAjustes } from "../hooks/useAjustes";

/** Liga e desliga o resumo da semana que o Talhio manda sozinho, toda segunda-feira, no grupo do WhatsApp da fazenda. */
export function ResumoSemanal() {
  const admin = useSouAdmin();
  const { ajustes, mudar, mudando } = useAjustes();
  // API antiga não tem este ajuste: o interruptor não aparece.
  if (ajustes?.resumoSemanal === undefined) return null;
  return (
    <div className="cartao">
      <label className="interruptor">
        <input type="checkbox" role="switch" checked={ajustes.resumoSemanal} disabled={!admin || mudando} onChange={(e) => mudar({ resumoSemanal: e.target.checked })} />
        <span>
          <strong>Resumo da semana no WhatsApp</strong>
          <span className="apoio">Toda segunda-feira o Talhio manda no grupo da fazenda o relatório da semana que passou.</span>
        </span>
      </label>
    </div>
  );
}
