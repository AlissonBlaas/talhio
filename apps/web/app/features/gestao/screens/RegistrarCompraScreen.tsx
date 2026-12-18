import { NOME_DO_GRUPO, type InsumoDoEstoque, type Movimento } from "@talhio/shared";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";

import { Cabecalho } from "~/shared/components/Cabecalho";
import { Dialogo } from "~/shared/components/Dialogo";
import { Carregando, ErroComTentarDeNovo } from "~/shared/components/EstadoTela";

import { useFormularioDeCompra, type GrupoDoEstoque } from "../hooks/useFormularioDeCompra";
import { useApagarCompra, useEditarCompra, useEstoque, useRegistrarEntrada } from "../hooks/useGestao";
import { quantidade, reaisComCentavos } from "../textos";

const GRUPOS: GrupoDoEstoque[] = ["semente", "fertilizante", "defensivo", "outro"];

/** Para onde voltar depois de salvar ou cancelar. Só endereço da própria gestão (`?volta=`, usado pela apresentação). */
function useVolta() {
  const volta = useSearchParams()[0].get("volta");
  return volta && /^\/gestao(\/|\?|$)/.test(volta) ? volta : "/gestao/estoque";
}

/**
 * Entrada de compra no estoque: de um insumo que já existe ou de um novo. O preço refaz o preço médio. Com
 * `?compraId=` (e o `insumoId` dela), corrige ou apaga uma compra já lançada.
 */
export function RegistrarCompraScreen() {
  const [busca] = useSearchParams();
  const insumoId = busca.get("insumoId");
  const compraId = busca.get("compraId");
  const volta = useVolta();
  const { insumos, carregando, erro, atualizar } = useEstoque();
  const insumo = insumoId ? insumos.find((i) => i.id === insumoId) : undefined;
  const compra = compraId ? insumo?.movimentos.find((m) => m.id === compraId && m.tipo === "entrada") : undefined;
  if (insumoId && (carregando || erro || !insumo || (compraId && !compra))) {
    return (
      <section className="tela">
        <Cabecalho voltar={volta} titulo={compraId ? "Corrigir compra" : "Registrar compra"} />
        {carregando ? <Carregando /> : <ErroComTentarDeNovo mensagem={compraId ? "Esta compra não existe mais." : "Não encontrei este insumo."} aoTentar={atualizar} />}
      </section>
    );
  }
  return <Formulario key={`${insumo?.id ?? "novo"}/${compra?.id ?? ""}`} insumo={insumo} compra={compra} />;
}

function Formulario({ insumo, compra }: { insumo?: InsumoDoEstoque; compra?: Movimento }) {
  const navegar = useNavigate();
  const volta = useVolta();
  const form = useFormularioDeCompra(insumo, compra);
  const registro = useRegistrarEntrada();
  const correcao = useEditarCompra();
  const apagar = useApagarCompra();
  const [perguntando, setPerguntando] = useState(false);
  // Um objeto só para a tela: salvando e erro de quem estiver valendo.
  const registrar = compra ? correcao : registro;
  const voltar = () => navegar(volta);
  const salvar = () => {
    if (!form.pronto) return;
    if (compra) correcao.fazer({ id: compra.id, compra: form.montarCorrecao() }, { onSuccess: voltar });
    else registro.fazer(form.montar(), { onSuccess: voltar });
  };
  return (
    <section className="tela">
      <Cabecalho voltar={volta} titulo={compra ? "Corrigir compra" : "Registrar compra"} subtitulo={insumo?.nome ?? "Insumo novo"} />
      <form
        className="cartao formulario"
        onSubmit={(e) => {
          e.preventDefault();
          salvar();
        }}
      >
        {compra ? (
          <p className="apoio">Corrija o que foi digitado errado. O saldo e o preço médio são refeitos com o número novo.</p>
        ) : insumo ? (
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
        {compra ? null : (
          <div className="linha-de-campos">
            {form.semente ? (
              <label className="campo">
                Sementes em cada {form.unidade}
                <input type="text" inputMode="numeric" value={form.sementes} onChange={(e) => form.setSementes(e.target.value)} placeholder={form.unidade === "kg" ? "Ex.: 6.000" : "Ex.: 5.000.000"} />
                <span className="apoio">O plano diz sementes por hectare. Com isto o Talhio sabe quantos {form.unidade} saem do estoque.</span>
              </label>
            ) : form.baseDaDose ? (
              <label className="campo">
                Quantos {form.baseDaDose} em cada {form.unidade}
                <input type="text" inputMode="decimal" value={form.porUnidade} onChange={(e) => form.setPorUnidade(e.target.value)} placeholder={form.baseDaDose === "kg" ? "Ex.: 50" : "Ex.: 20"} />
                <span className="apoio">
                  O plano dá a dose em {form.baseDaDose} por hectare. Com isto o Talhio sabe quantos {form.unidade} saem do estoque.
                </span>
              </label>
            ) : null}
            <label className="campo">
              Avisar quando ficar abaixo de (opcional)
              <input type="text" inputMode="decimal" value={form.minimo} onChange={(e) => form.setMinimo(e.target.value)} placeholder={`Ex.: 100 ${form.unidade}`} />
            </label>
          </div>
        )}
        {registrar.erro ? <p className="aviso aviso--atencao">{registrar.erro.message}</p> : null}
        <div className="acoes">
          {compra ? (
            <button type="button" className="botao botao--perigo" onClick={() => setPerguntando(true)}>
              Apagar esta compra
            </button>
          ) : null}
          <button type="button" className="botao botao--neutro" onClick={voltar}>
            Cancelar
          </button>
          <button type="submit" className="botao botao--principal" disabled={!form.pronto || registrar.salvando}>
            {registrar.salvando ? "Salvando…" : compra ? "Salvar correção" : "Somar ao estoque"}
          </button>
        </div>
      </form>
      <Dialogo aberto={perguntando} titulo="Apagar esta compra?" aoFechar={() => setPerguntando(false)}>
        <p>
          {compra ? quantidade(compra.quantidade, insumo?.unidade ?? "") : ""} de {insumo?.nome}. Ela sai do saldo e do preço médio.
        </p>
        {apagar.erro ? <p className="aviso aviso--atencao">{apagar.erro.message}</p> : null}
        <div className="acoes">
          <button type="button" className="botao botao--neutro" onClick={() => setPerguntando(false)}>
            Cancelar
          </button>
          <button type="button" className="botao botao--perigo-cheio" disabled={apagar.salvando} onClick={() => compra && apagar.fazer(compra.id, { onSuccess: voltar })}>
            {apagar.salvando ? "Apagando…" : "Apagar"}
          </button>
        </div>
      </Dialogo>
    </section>
  );
}
