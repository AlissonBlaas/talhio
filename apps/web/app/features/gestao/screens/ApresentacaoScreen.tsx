import { useEffect, type ReactNode } from "react";

import { PrecoDoDiesel } from "~/features/ajustes";
import { Icone } from "~/shared/components/Icone";

import { ComprasQueFaltam } from "../components/comecar/ComprasQueFaltam";
import { IlustracaoDaBaixa, IlustracaoDaSafra, IlustracaoDoCaderno, IlustracaoDoCusto, IlustracaoDoWhatsapp } from "../components/comecar/Ilustracoes";
import { Passadas } from "../components/comecar/Passadas";
import { SituacaoDoWhatsapp } from "../components/comecar/SituacaoDoWhatsapp";
import { useApresentacao } from "../hooks/useApresentacao";
import "../apresentacao.css";

type Passo = { curto: string; rotulo: string; titulo: string; texto: ReactNode; lado: (passo: number) => ReactNode; ladoClaro?: boolean };

const PASSOS: Passo[] = [
  {
    curto: "Boas-vindas",
    rotulo: "Gestão da safra",
    titulo: "A safra inteira num lugar só, sem planilha",
    texto: (
      <>
        <p>Quanto a lavoura já custou por hectare, o que foi feito em cada talhão e se o estoque dá para o que ainda falta fazer.</p>
        <p>O Talhio monta quase tudo sozinho com o que as máquinas e os planos já mostram. Em seis passos a gente mostra como, e no quarto você já deixa a gestão funcionando.</p>
      </>
    ),
    lado: () => <IlustracaoDaSafra />,
  },
  {
    curto: "Caderno do talhão",
    rotulo: "Caderno do talhão",
    titulo: "O caderno de cada talhão se escreve sozinho",
    texto: (
      <>
        <p>Todo plano que você cria no Talhio entra no caderno do talhão. A área feita é medida pelo caminho das máquinas: ninguém precisa anotar.</p>
        <p>O que não passa por plano, como uma anotação de campo ou um serviço de terceiro, você lança à mão em “Lançar manejo”.</p>
        <p className="apresentacao__dica">
          <span className="traco traco--cheio" /> feito <span className="traco traco--tracejado" /> planejado
        </p>
      </>
    ),
    lado: () => <IlustracaoDoCaderno />,
  },
  {
    curto: "Baixa do estoque",
    rotulo: "Estoque de insumos",
    titulo: "O estoque baixa conforme as máquinas trabalham",
    texto: (
      <>
        <p>A dose que está no plano vezes a área que as máquinas já fizeram: é isso que sai do estoque. Enquanto ninguém confere, o número vem com “≈”, de estimado.</p>
        <p>Terminou o serviço? Em “Confirmar o que foi feito” você coloca quanto foi usado de verdade, e a estimativa é trocada pelo número certo.</p>
      </>
    ),
    lado: () => <IlustracaoDaBaixa />,
  },
  {
    curto: "Lançar as compras",
    rotulo: "Primeiro passo",
    titulo: "Comece lançando as compras dos insumos",
    texto: (
      <>
        <p>O Talhio só sabe quanto tem no galpão depois que a compra é lançada. A partir dela ele mostra o saldo e avisa quando o que está planejado vai faltar.</p>
        <p>Basta a quantidade. Com o preço, o custo por hectare também passa a contar esse insumo.</p>
      </>
    ),
    lado: (passo) => <ComprasQueFaltam passo={passo} />,
    ladoClaro: true,
  },
  {
    curto: "Custo por hectare",
    rotulo: "Custos",
    titulo: "O custo por hectare aparece sozinho",
    texto: (
      <>
        <p>Cada insumo usado entra pelo preço médio das compras. O diesel que as máquinas gastaram entra pelo preço do litro.</p>
        <p>O resultado aparece por talhão e na safra toda. Insumo sem preço e diesel sem preço ficam de fora da conta, nunca entram como zero.</p>
      </>
    ),
    lado: () => (
      <div className="apresentacao__diesel">
        <IlustracaoDoCusto />
        <PrecoDoDiesel />
      </div>
    ),
    ladoClaro: true,
  },
  {
    curto: "WhatsApp",
    rotulo: "No grupo da fazenda",
    titulo: "E o estoque chega pronto no WhatsApp",
    texto: (
      <>
        <p>Junto com o relatório, vai uma mensagem com os insumos: quanto foi usado, quanto sobrou e o que vai faltar. Vale para o botão de enviar, para a IA e para o resumo automático de segunda-feira.</p>
        <SituacaoDoWhatsapp />
      </>
    ),
    lado: () => <IlustracaoDoWhatsapp />,
  },
];

/**
 * Apresentação da Gestão da safra, passo a passo, para quem abre pela primeira vez (ou pede para ver de novo). Os
 * desenhos são exemplos; o passo das compras e o do diesel já usam os dados da fazenda, para a pessoa sair daqui com a
 * gestão funcionando. Setas do teclado andam entre os passos.
 */
export function ApresentacaoScreen() {
  const { passo, irPara, concluir, primeiro, ultimo } = useApresentacao(PASSOS.length);
  const atual = PASSOS[passo - 1] ?? PASSOS[0]!;

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement | null;
      if (alvo?.closest("input, select, textarea")) return;
      if (e.key === "ArrowRight") irPara(passo + 1);
      if (e.key === "ArrowLeft") irPara(passo - 1);
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [passo, irPara]);

  return (
    <section className="tela apresentacao">
      <div className="apresentacao__topo">
        <Passadas passos={PASSOS.map((p) => p.curto)} atual={passo} aoEscolher={irPara} />
        <span className="apresentacao__contagem">
          {passo} de {PASSOS.length}
        </span>
        <button type="button" className="elo elo--discreto" onClick={concluir}>
          Pular apresentação
        </button>
      </div>

      <div className="apresentacao__corpo" key={passo}>
        <div className="apresentacao__texto">
          <span className="rotulo">{atual.rotulo}</span>
          <h1>{atual.titulo}</h1>
          {atual.texto}
        </div>
        <div className={`apresentacao__lado${atual.ladoClaro ? " apresentacao__lado--claro" : ""}`}>{atual.lado(passo)}</div>
      </div>

      <div className="apresentacao__rodape">
        {primeiro ? (
          <button type="button" className="botao botao--neutro" onClick={concluir}>
            Agora não
          </button>
        ) : (
          <button type="button" className="botao botao--neutro" onClick={() => irPara(passo - 1)}>
            <Icone nome="voltar" tamanho={18} espessura={2.2} /> Voltar
          </button>
        )}
        {ultimo ? (
          <button type="button" className="botao botao--principal" onClick={concluir}>
            Abrir a Gestão da safra
          </button>
        ) : (
          <button type="button" className="botao botao--principal" onClick={() => irPara(passo + 1)}>
            {primeiro ? "Começar" : "Continuar"} <span aria-hidden="true">→</span>
          </button>
        )}
      </div>
    </section>
  );
}
