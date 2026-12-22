import { useRouter } from 'expo-router';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { tarefaDoPlano, usePlanos } from '@/features/planos';
import { useTalhoes } from '@/features/talhoes';
import { useSouAdmin } from '@/shared/lib/sessao';
import { cores, fontes } from '@/shared/theme/tokens';

/**
 * O que se começa daqui: um plano novo ou o último de novo. Fazenda ainda sem talhão vê o que vem antes disso
 * (importar ou desenhar). Só para o administrador: quem consulta não cria nada.
 */
export const AcoesRapidas = memo(function AcoesRapidas() {
  // Quem só consulta não chega nem a pedir a lista de planos.
  return useSouAdmin() ? <Acoes /> : null;
});

function Acoes() {
  const router = useRouter();
  const { talhoes, carregando, erro } = useTalhoes();
  const ultimo = usePlanos().planos[0];
  if (!carregando && !erro && talhoes.length === 0) {
    return (
      <View style={styles.linha}>
        <Botao variant="primaria" rotulo="Importar talhões" onPress={() => router.navigate('/importar')} />
        <Botao variant="secundaria" rotulo="Desenhar talhão" onPress={() => router.navigate('/novo-talhao')} />
      </View>
    );
  }
  return (
    <View style={styles.linha}>
      <Botao variant="primaria" rotulo="Novo plano" onPress={() => router.navigate('/novo-plano')} />
      {ultimo ? <Botao variant="secundaria" rotulo="Repetir o último" descricao={`Repetir o último plano: ${tarefaDoPlano(ultimo)}`} onPress={() => router.navigate({ pathname: '/novo-plano', params: { repetirId: ultimo.id } })} /> : null}
    </View>
  );
}

function Botao({ variant, rotulo, descricao, onPress }: { variant: 'primaria' | 'secundaria'; rotulo: string; descricao?: string; onPress: () => void }) {
  const primaria = variant === 'primaria';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={descricao ?? rotulo} onPress={onPress} style={[styles.botao, primaria ? styles.primaria : styles.secundaria]}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.rotulo, { color: primaria ? cores.sobreMilho : cores.mata }]}>
        {rotulo}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  linha: { flexDirection: 'row', gap: 10 },
  botao: { flex: 1, minHeight: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  primaria: { backgroundColor: cores.milho },
  secundaria: { borderWidth: 2, borderColor: cores.mata },
  rotulo: { fontFamily: fontes.rotulo, fontSize: 18, lineHeight: 22 },
});
