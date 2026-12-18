import { NOME_DO_GRUPO, type InsumoDoEstoque } from "@talhio/shared";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";

import { Cabecalho } from "~/shared/components/Cabecalho";
import { Dialogo } from "~/shared/components/Dialogo";
import { Carregando, ErroComTentarDeNovo } from "~/shared/components/EstadoTela";

import { type GrupoDoEstoque } from "../hooks/useFormularioDeCompra";
import { useFormularioDoInsumo } from "../hooks/useFormularioDoInsumo";
import { useApagarInsumo, useEditarInsumo, useEstoque } from "../hooks/useGestao";

const GRUPOS: GrupoDoEstoque[] = ["semente", "fertilizante", "defensivo", "outro"];

/** Corrigir um insumo do estoque (nome, grupo, unidade, mínimo, conversões) ou apagá-lo com as compras. */
export function EditarInsumoScreen() {
  const id = useSearchParams()[0].get("id");
  const { insumos, carregando, erro, atualizar } = useEstoque();
  const insumo = insumos.find((i) => i.id === id);
  if (carregando || erro || !insumo) {
    return (
      <section className="tela">
        <Cabecalho voltar="/gestao/estoque" titulo="Editar insumo" />
        {carregando ? <Carregando /> : <ErroComTentarDeNovo mensagem="Não encontrei este insumo." aoTentar={atualizar} />}
      </section>
    );
  }
  return <Formulario key={insumo.id} insumo={insumo} />;
}

function Formulario({ insumo }: { insumo: InsumoDoEstoque }) {
  const navegar = useNavigate();
  const form = useFormularioDoInsumo(insumo);
  const editar = useEditarInsumo();
  const apagar = useApagarInsumo();
  const [perguntando, setPerguntando] = useState(false);
  const voltar = () => navegar("/gestao/estoque");
  return (
    <section className="tela">
      <Cabecalho voltar="/gestao/estoque" titulo="Editar insumo" subtitulo={insumo.nome} />
      <form
        className="cartao formulario"
        onSubmit={(e) => {
          e.preventDefault();
          if (form.pronto) editar.fazer({ id: insumo.id, edicao: form.montar() }, { onSuccess: voltar });
        }}
      >
        <label className="campo">
          Nome
          <input type="text" value={form.nome} onChange={(e) => form.setNome(e.target.value)} />
          <span className="apoio">Os planos escritos com o nome antigo continuam achando este insumo.</span>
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
        {form.pedeFator ? (
          <label className="campo">
            Quantos {form.unidade} há em 1 {form.unidadeAntiga}
            <input type="text" inputMode="decimal" value={form.fator} onChange={(e) => form.setFator(e.target.value)} placeholder="Ex.: 40" />
            <span className="apoio">
              As compras e os lançamentos estão em {form.unidadeAntiga}. Com isto eles são convertidos para {form.unidade}, junto com o preço e o mínimo.
            </span>
          </label>
        ) : null}
        <div className="linha-de-campos">
          {form.semente ? (
            <label className="campo">
              Sementes em cada {form.unidade}
              <input type="text" inputMode="numeric" value={form.sementes} onChange={(e) => form.setSementes(e.target.value)} placeholder="Ex.: 5.000.000" />
              <span className="apoio">O plano diz sementes por hectare. Sem isto o Talhio não dá baixa da semente.</span>
            </label>
          ) : form.baseDaDose ? (
            <label className="campo">
              Quantos {form.baseDaDose} em cada {form.unidade}
              <input type="text" inputMode="decimal" value={form.porUnidade} onChange={(e) => form.setPorUnidade(e.target.value)} placeholder={form.baseDaDose === "kg" ? "Ex.: 50" : "Ex.: 20"} />
              <span className="apoio">O plano dá a dose em {form.baseDaDose} por hectare. Sem isto o plano não dá baixa deste insumo.</span>
            </label>
          ) : null}
          <label className="campo">
            Avisar quando ficar abaixo de (opcional)
            <input type="text" inputMode="decimal" value={form.minimo} onChange={(e) => form.setMinimo(e.target.value)} placeholder={`Ex.: 100 ${form.unidade}`} />
          </label>
        </div>
        {editar.erro ? <p className="aviso aviso--atencao">{editar.erro.message}</p> : null}
        <div className="acoes">
          <button type="button" className="botao botao--perigo" onClick={() => setPerguntando(true)}>
            Apagar este insumo
          </button>
          <button type="button" className="botao botao--neutro" onClick={voltar}>
            Cancelar
          </button>
          <button type="submit" className="botao botao--principal" disabled={!form.pronto || editar.salvando}>
            {editar.salvando ? "Salvando…" : "Salvar"}
          </button>
        </div>
      </form>
      <Dialogo aberto={perguntando} titulo={`Apagar ${insumo.nome}?`} aoFechar={() => setPerguntando(false)}>
        <p>As compras dele saem do estoque e o custo dele sai dos lançamentos. Se algum plano da safra usa este nome, ele volta à lista sem compras.</p>
        {apagar.erro ? <p className="aviso aviso--atencao">{apagar.erro.message}</p> : null}
        <div className="acoes">
          <button type="button" className="botao botao--neutro" onClick={() => setPerguntando(false)}>
            Cancelar
          </button>
          <button type="button" className="botao botao--perigo-cheio" disabled={apagar.salvando} onClick={() => apagar.fazer(insumo.id, { onSuccess: voltar })}>
            {apagar.salvando ? "Apagando…" : "Apagar"}
          </button>
        </div>
      </Dialogo>
    </section>
  );
}
