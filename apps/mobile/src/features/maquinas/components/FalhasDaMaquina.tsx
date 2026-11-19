import { StyleSheet, Text, View } from 'react-native';

import { useFalhasDaMaquina } from '@/features/notificacoes';
import { cores, fontes } from '@/shared/theme/tokens';

import { SecaoDados } from './SecaoDados';

const quando = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' });

/**
 * As falhas (códigos de diagnóstico) que a máquina registrou nos últimos dias, agrupadas: a que se repete vem primeiro,
 * com quantas vezes apareceu. Sem falha no período (ou enquanto carrega), a seção não aparece.
 */
export function FalhasDaMaquina({ maquinaId }: { maquinaId: string }) {
  const { falhas, dias } = useFalhasDaMaquina(maquinaId);
  if (falhas.length === 0) return null;
  return (
    <SecaoDados titulo={`Falhas nos últimos ${dias} dias`}>
      {falhas.map((falha) => (
        <View key={falha.texto} style={styles.linha} accessible accessibilityLabel={`${falha.texto}. ${falha.vezes} ${falha.vezes === 1 ? 'vez' : 'vezes'}, a última em ${quando(falha.ultimaEm)}`}>
          <View style={[styles.vezes, falha.vezes > 1 && styles.repetida]}>
            <Text style={[styles.vezesTexto, falha.vezes > 1 && styles.repetidaTexto]}>{falha.vezes}×</Text>
          </View>
          <View style={styles.textos}>
            <Text style={styles.texto}>{falha.texto}</Text>
            <Text style={styles.apoio}>
              {falha.severidade === 'alta' ? 'Grave · ' : ''}última em {quando(falha.ultimaEm)}
            </Text>
          </View>
        </View>
      ))}
    </SecaoDados>
  );
}

const styles = StyleSheet.create({
  linha: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: cores.divisor, marginBottom: -1 },
  vezes: { minWidth: 40, height: 28, borderRadius: 14, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.divisor },
  repetida: { backgroundColor: cores.milho },
  vezesTexto: { fontFamily: fontes.rotulo, fontSize: 13, color: cores.textoMedio },
  repetidaTexto: { color: cores.sobreMilho },
  textos: { flex: 1, gap: 2 },
  texto: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 19, color: cores.texto },
  apoio: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 16, color: cores.textoSuave },
});
