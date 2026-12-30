import { NOME_DO_GRUPO, type GrupoDeInsumo } from '@talhio/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BarraDeStatus } from '@/shared/components/BarraDeStatus';
import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { Carregando, ErroComTentarDeNovo } from '@/shared/components/estado-tela';
import { Opcoes } from '@/shared/components/Opcoes';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { CartaoDoInsumo } from '../components/CartaoDoInsumo';
import { useEstoque, useSouAdmin } from '../hooks/useGestao';
import { emFalta } from '../textos';
import { gestaoKeys } from '../gestao.keys';

type Filtro = GrupoDeInsumo | 'falta' | 'todos';
const FILTROS: { valor: Filtro; rotulo: string }[] = [
  { valor: 'todos', rotulo: 'Todos' },
  { valor: 'falta', rotulo: 'Precisa comprar' },
  ...(['semente', 'fertilizante', 'defensivo', 'outro'] as const).map((g) => ({ valor: g, rotulo: NOME_DO_GRUPO[g] })),
];

/** Estoque de insumos: o saldo de cada um, com as baixas que os manejos deram sozinhos e o que os planos vão tirar. */
export function EstoqueScreen() {
  const router = useRouter();
  const { top, bottom } = useSafeAreaInsets();
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const { insumos, carregando, erro, atualizando, atualizar } = useEstoque();
  const admin = useSouAdmin();
  const lista = insumos.filter((i) => (filtro === 'todos' ? true : filtro === 'falta' ? emFalta(i) : i.grupo === filtro));

  return (
    <View style={styles.tela}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(bottom, 16) + 16 }} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl progressViewOffset={top} refreshing={atualizando} onRefresh={atualizar} tintColor={cores.milho} />}>
        <CabecalhoTela consultas={[gestaoKeys.estoque()]} voltar titulo="Estoque de insumos" subtitulo="Os planos e os lançamentos dão baixa sozinhos" />
        <View style={styles.corpo}>
          <Opcoes opcoes={FILTROS} valor={filtro} aoEscolher={setFiltro} />
          {admin ? (
            <Pressable accessibilityRole="button" onPress={() => router.push('/gestao/compra')} style={styles.novo}>
              <Text style={styles.novoTexto}>Compra de um insumo novo</Text>
            </Pressable>
          ) : null}
          {carregando ? (
            <Carregando />
          ) : erro ? (
            <ErroComTentarDeNovo mensagem="Não consegui abrir o estoque agora." aoTentar={atualizar} />
          ) : lista.length === 0 ? (
            <Text style={styles.vazio}>
              {filtro === 'falta' ? 'Nenhum insumo precisa de compra para o que está planejado.' : insumos.length === 0 ? 'Nenhum insumo ainda. Os produtos e variedades dos planos entram aqui sozinhos; o resto você cadastra na compra.' : 'Nenhum insumo neste grupo.'}
            </Text>
          ) : (
            lista.map((i) => (
              <CartaoDoInsumo
                key={i.id}
                insumo={i}
                aoComprar={admin ? () => router.push({ pathname: '/gestao/compra', params: { insumoId: i.id } }) : undefined}
                aoEditar={admin ? () => router.push({ pathname: '/gestao/insumo', params: { id: i.id } }) : undefined}
                aoCorrigirCompra={admin ? (compraId) => router.push({ pathname: '/gestao/compra', params: { insumoId: i.id, compraId } }) : undefined}
              />
            ))
          )}
        </View>
      </ScrollView>
      <BarraDeStatus sobre="verde" />
    </View>
  );
}

const styles = StyleSheet.create({
  novo: { minHeight: 48, borderRadius: 24, borderWidth: 1, borderColor: cores.bordaForte, alignItems: 'center', justifyContent: 'center' },
  novoTexto: { fontFamily: fontes.semi, fontSize: 15, color: cores.texto },
  tela: { flex: 1, backgroundColor: cores.fundo },
  corpo: { paddingHorizontal: MARGEM_TELA, paddingTop: 16, gap: 12 },
  vazio: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 20, color: cores.textoSuave, textAlign: 'center', marginTop: 24 },
});
