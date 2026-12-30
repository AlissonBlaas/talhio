import { useRouter } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BarraDeStatus } from '@/shared/components/BarraDeStatus';
import { Surgir } from '@/shared/components/animacoes';
import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { Carregando, ErroComTentarDeNovo } from '@/shared/components/estado-tela';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { BarraDeCustos } from '../components/BarraDeCustos';
import { CartaoDoTalhaoDaSafra } from '../components/CartaoDoTalhaoDaSafra';
import { useResumoDaSafra } from '../hooks/useGestao';
import { useTalhoesDaSafra } from '../hooks/useTalhoesDaSafra';
import { reais } from '../textos';
import { gestaoKeys } from '../gestao.keys';

/** Gestão da safra: quanto custou até agora, em que pé está cada talhão e se o estoque dá para o que falta. */
export function GestaoScreen() {
  const router = useRouter();
  const { top, bottom } = useSafeAreaInsets();
  const { resumo, carregando, erro, atualizando, atualizar } = useResumoDaSafra();
  const talhoes = useTalhoesDaSafra(resumo?.talhoes ?? []);

  return (
    <View style={styles.tela}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(bottom, 16) + 16 }} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl progressViewOffset={top} refreshing={atualizando} onRefresh={atualizar} tintColor={cores.milho} />}>
        <CabecalhoTela consultas={[gestaoKeys.resumo()]} voltar titulo="Gestão da safra" subtitulo={resumo ? `Safra ${resumo.safra} · ${resumo.areaHa.toLocaleString('pt-BR')} ha` : 'Caderno de campo, estoque e custos'} />
        <View style={styles.corpo}>
          {carregando ? (
            <Carregando />
          ) : erro || !resumo ? (
            <ErroComTentarDeNovo mensagem="Não consegui abrir a safra agora." aoTentar={atualizar} />
          ) : (
            <>
              <Surgir ordem={0}>
                <View style={styles.papel}>
                  <Text style={styles.rotulo}>Custo da safra até hoje</Text>
                  <View style={styles.numeros}>
                    <View style={styles.numero}>
                      <Text style={styles.grande}>{reais(resumo.custoPorHa)}</Text>
                      <Text style={styles.unidade}>por hectare</Text>
                    </View>
                    <View style={styles.numero}>
                      <Text style={styles.medio}>{reais(resumo.custoTotal)}</Text>
                      <Text style={styles.unidade}>no total</Text>
                    </View>
                  </View>
                  <BarraDeCustos porGrupo={resumo.porGrupo} />
                </View>
              </Surgir>

              <Surgir ordem={1}>
                <View style={styles.fileira}>
                  <Caixa valor={`${resumo.areaPlantadaHa.toLocaleString('pt-BR')} ha`} rotulo={`plantados de ${resumo.areaHa.toLocaleString('pt-BR')}`} />
                  <Caixa valor={resumo.produtividadeScHa !== null ? `${resumo.produtividadeScHa.toLocaleString('pt-BR')} sc/ha` : '—'} rotulo={resumo.areaColhidaHa ? `em ${resumo.areaColhidaHa.toLocaleString('pt-BR')} ha colhidos` : 'nada colhido ainda'} />
                </View>
              </Surgir>

              <Surgir ordem={2}>
                <Pressable accessibilityRole="button" onPress={() => router.push('/gestao/estoque')} style={({ pressed }) => [styles.estoque, resumo.insumosEmFalta > 0 && styles.estoqueAlerta, pressed && { opacity: 0.85 }]}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.estoqueTitulo}>Estoque de insumos</Text>
                    <Text style={styles.estoqueTexto}>
                      {resumo.insumosEmFalta > 0 ? `${resumo.insumosEmFalta} ${resumo.insumosEmFalta === 1 ? 'insumo precisa' : 'insumos precisam'} de compra para o que está planejado` : 'Tudo o que está planejado tem estoque'}
                    </Text>
                  </View>
                  <Text style={styles.seta}>›</Text>
                </Pressable>
              </Surgir>

              <Text style={styles.nota}>
                {resumo.manejosTotal === 0
                  ? 'Nenhum manejo nesta safra ainda. Os planos entram sozinhos no caderno de cada talhão, com a área que as máquinas cobriram.'
                  : `${resumo.manejosAutomaticos} de ${resumo.manejosTotal} manejos vieram sozinhos dos planos, com o consumo estimado pela área que as máquinas cobriram. O resto foi lançado à mão.`}
                {resumo.dieselLitros && resumo.precoDoDiesel === null ? ' O diesel ficou fora do custo: informe o preço em Config.' : ''}
              </Text>

              <Text style={styles.secao}>Talhões</Text>
              {resumo.talhoes.length === 0 ? <Text style={styles.nota}>A fazenda ainda não tem talhões. Importe ou desenhe os talhões para começar o caderno.</Text> : null}
              {resumo.talhoes.length > 0 ? (
                <TextInput
                  value={talhoes.busca}
                  onChangeText={talhoes.setBusca}
                  placeholder="Buscar pelo nome, grupo ou cultura"
                  placeholderTextColor={cores.textoSuave}
                  accessibilityLabel="Buscar talhão"
                  autoCorrect={false}
                  clearButtonMode="while-editing"
                  returnKeyType="search"
                  style={styles.busca}
                />
              ) : null}
              {resumo.talhoes.length > 0 && talhoes.total === 0 ? <Text style={styles.nota}>Nenhum talhão com “{talhoes.busca}”.</Text> : null}
              {talhoes.lista.map((t) => (
                <CartaoDoTalhaoDaSafra key={t.id} talhao={t} aoTocar={() => router.push({ pathname: '/gestao/[id]', params: { id: t.id } })} />
              ))}
              {talhoes.paginas > 1 ? (
                <View style={styles.paginas}>
                  <BotaoDePagina rotulo="‹ Anterior" aoTocar={talhoes.anterior} />
                  <Text style={styles.faixa}>{talhoes.faixa}</Text>
                  <BotaoDePagina rotulo="Próxima ›" aoTocar={talhoes.proxima} />
                </View>
              ) : null}
            </>
          )}
          <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/gestao/passo-a-passo', params: { rever: '1' } })} style={({ pressed }) => [styles.rever, pressed && { opacity: 0.85 }]}>
            <Text style={styles.reverTexto}>Ver passo a passo novamente</Text>
          </Pressable>
        </View>
      </ScrollView>
      <BarraDeStatus sobre="verde" />
    </View>
  );
}

/** Sem `aoTocar` (primeira ou última página), o botão fica apagado. */
function BotaoDePagina({ rotulo, aoTocar }: { rotulo: string; aoTocar?: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !aoTocar }} disabled={!aoTocar} onPress={aoTocar} style={[styles.pagina, !aoTocar && styles.paginaApagada]}>
      <Text style={[styles.paginaTexto, !aoTocar && styles.paginaTextoApagado]}>{rotulo}</Text>
    </Pressable>
  );
}

function Caixa({ valor, rotulo }: { valor: string; rotulo: string }) {
  return (
    <View style={styles.caixa}>
      <Text style={styles.medio}>{valor}</Text>
      <Text style={styles.unidade}>{rotulo}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  corpo: { paddingHorizontal: MARGEM_TELA, paddingTop: 16, gap: 12 },
  papel: { backgroundColor: cores.cartao, borderRadius: 26, borderWidth: 1, borderColor: cores.borda, padding: 18, gap: 14 },
  rotulo: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.textoMedio },
  numeros: { flexDirection: 'row', gap: 16, alignItems: 'flex-end' },
  numero: { flex: 1 },
  grande: { fontFamily: fontes.titulo, fontSize: 34, lineHeight: 38, color: cores.texto },
  medio: { fontFamily: fontes.titulo, fontSize: 22, lineHeight: 27, color: cores.texto },
  unidade: { fontFamily: fontes.regular, fontSize: 13, color: cores.textoSuave },
  fileira: { flexDirection: 'row', gap: 12 },
  caixa: { flex: 1, backgroundColor: cores.cartao, borderRadius: 22, borderWidth: 1, borderColor: cores.borda, padding: 16, gap: 2 },
  estoque: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: cores.primarioSuave, borderRadius: 22, padding: 16, minHeight: 64 },
  estoqueAlerta: { backgroundColor: cores.alertaFundo },
  estoqueTitulo: { fontFamily: fontes.rotulo, fontSize: 16, color: cores.texto },
  estoqueTexto: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 19, color: cores.textoMedio },
  seta: { fontFamily: fontes.titulo, fontSize: 26, color: cores.textoMedio },
  nota: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoSuave, paddingHorizontal: 4 },
  rever: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 18, borderRadius: 22, borderWidth: 1.5, borderColor: cores.bordaForte, marginTop: 16 },
  reverTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.mata },
  secao: { fontFamily: fontes.titulo, fontSize: 20, color: cores.texto, marginTop: 8 },
  busca: { minHeight: 48, borderRadius: 24, borderWidth: 1, borderColor: cores.campoBorda, backgroundColor: cores.campoFundo, paddingHorizontal: 18, fontFamily: fontes.regular, fontSize: 16, color: cores.texto },
  paginas: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  pagina: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: cores.campoBorda, backgroundColor: cores.cartao, alignItems: 'center', justifyContent: 'center' },
  paginaApagada: { borderColor: cores.borda, backgroundColor: cores.fundo },
  paginaTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.texto },
  paginaTextoApagado: { color: cores.desabilitadoTexto },
  faixa: { flex: 1, textAlign: 'center', fontFamily: fontes.medio, fontSize: 13, color: cores.textoSuave },
});
