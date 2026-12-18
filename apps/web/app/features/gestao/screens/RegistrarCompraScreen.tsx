import { NOME_DO_GRUPO, type InsumoDoEstoque } from "@talhio/shared";
import { useNavigate, useSearchParams } from "react-router";

import { Cabecalho } from "~/shared/components/Cabecalho";
import { Carregando, ErroComTentarDeNovo } from "~/shared/components/EstadoTela";

import { useFormularioDeCompra, type GrupoDoEstoque } from "../hooks/useFormularioDeCompra";
import { useEstoque, useRegistrarEntrada } from "../hooks/useGestao";
import { quantidade, reaisComCentavos } from "../textos";

const GRUPOS: GrupoDoEstoque[] = ["semente", "fertilizante", "defensivo", "outro"];

/** Para onde voltar depois de salvar ou cancelar. Só endereço da própria gestão (`?volta=`, usado pela apresentação). */
function useVolta() {
  const volta = useSearchParams()[0].get("volta");
  return volta && /^\/gestao(\/|\?|$)/.test(volta) ? volta : "/gestao/estoque";
}

/** Entrada de compra no estoque: de um insumo que já existe ou de um novo. O preço refaz o preço médio. */
export function RegistrarCompraScreen() {
  const insumoId = useSearchParams()[0].get("insumoId");
  const { insumos, carregando, erro, atualizar } = useEstoque();
  const insumo = insumoId ? insumos.find((i) => i.id === insumoId) : undefined;
  if (insumoId && (carregando || erro || !insumo)) {
    return (
      <section className="tela">
        <Cabecalho voltar="/gestao/estoque" titulo="Registrar compra" />
        {carregando ? <Carregando /> : <ErroComTentarDeNovo mensagem="Não encontrei este insumo." aoTentar={atualizar} />}
      </section>
    );
  }
  return <Formulario key={insumo?.id ?? "novo"} insumo={insumo} />;
}

function Formulario({ insumo }: { insumo?: InsumoDoEstoque }) {
  const navegar = useNavigate();
  const volta = useVolta();
  const form = useFormularioDeCompra(insumo);
  const registrar = useRegistrarEntrada();
  const salvar = () => {
    if (form.pronto) registrar.fazer(form.montar(), { onSuccess: () => navegar(volta) });
  };
  return (
    <section className="tela">
      <Cabecalho voltar={volta} titulo="Registrar compra" subtitulo={insumo?.nome ?? "Insumo novo"} />
      <form
        className="cartao formulario"
        onSubmit={(e) => {
          e.preventDefault();
          salvar();
        }}
      >
        {insumo ? (
          <p className="apoio">
            {insumo.saldo === null ? "Primeira compra lançada deste insumo: a partir dela o Talhio calcula o saldo e avisa quando vai faltar." : `Em estoque agora: ${quantidade(insumo.saldo, insumo.unidade)}.`}
            {insumo.precoMedio !== null ? ` Preço médio: ${reaisComCentavos(insumo.precoMedio)}/${insumo.unidade}.` : ""}
          </p>
        ) : (
          <>
            <label className="campo">
              Nome do insumo
              <input type="text" value={form.nome} onChange={(e) => form.setNome(e.target.value)} placeholder="Ex.: Ureia 45%" autoFocus />
              <span className="apoio">Use o mesmo nome do plano: é por ele que o plano encontra o insumo.</span>
            </label>
            <div className="linha-de-campos">
              <label className="campo">
                Grupo
                <select value={form.grupo} onChange={(e) => form.setGrupo(e.target.value as GrupoDoEstoque)}>
                  {GRUPOS.map((g) => (
                    <option key={g} value={g}>
                      {NOME_DO_GRUPO[g]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="campo">
                Unidade do estoque
                <select value={form.unidade} onChange={(e) => form.setUnidade(e.target.value)}>
                  {form.unidades.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </>
        )}
        <div className="linha-de-campos">
          <label className="campo">
            Dia da compra
            <input type="date" value={form.dia} onChange={(e) => form.setDia(e.target.value)} />
          </label>
          <label className="campo">
            Quantidade ({form.unidade})
            <input type="text" inputMode="decimal" value={form.qtd} onChange={(e) => form.setQtd(e.target.value)} placeholder={`Ex.: 1.000 ${form.unidade}`} autoFocus={!!insumo} />
          </label>
          <label className="campo">
            Preço por {form.unidade} (opcional)
            <input type="text" inputMode="decimal" value={form.preco} onChange={(e) => form.setPreco(e.target.value)} placeholder="Ex.: 28,50" />
          </label>
        </div>
        <label className="campo">
          De onde veio (opcional)
          <input type="text" value={form.descricao} onChange={(e) => form.setDescricao(e.target.value)} placeholder="Ex.: Coop. Tritícola, nota 1502" />
        </label>
        <div className="linha-de-campos">
          {form.semente ? (
            <label className="campo">
              Sementes em cada {form.unidade}
              <input type="text" inputMode="numeric" value={form.sementes} onChange={(e) => form.setSementes(e.target.value)} placeholder={form.unidade === "kg" ? "Ex.: 6.000" : "Ex.: 5.000.000"} />
              <span className="apoio">O plano diz sementes por hectare. Com isto o Talhio sabe quantos {form.unidade} saem do estoque.</span>
            </label>
          ) : null}
          <label className="campo">
            Avisar quando ficar abaixo de (opcional)
            <input type="text" inputMode="decimal" value={form.minimo} onChange={(e) => form.setMinimo(e.target.value)} placeholder={`Ex.: 100 ${form.unidade}`} />
          </label>
        </div>
        {registrar.erro ? <p className="aviso aviso--atencao">{registrar.erro.message}</p> : null}
        <div className="acoes">
          <button type="button" className="botao botao--neutro" onClick={() => navegar(volta)}>
            Cancelar
          </button>
          <button type="submit" className="botao botao--principal" disabled={!form.pronto || registrar.salvando}>
            {registrar.salvando ? "Salvando…" : "Somar ao estoque"}
          </button>
        </div>
      </form>
    </section>
  );
}
