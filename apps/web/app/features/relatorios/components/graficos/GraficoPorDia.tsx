import { useState } from "react";

import { diaPorExtenso } from "~/shared/lib/formato";

import { diasComRotulo, marcasDoEixo, rotuloDoDia } from "./escala";
import { useLargura } from "./useLargura";

export type PontoDoDia = { dia: string; valor: number | null };

const ALTURA = 190;
const MARGEM = { cima: 12, direita: 8, baixo: 26, esquerda: 46 };

/**
 * Uma medida por gráfico, uma coluna por dia. Eixo Y com marcas, dias legíveis no eixo X (em período longo pula
 * rótulos em vez de escondê-los todos) e dica ao passar o mouse, tocar ou focar com o teclado. Dia sem leitura
 * (valor nulo) vira um tracejado na base, nunca uma coluna de zero. O dia mais alto fica em milho.
 */
export function GraficoPorDia({ titulo, dias, formatar }: { titulo: string; dias: PontoDoDia[]; formatar: (valor: number) => string }) {
  const [caixa, largura] = useLargura<HTMLDivElement>();
  const [ativo, setAtivo] = useState<number | null>(null);
  const valores = dias.map((d) => d.valor ?? 0);
  const marcas = marcasDoEixo(Math.max(...valores, 0));
  const topo = marcas[marcas.length - 1] ?? 1;
  const util = Math.max(0, largura - MARGEM.esquerda - MARGEM.direita);
  const altura = ALTURA - MARGEM.cima - MARGEM.baixo;
  const faixa = dias.length > 0 ? util / dias.length : 0;
  const larguraDaColuna = Math.min(faixa * 0.72, 30);
  const rotulos = diasComRotulo(dias.length, util);
  // O rótulo traz o mês no primeiro dia mostrado e quando o mês vira (comparando com o último rótulo escrito).
  const textoDoRotulo = new Map<number, string>();
  let anterior: string | null = null;
  for (const i of [...rotulos].sort((a, b) => a - b)) {
    const dia = dias[i]?.dia;
    if (dia === undefined) continue;
    textoDoRotulo.set(i, rotuloDoDia(dia, anterior));
    anterior = dia;
  }
  const maisAlto = valores.indexOf(Math.max(...valores));
  const y = (v: number) => MARGEM.cima + altura - (v / topo) * altura;
  const x = (i: number) => MARGEM.esquerda + faixa * i + faixa / 2;
  const sel = ativo !== null ? dias[ativo] : undefined;
  const resumo = `${titulo}: ${dias.map((d) => `${diaPorExtenso(d.dia)} ${d.valor === null ? "sem leitura" : formatar(d.valor)}`).join("; ")}`;

  return (
    <div className="graf" ref={caixa}>
      {largura > 0 ? (
        <svg width={largura} height={ALTURA} role="group" aria-label={resumo} onPointerLeave={() => setAtivo(null)}>
          {marcas.map((m) => (
            <g key={m}>
              <line className="graf__grade" x1={MARGEM.esquerda} x2={largura - MARGEM.direita} y1={y(m)} y2={y(m)} />
              <text className="graf__marca" x={MARGEM.esquerda - 8} y={y(m)} textAnchor="end" dominantBaseline="middle">
                {formatar(m)}
              </text>
            </g>
          ))}
          {dias.map((d, i) => {
            const cx = x(i);
            const destaque = ativo === null ? i === maisAlto && d.valor !== null && d.valor > 0 : ativo === i;
            return (
              <g key={d.dia} tabIndex={0} aria-label={`${diaPorExtenso(d.dia)}: ${d.valor === null ? "sem leitura" : formatar(d.valor)}`} onFocus={() => setAtivo(i)} onBlur={() => setAtivo(null)} onPointerEnter={() => setAtivo(i)} onPointerDown={() => setAtivo(i)} className="graf__dia">
                <rect className="graf__area-de-toque" x={MARGEM.esquerda + faixa * i} y={MARGEM.cima} width={faixa} height={altura + MARGEM.baixo} />
                {d.valor === null ? (
                  <line className="graf__falha" x1={cx - larguraDaColuna / 2} x2={cx + larguraDaColuna / 2} y1={y(0) - 1} y2={y(0) - 1} />
                ) : (
                  <rect className={destaque ? "graf__coluna graf__coluna--destaque" : "graf__coluna"} x={cx - larguraDaColuna / 2} y={y(d.valor)} width={larguraDaColuna} height={Math.max(2, y(0) - y(d.valor))} rx={Math.min(6, larguraDaColuna / 2)} />
                )}
                {textoDoRotulo.has(i) ? (
                  <text className="graf__marca" x={cx} y={ALTURA - 8} textAnchor="middle">
                    {textoDoRotulo.get(i)}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      ) : null}
      {sel && ativo !== null ? (
        <div className="graf__dica" style={{ left: Math.min(Math.max(x(ativo), 70), Math.max(70, largura - 70)) }} role="status">
          <strong>{diaPorExtenso(sel.dia)}</strong>
          <span>{sel.valor === null ? "sem leitura" : formatar(sel.valor)}</span>
        </div>
      ) : null}
    </div>
  );
}
