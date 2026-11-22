import type { Plano } from '@talhio/shared';
import { StyleSheet, Text, View } from 'react-native';

import { Surgir } from '@/shared/components/animacoes';
import { cores, fontes } from '@/shared/theme/tokens';

import { quandoEOnde, resumoDoPlano } from '../textos';
import { EnvioAoMonitor } from './EnvioAoMonitor';

/** Confirmação depois de salvar: o que ficou no plano e em que pé está o envio a cada máquina. */
export function PlanoSalvo({ plano }: { plano: Plano }) {
  return (
    <Surgir style={styles.cartao}>
      <Text style={styles.selo}>Plano salvo</Text>
      <Text style={styles.resumo}>{resumoDoPlano(plano)}</Text>
      <Text style={styles.quando}>{quandoEOnde(plano)}</Text>
      <Text style={styles.quando}>{plano.maquinas.map((maquina) => maquina.nome).join(' · ')}</Text>
      <Text style={styles.nota}>Se o plano começa hoje, a tarefa e o talhão já entraram na escala de hoje.</Text>
      <EnvioAoMonitor plano={plano} />
    </Surgir>
  );
}

const styles = StyleSheet.create({
  cartao: { backgroundColor: cores.escuro, borderRadius: 22, padding: 16, gap: 6 },
  selo: { fontFamily: fontes.semi, fontSize: 12, lineHeight: 15, color: cores.destaqueSobreEscuro },
  resumo: { fontFamily: fontes.semi, fontSize: 15, lineHeight: 20, color: cores.textoSobreEscuro },
  quando: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 17, color: cores.textoSobreEscuro, opacity: 0.8 },
  nota: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 17, color: cores.textoSobreEscuro, opacity: 0.8, marginTop: 8 },
});
