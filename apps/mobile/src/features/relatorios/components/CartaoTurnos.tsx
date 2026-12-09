import type { Relatorio } from '@talhio/shared';
import { StyleSheet, Text, View } from 'react-native';

import { Surgir } from '@/shared/components/animacoes';
import { hectares, horasMinutos } from '@/shared/lib/format';
import { cores, fontes } from '@/shared/theme/tokens';

const NOME = { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite' } as const;
const HORARIO = { manha: '5h às 12h', tarde: '12h às 18h', noite: '18h às 5h' } as const;
const numero = (valor: number) => valor.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/**
 * Manhã, tarde e noite lado a lado: horas trabalhando, hectares, rendimento e quanto do tempo ligado foi com a máquina
 * parada. Vem do caminho das máquinas, somando os dias que têm essa separação guardada. Sem nenhum, não desenha.
 */
export function CartaoTurnos({ relatorio }: { relatorio: Relatorio }) {
  const turnos = relatorio.porTurno;
  if (turnos.length === 0) return null;
  const total = (t: (typeof turnos)[number]) => t.trabalhandoH + t.ociosoH + t.transporteH;
  return (
    <Surgir ordem={8} style={styles.cartao}>
      <Text style={styles.titulo}>Por turno</Text>
      {turnos.filter((t) => total(t) > 0).map((t) => (
        <View key={t.turno} style={styles.bloco} accessible accessibilityLabel={`${NOME[t.turno]}: ${horasMinutos(t.trabalhandoH)} trabalhando, ${hectares(t.areaHa)}`}>
          <View style={styles.topo}>
            <Text style={styles.nome}>
              {NOME[t.turno]} <Text style={styles.horario}>{HORARIO[t.turno]}</Text>
            </Text>
            <Text style={styles.valor}>{horasMinutos(t.trabalhandoH)}</Text>
          </View>
          <View style={styles.trilho}>
            <View style={{ flex: Math.max(t.trabalhandoH, 0.001), backgroundColor: cores.folha }} />
            <View style={{ flex: Math.max(t.ociosoH, 0.001), backgroundColor: cores.milho }} />
            <View style={{ flex: Math.max(t.transporteH, 0.001), backgroundColor: cores.semSinal }} />
          </View>
          <Text style={styles.legenda}>
            Trabalhando {horasMinutos(t.trabalhandoH)} · parada {horasMinutos(t.ociosoH)} · transporte {horasMinutos(t.transporteH)}
          </Text>
          <Text style={styles.apoio}>
            {[t.areaHa > 0 ? hectares(t.areaHa) : null, t.rendimento !== null ? `${numero(t.rendimento)} ha/h` : null, t.parteOciosaPct !== null ? `${t.parteOciosaPct}% do tempo ligada e parada` : null].filter(Boolean).join(' · ')}
          </Text>
        </View>
      ))}
      <Text style={styles.nota}>Pelo caminho das máquinas, nos dias que têm essa separação guardada. Barra: verde trabalhando, amarelo parada, cinza transporte.</Text>
    </Surgir>
  );
}

const styles = StyleSheet.create({
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 26, paddingVertical: 16, paddingHorizontal: 18, gap: 12 },
  titulo: { fontFamily: fontes.titulo, fontSize: 20, lineHeight: 24, color: cores.texto },
  bloco: { gap: 6 },
  topo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  nome: { fontFamily: fontes.semi, fontSize: 15, lineHeight: 20, color: cores.texto },
  horario: { fontFamily: fontes.regular, fontSize: 12, color: cores.textoSuave },
  valor: { fontFamily: fontes.semi, fontSize: 14, lineHeight: 20, color: cores.texto },
  trilho: { height: 10, borderRadius: 5, backgroundColor: cores.divisor, overflow: 'hidden', flexDirection: 'row' },
  legenda: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 16, color: cores.textoSuave },
  apoio: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoMedio },
  nota: { fontFamily: fontes.regular, fontSize: 11, lineHeight: 15, color: cores.textoSuave },
});
