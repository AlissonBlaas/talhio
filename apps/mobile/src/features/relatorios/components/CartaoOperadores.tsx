import type { Relatorio } from '@talhio/shared';
import { StyleSheet, Text, View } from 'react-native';

import { Surgir } from '@/shared/components/animacoes';
import { hectares, horasMinutos } from '@/shared/lib/format';
import { cores, fontes } from '@/shared/theme/tokens';

import { duracao } from '../textos';

const numero = (valor: number, casas = 1) => valor.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const semTipo = (nome: string) => nome.replace(/^(Trator|Pulverizador|Colheitadeira)\s+/, '');

/**
 * O período visto por operador, pela escala: cada dia de máquina vai para quem estava escalado nela. Só entram os dias
 * em que a máquina teve um operador só (o dado da máquina é do dia inteiro). Sem escala no período, não desenha.
 * É para apontar diferenças e conversar, não para dar nota: máquinas e serviços diferentes mudam o resultado.
 */
export function CartaoOperadores({ relatorio }: { relatorio: Relatorio }) {
  const operadores = relatorio.porOperador;
  if (operadores.length === 0) return null;
  const { diasDivididos, diasSemEscala } = relatorio.foraDosOperadores;
  const fora = [diasDivididos > 0 ? `${diasDivididos} com mais de um operador` : null, diasSemEscala > 0 ? `${diasSemEscala} sem escala` : null].filter(Boolean);

  return (
    <Surgir ordem={7} style={styles.cartao}>
      <Text style={styles.titulo}>Por operador</Text>
      {operadores.map((o, indice) => {
        const medidas = [
          o.consumoLPorHa !== null ? `${numero(o.consumoLPorHa)} L/ha` : o.consumoLPorHora !== null ? `${numero(o.consumoLPorHora)} L/h` : null,
          o.rendimento !== null ? `${numero(o.rendimento)} ha/h` : null,
          o.paradoMin > 0 ? `${duracao(o.paradoMin)} parado` : null,
          o.litrosOciosos !== null && o.litrosOciosos > 0 ? `${o.litrosOciosos} L em marcha lenta` : null,
        ].filter(Boolean);
        return (
          <View key={o.operador} style={[styles.linha, indice > 0 && styles.separada]} accessible>
            <View style={styles.topo}>
              <Text style={styles.nome} numberOfLines={1}>
                {o.operador}
              </Text>
              <Text style={styles.total}>
                {o.areaHa > 0 ? `${hectares(o.areaHa)} · ` : ''}
                {horasMinutos(o.horas)}
              </Text>
            </View>
            <Text style={styles.apoio} numberOfLines={2}>
              {o.dias} {o.dias === 1 ? 'dia' : 'dias'} · {o.maquinas.map(semTipo).join(', ')}
            </Text>
            {medidas.length > 0 ? <Text style={styles.medidas}>{medidas.join(' · ')}</Text> : null}
          </View>
        );
      })}
      <Text style={styles.nota}>
        Pela escala: conta os dias em que a máquina teve um operador só. Máquinas e serviços diferentes mudam o resultado.
        {fora.length > 0 ? ` Ficaram de fora ${fora.join(' e ')} (dias de máquina).` : ''}
      </Text>
    </Surgir>
  );
}

const styles = StyleSheet.create({
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 26, paddingVertical: 16, paddingHorizontal: 18, gap: 10 },
  titulo: { fontFamily: fontes.titulo, fontSize: 20, lineHeight: 24, color: cores.texto },
  linha: { gap: 2 },
  separada: { paddingTop: 10, borderTopWidth: 1, borderTopColor: cores.divisor },
  topo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  nome: { flex: 1, fontFamily: fontes.semi, fontSize: 15, lineHeight: 20, color: cores.texto },
  total: { fontFamily: fontes.semi, fontSize: 14, lineHeight: 20, color: cores.texto },
  apoio: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 16, color: cores.textoSuave },
  medidas: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoMedio },
  nota: { fontFamily: fontes.regular, fontSize: 11, lineHeight: 15, color: cores.textoSuave },
});
