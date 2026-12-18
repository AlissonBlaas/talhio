import { NOME_DO_GRUPO, type GrupoDeInsumo } from '@talhio/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { Carregando, ErroComTentarDeNovo } from '@/shared/components/estado-tela';
import { Opcoes } from '@/shared/components/Opcoes';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { AvisoDeExemplo } from '../components/AvisoDeExemplo';
import { CartaoDoInsumo } from '../components/CartaoDoInsumo';
import { useEstoque } from '../hooks/useGestao';
import { emFalta } from '../textos';

type Filtro = GrupoDeInsumo | 'falta' | 'todos';
const FILTROS: { valor: Filtro; rotulo: string }[] = [
  { valor: 'todos', rotulo: 'Todos' },
  { valor: 'falta', rotulo: 'Precisa comprar' },
  ...(['semente', 'fertilizante', 'defensivo', 'combustivel'] as const).map((g) => ({ valor: g, rotulo: NOME_DO_GRUPO[g] })),
];

/** Estoque de insumos: o saldo de cada um, com as baixas que os manejos deram sozinhos e o que os planos vão tirar. */
export function EstoqueScreen() {
  const router = useRouter();
  const { bottom } = useSafeAreaInsets();
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const { insumos, carregando, erro, atualizando, atualizar } = useEstoque();
  const lista = insumos.filter((i) => (filtro === 'todos' ? true : filtro === 'falta' ? emFalta(i) : i.grupo === filtro));

  return (
    <View style={styles.tela}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(bottom, 16) + 16 }} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={atualizar} tintColor={cores.milho} />}>
        <CabecalhoTela voltar titulo="Estoque de insumos" subtitulo="Cada manejo dá baixa sozinho" />
        <View style={styles.corpo}>
          <AvisoDeExemplo />
          <Opcoes opcoes={FILTROS} valor={filtro} aoEscolher={setFiltro} />
          {carregando ? (
            <Carregando />
          ) : erro ? (
            <ErroComTentarDeNovo mensagem="Não consegui abrir o estoque agora." aoTentar={atualizar} />
          ) : lista.length === 0 ? (
            <Text style={styles.vazio}>{filtro === 'falta' ? 'Nenhum insumo precisa de compra para o que está planejado.' : 'Nenhum insumo neste grupo.'}</Text>
          ) : (
            lista.map((i) => <CartaoDoInsumo key={i.id} insumo={i} aoComprar={() => router.push({ pathname: '/gestao/compra', params: { insumoId: i.id } })} />)
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  corpo: { paddingHorizontal: MARGEM_TELA, paddingTop: 16, gap: 12 },
  vazio: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 20, color: cores.textoSuave, textAlign: 'center', marginTop: 24 },
});
