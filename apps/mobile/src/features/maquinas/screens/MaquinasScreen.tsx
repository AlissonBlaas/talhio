import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { Surgir } from '@/shared/components/animacoes';
import { useAlturaDaBarra } from '@/shared/components/BarraDeAbas';
import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { Carregando, ErroComTentarDeNovo, Vazio } from '@/shared/components/estado-tela';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { FiltroStatus } from '../components/FiltroStatus';
import { ListaDeImplementos } from '../components/ListaDeImplementos';
import { MaquinaCard } from '../components/MaquinaCard';
import { useMaquinas } from '../hooks/useMaquinas';
import { maquinasKeys } from '../maquinas.keys';

const ABAS = [
  { valor: 'maquinas', rotulo: 'Máquinas' },
  { valor: 'implementos', rotulo: 'Implementos' },
] as const;

// Camada de apresentação: só desenha. Busca, filtro e contagem vêm do hook.
export function MaquinasScreen() {
  const { maquinas, todas, filtro, setFiltro, carregando, erro, atualizando, atualizar } = useMaquinas();
  const router = useRouter();
  const alturaBarra = useAlturaDaBarra();

  // As duas abas da tela: as máquinas e o cadastro de implementos da fazenda.
  // `?aba=implementos` (atalho da Config > Cadastros) abre direto nos implementos.
  const { aba: abaPedida } = useLocalSearchParams<{ aba?: string }>();
  const [aba, setAba] = useState<'maquinas' | 'implementos'>(abaPedida === 'implementos' ? 'implementos' : 'maquinas');
  useEffect(() => {
    if (abaPedida === 'implementos') setAba('implementos');
  }, [abaPedida]);

  return (
    <View style={styles.tela}>
      <CabecalhoTela consultas={[aba === 'maquinas' ? maquinasKeys.lista() : maquinasKeys.implementos()]} titulo="Máquinas" subtitulo={aba === 'maquinas' ? 'Toque numa máquina para ver o detalhe' : 'O que cada implemento faz e em qual máquina está'}>
        <View style={styles.abas} accessibilityRole="tablist">
          {ABAS.map((opcao) => {
            const ativa = opcao.valor === aba;
            return (
              <Pressable key={opcao.valor} accessibilityRole="tab" accessibilityState={{ selected: ativa }} onPress={() => setAba(opcao.valor)} style={[styles.aba, ativa && styles.abaAtiva]}>
                <Text style={[styles.abaTexto, ativa && styles.abaTextoAtivo]}>{opcao.rotulo}</Text>
              </Pressable>
            );
          })}
        </View>
        {aba === 'maquinas' ? <FiltroStatus valor={filtro} aoMudar={setFiltro} /> : null}
      </CabecalhoTela>
      {aba === 'implementos' ? (
        <ListaDeImplementos maquinas={todas} />
      ) : carregando ? (
        <Carregando />
      ) : erro ? (
        <ErroComTentarDeNovo mensagem={erro.message} aoTentar={atualizar} />
      ) : (
        <>
          <FlatList
            data={maquinas}
            keyExtractor={(m) => m.id}
            renderItem={({ item, index }) => (
          <Surgir ordem={index}>
            <MaquinaCard maquina={item} aoTocar={() => router.navigate({ pathname: '/maquina/[id]', params: { id: item.id } })} />
          </Surgir>
        )}
            style={styles.lista}
            contentContainerStyle={[styles.listaConteudo, { paddingBottom: alturaBarra + 16 }]}
            showsVerticalScrollIndicator={false}
            refreshControl={<RefreshControl refreshing={atualizando} onRefresh={atualizar} tintColor={cores.milho} />}
            ListEmptyComponent={<Vazio>Nenhuma máquina neste filtro.</Vazio>}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  abas: { flexDirection: 'row', backgroundColor: 'rgba(241,242,236,0.14)', borderRadius: 999, padding: 4, gap: 4 },
  aba: { flex: 1, height: 40, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  abaAtiva: { backgroundColor: cores.textoSobreEscuro },
  abaTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.textoSobreEscuro },
  abaTextoAtivo: { color: cores.sobreMilho },
  lista: { flex: 1 },
  listaConteudo: { paddingHorizontal: MARGEM_TELA, paddingTop: 16, gap: 12, flexGrow: 1 },
});
