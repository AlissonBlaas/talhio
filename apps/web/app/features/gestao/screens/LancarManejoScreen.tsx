import { NOME_DO_MANEJO, TipoDeManejoSchema, type Manejo, type TalhaoDaSafra } from "@talhio/shared";
import { useNavigate, useParams, useSearchParams } from "react-router";

import { Cabecalho } from "~/shared/components/Cabecalho";
import { Carregando, ErroComTentarDeNovo } from "~/shared/components/EstadoTela";

import { AjudaDaArea } from "../components/AjudaDaArea";
import { useFormularioDoManejo } from "../hooks/useFormularioDoManejo";
import { useCadernoDoTalhao, useEstoque, useLancarManejo } from "../hooks/useGestao";
import { ha, quantidade } from "../textos";

/**
 * Lançar à mão o que nenhum plano trouxe (distribuidor sem monitor, serviço terceirizado, anotação), ou CONFIRMAR um
 * plano no talhão (`?planoId=`): os números lançados passam a valer no lugar da estimativa.
 */
export function LancarManejoScreen() {
  const id = useParams().id ?? "";
  const planoId = useSearchParams()[0].get("planoId");
  const { caderno, carregando, erro, atualizar } = useCadernoDoTalhao(id);
  const talhao = caderno?.talhao;
  const plano = planoId ? caderno?.manejos.find((m) => m.origem === "plano" && m.planoId === planoId) : undefined;
  const voltar = `/gestao/talhoes/${encodeURIComponent(id)}`;
  if (carregando || erro || !talhao || (planoId && !plano)) {
    return (
      <section className="tela">
        <Cabecalho voltar={voltar} titulo="Lançar manejo" />
        {carregando ? <Carregando /> : <ErroComTentarDeNovo mensagem={planoId && talhao ? "Este plano já foi confirmado ou não é deste talhão." : "Não consegui abrir este talhão."} aoTentar={atualizar} />}
      </section>
    );
  }
  return <Formulario talhao={talhao} plano={plano} voltar={voltar} />;
}

function Formulario({ talhao, plano, voltar }: { talhao: TalhaoDaSafra; plano?: Manejo; voltar: string }) {
  const navegar = useNavigate();
  const { insumos } = useEstoque();
  const form = useFormularioDoManejo(talhao.id, plano);
  const lancar = useLancarManejo();
  const disponiveis = insumos.filter((i) => form.grupos.includes(i.grupo) || i.id in form.doses);
  const salvar = () => {
    if (form.pronto) lancar.fazer(form.montar(), { onSuccess: () => navegar(voltar) });
  };

  return (
    <section className="tela">
      <Cabecalho voltar={voltar} titulo={plano ? "Confirmar o que foi feito" : "Lançar manejo"} subtitulo={`${talhao.nome} · ${ha(talhao.areaHa)}`} />
      <form
        className="cartao formulario"
        onSubmit={(e) => {
          e.preventDefault();
          salvar();
        }}
      >
        {plano ? (
          <p className="apoio">
            Confirmando <strong>{plano.titulo}</strong>. Os números abaixo vêm do plano e do caminho das máquinas: corrija o que foi diferente. Depois de confirmado, o consumo deixa de ser estimativa.
          </p>
        ) : null}

        <div className="campo">
          <span>O que foi feito</span>
          <div className="segmentos segmentos--claro" role="radiogroup" aria-label="O que foi feito">
            {TipoDeManejoSchema.options.map((t) => (
              <button key={t} type="button" role="radio" aria-checked={form.tipo === t} disabled={!!plano} className={form.tipo === t ? "segmento segmento--ativo" : "segmento"} onClick={() => form.setTipo(t)}>
                {NOME_DO_MANEJO[t]}
              </button>
            ))}
          </div>
        </div>

        <div className="linha-de-campos">
          <label className="campo">
            Dia
            <input type="date" value={form.dia} max={form.hoje} onChange={(e) => form.setDia(e.target.value)} />
          </label>
          {form.tipo !== "observacao" ? (
            <label className="campo">
              Área feita (ha)
              <input type="text" inputMode="decimal" value={form.area} onChange={(e) => form.setArea(e.target.value)} placeholder={form.medindo ? "Medindo…" : `${talhao.areaHa.toLocaleString("pt-BR")} (o talhão inteiro)`} />
            </label>
          ) : null}
        </div>
        {form.tipo !== "observacao" ? <AjudaDaArea medida={form.medida} medindo={form.medindo} daMedida={form.areaDaMedida} aoUsarMedida={form.usarMedida} /> : null}

        {form.tipo === "colheita" ? (
          <div className="linha-de-campos">
            <label className="campo">
              Produtividade (sc/ha, opcional)
              <input type="text" inputMode="decimal" value={form.produtividade} onChange={(e) => form.setProdutividade(e.target.value)} placeholder="Ex.: 62" />
            </label>
            <label className="campo">
              Umidade média (%, opcional)
              <input type="text" inputMode="decimal" value={form.umidade} onChange={(e) => form.setUmidade(e.target.value)} placeholder="Ex.: 14" />
            </label>
          </div>
        ) : null}

        {disponiveis.length ? (
          <fieldset className="campo insumos-do-manejo">
            <legend>Insumos usados</legend>
            <p className="apoio">Marque o que entrou e diga a dose por hectare. O total sai do estoque.</p>
            {disponiveis.map((i) => {
              const marcado = i.id in form.doses;
              return (
                <div key={i.id} className={`insumo-do-manejo${marcado ? " insumo-do-manejo--marcado" : ""}`}>
                  <label>
                    <input type="checkbox" checked={marcado} onChange={() => form.alternarInsumo(i.id)} />
                    <span>{i.nome}</span>
                    <span className="apoio">{i.saldo === null ? "sem compra" : quantidade(i.saldo, i.unidade)}</span>
                  </label>
                  {marcado ? (
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={`Dose de ${i.nome}`}
                      value={form.doses[i.id]}
                      onChange={(e) => form.mudarDose(i.id, e.target.value)}
                      placeholder={i.grupo === "semente" ? "Sementes por hectare" : `Dose em ${i.unidade}/ha`}
                    />
                  ) : null}
                </div>
              );
            })}
          </fieldset>
        ) : form.grupos.length && !plano ? (
          <p className="apoio">Nenhum insumo deste tipo no estoque. Cadastre na tela Estoque, com a compra.</p>
        ) : null}

        <label className="campo">
          {form.tipo === "observacao" ? "Anotação" : "Observação (opcional)"}
          <textarea rows={3} value={form.observacao} onChange={(e) => form.setObservacao(e.target.value)} placeholder={form.tipo === "observacao" ? "Ex.: 2 percevejos por pano de batida na borda leste" : "Ex.: aplicação terceirizada, vento forte à tarde"} />
        </label>

        {lancar.erro ? <p className="aviso aviso--atencao">{lancar.erro.message}</p> : null}
        <div className="acoes">
          <button type="button" className="botao botao--neutro" onClick={() => navegar(voltar)}>
            Cancelar
          </button>
          <button type="submit" className="botao botao--principal" disabled={!form.pronto || lancar.salvando}>
            {lancar.salvando ? "Salvando…" : plano ? "Confirmar no caderno" : "Salvar no caderno"}
          </button>
        </div>
      </form>
    </section>
  );
}
