import type { CategoriaDeAviso } from "@talhio/shared";

import { usePreferenciasDeAviso } from "../hooks/usePreferenciasDeAviso";

// Os mesmos nomes e textos do aplicativo (mudou lá, mude aqui).
const AVISOS: { categoria: CategoriaDeAviso; nome: string; quando: string }[] = [
  { categoria: "maquina-parada", nome: "Máquina parada", quando: "Quando uma máquina que estava trabalhando fica parada." },
  { categoria: "sem-sinal", nome: "Máquina sem sinal", quando: "Quando uma máquina que estava trabalhando para de dar sinal." },
  { categoria: "combustivel-baixo", nome: "Combustível baixo", quando: "Quando o tanque de uma máquina está acabando." },
  { categoria: "falha-maquina", nome: "Falha da máquina", quando: "Os códigos de falha que a própria máquina registra." },
  { categoria: "manutencao", nome: "Manutenção chegando", quando: "Quando faltam poucas horas para a revisão de uma máquina." },
  { categoria: "insumo", nome: "Insumo acabando", quando: "Quando o estoque de um insumo não cobre o que os planos ainda vão usar, ou fica abaixo do mínimo." },
];

/**
 * Cada pessoa escolhe quais avisos quer receber. Vale só para ela, aqui e no aplicativo: o aviso desligado não chega no
 * celular nem aparece na lista de notificações dela. Com servidor antigo a seção não aparece. Sem props.
 */
export function AvisosQueRecebo() {
  const preferencias = usePreferenciasDeAviso();
  if (!preferencias.disponivel) return null;
  return (
    <>
      <h2 className="secao">Avisos que eu recebo</h2>
      <div className="cartao pilha">
        <p className="apoio">Vale só para você, aqui e no aplicativo. Aviso desligado não chega no celular nem aparece na sua lista de notificações.</p>
        {AVISOS.map((aviso) => (
          <label key={aviso.categoria} className="interruptor">
            <input type="checkbox" role="switch" checked={preferencias.recebe(aviso.categoria)} onChange={(e) => preferencias.mudar(aviso.categoria, e.target.checked)} />
            <span>
              <strong>{aviso.nome}</strong>
              <span className="apoio">{aviso.quando}</span>
            </span>
          </label>
        ))}
        {preferencias.erroAoSalvar ? <p className="erro">Não deu para salvar. Tente de novo.</p> : null}
      </div>
    </>
  );
}
