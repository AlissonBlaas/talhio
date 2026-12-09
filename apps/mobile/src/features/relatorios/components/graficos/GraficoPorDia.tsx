import { useState } from 'react';
import { StyleSheet, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Svg, { G, Line, Rect, Text as TextoSvg } from 'react-native-svg';

import { cores, fontes } from '@/shared/theme/tokens';

import { diasComRotulo, marcasDoEixo, rotuloDoDia } from './escala';

export type PontoDoDia = { dia: string; valor: number | null };

const ALTURA = 150;
const MARGEM = { cima: 8, direita: 4, baixo: 22, esquerda: 38 };
const diaCurto = (dia: string) => new Date(`${dia}T12:00:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '');
const numeroDoEixo = (valor: number) => valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

type Props = {
  titulo: string;
  dias: PontoDoDia[];
  /** O valor por extenso, com unidade, para a linha embaixo do gráfico. */
  formatar: (valor: number) => string;
};

/**
 * Uma medida por gráfico, uma coluna por dia. Eixo Y com marcas, dias legíveis (em período longo pula rótulos) e,
 * ao tocar ou arrastar o dedo, o dia e o valor aparecem na linha embaixo. Sem toque, ela mostra o dia mais alto
 * (em milho). Dia sem leitura (nulo) vira um tracejado na base, nunca uma coluna de zero.
 */
export function GraficoPorDia({ titulo, dias, formatar }: Props) {
  const [largura, setLargura] = useState(0);
  const [ativo, setAtivo] = useState<number | null>(null);
  const valores = dias.map((d) => d.valor ?? 0);
  const maisAlto = valores.indexOf(Math.max(...valores));
  const marcas = marcasDoEixo(Math.max(...valores, 0));
  const topo = marcas[marcas.length - 1] ?? 1;
  const util = Math.max(0, largura - MARGEM.esquerda - MARGEM.direita);
  const altura = ALTURA - MARGEM.cima - MARGEM.baixo;
  const faixa = dias.length > 0 ? util / dias.length : 0;
  const larguraDaColuna = Math.min(faixa * 0.7, 26);
  const y = (v: number) => MARGEM.cima + altura - (v / topo) * altura;
  const x = (i: number) => MARGEM.esquerda + faixa * i + faixa / 2;

  const rotulos = new Map<number, string>();
  let anterior: string | null = null;
  for (const i of [...diasComRotulo(dias.length, util)].sort((a, b) => a - b)) {
    const dia = dias[i]?.dia;
    if (dia === undefined) continue;
    rotulos.set(i, rotuloDoDia(dia, anterior));
    anterior = dia;
  }

  const escolher = (e: GestureResponderEvent) => {
    if (faixa <= 0) return;
    const i = Math.floor((e.nativeEvent.locationX - MARGEM.esquerda) / faixa);
    if (i >= 0 && i < dias.length) setAtivo(i);
  };
  const mostrado = ativo ?? maisAlto;
  const sel = dias[mostrado];
  const legenda = !sel ? '' : sel.valor === null ? `${diaCurto(sel.dia)}: sem leitura` : `${ativo === null ? 'Maior dia, ' : ''}${diaCurto(sel.dia)}: ${formatar(sel.valor)}`;

  return (
    <View style={styles.bloco} accessible accessibilityLabel={`${titulo}. ${legenda}`}>
      <Text style={styles.titulo}>{titulo}</Text>
      <View onLayout={(e: LayoutChangeEvent) => setLargura(Math.round(e.nativeEvent.layout.width))} onStartShouldSetResponder={() => true} onResponderGrant={escolher} onResponderMove={escolher} style={{ height: ALTURA }}>
        {largura > 0 ? (
          <Svg width={largura} height={ALTURA} pointerEvents="none">
            {marcas.map((m) => (
              <G key={m}>
                <Line x1={MARGEM.esquerda} x2={largura - MARGEM.direita} y1={y(m)} y2={y(m)} stroke={cores.divisor} strokeWidth={1} />
                <TextoSvg x={MARGEM.esquerda - 6} y={y(m) + 4} fontSize={11} fontFamily={fontes.regular} fill={cores.textoSuave} textAnchor="end">
                  {numeroDoEixo(m)}
                </TextoSvg>
              </G>
            ))}
            {dias.map((d, i) =>
              d.valor === null ? (
                <Line key={d.dia} x1={x(i) - larguraDaColuna / 2} x2={x(i) + larguraDaColuna / 2} y1={y(0) - 1} y2={y(0) - 1} stroke={cores.textoSuave} strokeWidth={2} strokeDasharray="3 3" strokeLinecap="round" />
              ) : (
                <Rect key={d.dia} x={x(i) - larguraDaColuna / 2} y={y(d.valor)} width={larguraDaColuna} height={Math.max(2, y(0) - y(d.valor))} rx={Math.min(5, larguraDaColuna / 2)} fill={i === mostrado ? cores.milho : cores.folha} />
              ),
            )}
            {[...rotulos].map(([i, texto]) => (
              <TextoSvg key={`r${i}`} x={x(i)} y={ALTURA - 6} fontSize={11} fontFamily={fontes.regular} fill={cores.textoSuave} textAnchor="middle">
                {texto}
              </TextoSvg>
            ))}
          </Svg>
        ) : null}
      </View>
      <Text style={styles.legenda}>{legenda}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bloco: { gap: 4 },
  titulo: { fontFamily: fontes.semi, fontSize: 15, lineHeight: 20, color: cores.texto },
  legenda: { fontFamily: fontes.medio, fontSize: 13, lineHeight: 18, color: cores.textoMedio },
});
