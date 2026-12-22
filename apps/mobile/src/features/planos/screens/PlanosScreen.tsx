import type { Plano } from '@talhio/shared';
import { router } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { Carregando, ErroComTentarDeNovo, Vazio } from '@/shared/components/estado-tela';
import { useSouAdmin } from '@/shared/lib/sessao';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { usePlanos } from '../hooks/usePlanos';
import { quandoComeca, tarefaDoPlano } from '../textos';
import { planosKeys } from '../planos.keys';

/** Em uma frase, em que pé está o envio do plano à John Deere. */
function envioDe(plano: Plano): { texto: string; bom: boolean } {
  const talhoes = plano.envioDeere?.talhoes ?? [];
  if (talhoes.length === 0) return { texto: 'Não enviado ao monitor', bom: false };
  const enviados = talhoes.filter((t) => t.estado === 'enviado' && t.situacao !== null);
  if (enviados.length === 0) return { texto: 'Não enviado ao monitor', bom: false };
  if (enviados.length < plano.talhoes.length) return { texto: `${enviados.length} de ${plano.talhoes.length} talhões no Work Planner`, bom: false };
  if (enviados.every((t) => t.situacao === 'COMPLETED')) return { texto: 'Concluído', bom: true };
  if (enviados.some((t) => t.situacao !== 'PLANNED')) return { texto: 'Em execução na máquina', bom: true };
  return { texto: 'No Work Planner', bom: true };
}

/** Os planos já feitos. Tocar em um abre a escala dele, onde também fica o envio ao monitor. */
export function PlanosScreen() {
  const { bottom } = useSafeAreaInsets();
  const admin = useSouAdmin();
  const { planos, carregando, erro, atualizando, atualizar } = usePlanos();
  return (
    <View style={styles.tela}>
      <CabecalhoTela consultas={[planosKeys.lista()]}
        voltar
        titulo="Planos"
        subtitulo="O que foi planejado e o envio ao monitor"
        direita={
          admin ? (
            <Pressable accessibilityRole="button" onPress={() => router.navigate('/novo-plano')} style={styles.novo}>
              <Text style={styles.novoTexto}>Novo plano</Text>
            </Pressable>
          ) : null
        }
      />
      {carregando ? (
        <View style={styles.espera}>
          <Carregando />
        </View>
      ) : erro ? (
        <View style={styles.espera}>
          <ErroComTentarDeNovo mensagem={erro.message} aoTentar={atualizar} />
        </View>
      ) : planos.length === 0 ? (
        <View style={styles.espera}>
          <Vazio>{admin ? 'Nenhum plano ainda. Comece por "Novo plano", aqui em cima.' : 'Nenhum plano ainda.'}</Vazio>
        </View>
      ) : (
        <ScrollView contentContainerStyle={[styles.conteudo, { paddingBottom: Math.max(bottom, 16) + 20 }]} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={atualizar} tintColor={cores.primario} />} showsVerticalScrollIndicator={false}>
          {planos.map((plano) => {
            const envio = envioDe(plano);
            return (
              <Pressable key={plano.id} accessibilityRole="button" accessibilityLabel={`${tarefaDoPlano(plano)}, ${envio.texto}`} onPress={() => router.navigate({ pathname: '/escala-do-plano', params: { planoId: plano.id } })} style={styles.cartao}>
                <Text style={styles.titulo}>{tarefaDoPlano(plano)}</Text>
                <Text style={styles.detalhe} numberOfLines={2}>
                  {plano.talhoes.length > 0 ? plano.talhoes.map((t) => t.nome).join(', ') : 'Talhão apagado'}
                </Text>
                <Text style={styles.detalhe} numberOfLines={2}>
                  {quandoComeca(plano.dataInicio)}
                  {plano.maquinas.length > 0 ? ` · ${plano.maquinas.map((m) => m.nome).join(', ')}` : ''}
                </Text>
                <View style={styles.rodape}>
                  <Text style={[styles.estado, envio.bom ? styles.estadoBom : styles.estadoAtencao]}>{envio.texto}</Text>
                  {/* O mesmo serviço em outro talhão ou de novo: o formulário abre preenchido. */}
                  {admin ? (
                    <Pressable accessibilityRole="button" accessibilityLabel={`Repetir ${tarefaDoPlano(plano)}`} onPress={() => router.navigate({ pathname: '/novo-plano', params: { repetirId: plano.id } })} style={styles.repetir}>
                      <Text style={styles.repetirTexto}>Repetir</Text>
                    </Pressable>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  novo: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, backgroundColor: cores.milho, alignItems: 'center', justifyContent: 'center' },
  novoTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.sobreMilho },
  tela: { flex: 1, backgroundColor: cores.fundo },
  espera: { flex: 1, justifyContent: 'center' },
  conteudo: { paddingHorizontal: MARGEM_TELA, paddingTop: 16, gap: 12 },
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 24, paddingVertical: 14, paddingHorizontal: 16, gap: 4 },
  titulo: { fontFamily: fontes.titulo, fontSize: 18, lineHeight: 22, color: cores.texto },
  detalhe: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 19, color: cores.textoMedio },
  rodape: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  repetir: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  repetirTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.folha },
  estado: { flexShrink: 1, fontFamily: fontes.semi, fontSize: 12, lineHeight: 15, paddingVertical: 4, paddingHorizontal: 10, borderRadius: 11, overflow: 'hidden' },
  estadoBom: { color: cores.sucesso, backgroundColor: cores.sucessoFundo },
  estadoAtencao: { color: cores.alerta, backgroundColor: cores.alertaFundo },
});
