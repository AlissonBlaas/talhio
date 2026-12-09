import type { Relatorio } from '@talhio/shared';
import { StyleSheet, Text } from 'react-native';

import { Surgir } from '@/shared/components/animacoes';
import { hectares, horasMinutos, litros } from '@/shared/lib/format';
import { cores, fontes } from '@/shared/theme/tokens';

import { GraficoPorDia } from './graficos/GraficoPorDia';

/**
 * Dia a dia do período, uma medida por gráfico (área, horas, parado e diesel). Só aparece com 2 dias ou mais; medida
 * sem nenhum valor no período não ganha gráfico. Tocar numa coluna mostra o dia e o valor.
 */
export function CartaoEvolucao({ relatorio }: { relatorio: Relatorio }) {
  const dias = relatorio.porDia;
  if (dias.length < 2) return null;
  const medidas = [
    { titulo: 'Área por dia', dias: dias.map((d) => ({ dia: d.dia, valor: d.areaHa })), formatar: hectares },
    { titulo: 'Horas de máquina por dia', dias: dias.map((d) => ({ dia: d.dia, valor: d.horas })), formatar: horasMinutos },
    { titulo: 'Tempo parado por dia (min)', dias: dias.map((d) => ({ dia: d.dia, valor: d.paradoMin })), formatar: (v: number) => `${Math.round(v)} min` },
    { titulo: 'Diesel por dia', dias: dias.map((d) => ({ dia: d.dia, valor: d.litros })), formatar: litros },
  ].filter((m) => m.dias.some((d) => (d.valor ?? 0) > 0));
  if (medidas.length === 0) return null;
  return (
    <Surgir ordem={6} style={styles.cartao}>
      <Text style={styles.titulo}>Dia a dia</Text>
      {medidas.map((m) => (
        <GraficoPorDia key={m.titulo} titulo={m.titulo} dias={m.dias} formatar={m.formatar} />
      ))}
      <Text style={styles.nota}>Toque numa coluna para ver o dia. Traço na base = dia sem leitura.</Text>
    </Surgir>
  );
}

const styles = StyleSheet.create({
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 26, paddingVertical: 16, paddingHorizontal: 18, gap: 16 },
  titulo: { fontFamily: fontes.titulo, fontSize: 20, lineHeight: 24, color: cores.texto },
  nota: { fontFamily: fontes.regular, fontSize: 11, lineHeight: 15, color: cores.textoSuave },
});
