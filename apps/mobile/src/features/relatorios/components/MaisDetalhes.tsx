import type { Relatorio } from '@talhio/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icone } from '@/shared/components/Icone';
import { cores, fontes } from '@/shared/theme/tokens';

import { CartaoCobertura } from './CartaoCobertura';
import { CartaoEvolucao } from './CartaoEvolucao';
import { CartaoOperacoes } from './CartaoOperacoes';
import { CartaoOperadores } from './CartaoOperadores';
import { CartaoPlanos } from './CartaoPlanos';
import { CartaoTurnos } from './CartaoTurnos';

type Props = { relatorio: Relatorio; aberto: boolean; aoAlternar: () => void };

/**
 * Os cartões de quem quer ir mais fundo, recolhidos numa linha que diz o que há dentro (só o que este relatório tem).
 * Sem nenhum deles, não desenha.
 */
export function MaisDetalhes({ relatorio, aberto, aoAlternar }: Props) {
  const dentro = [
    relatorio.porDia.length > 1 ? 'dia a dia' : null,
    relatorio.porOperacao.some((o) => o.areaHa > 0) ? 'operações' : null,
    relatorio.porOperador.length > 0 ? 'operadores' : null,
    relatorio.porTurno.length > 0 ? 'turnos' : null,
    relatorio.andamentoDosPlanos.length > 0 || (relatorio.andamentoDoPreparo ?? []).length > 0 ? 'planos' : null,
    relatorio.coberturaDosTalhoes.length > 0 ? 'cobertura dos talhões' : null,
  ].filter((nome): nome is string => nome !== null);
  if (dentro.length === 0) return null;
  const lista = dentro.length === 1 ? dentro[0]! : `${dentro.slice(0, -1).join(', ')} e ${dentro.at(-1)}`;
  return (
    <View style={styles.bloco}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: aberto }} onPress={aoAlternar} style={styles.linha}>
        <View style={styles.textos}>
          <Text style={styles.titulo}>{aberto ? 'Menos detalhes' : 'Mais detalhes'}</Text>
          {aberto ? null : <Text style={styles.apoio}>{lista.charAt(0).toUpperCase() + lista.slice(1)}</Text>}
        </View>
        <View style={{ transform: [{ rotate: aberto ? '90deg' : '270deg' }] }}>
          <Icone nome="voltar" cor={cores.textoMedio} tamanho={16} espessura={2.2} />
        </View>
      </Pressable>
      {aberto ? (
        <>
          <CartaoEvolucao relatorio={relatorio} />
          <CartaoOperacoes relatorio={relatorio} />
          <CartaoOperadores relatorio={relatorio} />
          <CartaoTurnos relatorio={relatorio} />
          <CartaoPlanos relatorio={relatorio} />
          <CartaoCobertura relatorio={relatorio} />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bloco: { gap: 14 },
  linha: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 18, borderRadius: 26, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.cartao },
  textos: { flex: 1, gap: 2 },
  titulo: { fontFamily: fontes.rotulo, fontSize: 16, lineHeight: 20, color: cores.texto },
  apoio: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoMedio },
});
