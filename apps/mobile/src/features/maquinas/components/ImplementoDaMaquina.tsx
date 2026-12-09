import type { Maquina } from '@talhio/shared';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icone } from '@/shared/components/Icone';
import { useSessao } from '@/shared/lib/sessao';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { useImplementos, useMudarImplementos } from '../hooks/useImplementos';
import { resumoDoImplemento } from './ListaDeImplementos';

/**
 * Qual implemento está na máquina. Tocar abre a lista do cadastro: escolher um já define a largura de trabalho e o
 * tipo de operação das passadas da máquina de hoje em diante, sem digitar nada. Só o administrador troca.
 */
export function ImplementoDaMaquina({ maquina, compacto = false }: { maquina: Maquina; compacto?: boolean }) {
  const { bottom } = useSafeAreaInsets();
  const sessao = useSessao();
  const admin = sessao.status === 'logado' && sessao.usuario.papel === 'admin';
  const { implementos } = useImplementos();
  const mudar = useMudarImplementos();
  const [aberto, setAberto] = useState(false);
  // Qual item foi tocado e ainda espera o servidor: ganha o círculo de progresso, e a lista toda trava.
  const [pendente, setPendente] = useState<string | 'nenhum' | null>(null);
  const atual = implementos.find((i) => i.id === maquina.implementoId) ?? null;
  const fechar = () => {
    mudar.limparErro();
    setPendente(null);
    setAberto(false);
  };
  const escolher = (implementoId: string | null) => {
    if (implementoId === (maquina.implementoId ?? null)) return fechar();
    if (mudar.ocupado) return;
    setPendente(implementoId ?? 'nenhum');
    // Otimista: a máquina já mostra a troca, então a folha fecha na hora; se falhar, o valor volta e a folha reabre.
    mudar.colocar({ maquinaId: maquina.id, implementoId }, { onError: () => { setPendente(null); setAberto(true); } });
    setAberto(false);
  };

  return (
    <View style={[styles.linha, compacto && styles.linhaCompacta]}>
      <View style={styles.topo}>
        <Text style={styles.rotulo}>Implemento</Text>
        {admin ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Implemento: ${maquina.implemento ?? 'nenhum'}. Toque para trocar`} disabled={mudar.ocupado} onPress={() => setAberto(true)} style={styles.escolha}>
            <Text style={[styles.valor, maquina.implemento ? null : styles.semValor]} numberOfLines={1}>{mudar.ocupado ? 'Trocando…' : maquina.implemento ?? 'Escolher'}</Text>
            {mudar.ocupado ? (
              <ActivityIndicator size="small" color={cores.mata} />
            ) : (
              <View style={styles.seta}>
                <Icone nome="voltar" cor={cores.textoSuave} tamanho={16} espessura={2.2} />
              </View>
            )}
          </Pressable>
        ) : (
          <Text style={styles.valor} numberOfLines={1}>{maquina.implemento ?? 'Sem implemento'}</Text>
        )}
      </View>
      {compacto && atual && atual.larguraM !== null ? null : (
      <Text style={styles.apoio}>
        {atual ? `${resumoDoImplemento(atual)}. As passadas desta máquina contam como essa operação.${atual.larguraM === null ? ' Ele está sem largura no cadastro: o hectare feito sai por 12 m até alguém informar.' : ''}` : 'Sem implemento escolhido, as passadas são lidas pelo tipo da máquina (trator = plantio).'}
      </Text>
      )}
      <Modal visible={aberto} animationType="slide" presentationStyle="pageSheet" onRequestClose={mudar.ocupado ? undefined : fechar}>
        <View style={[styles.folha, { paddingBottom: Math.max(bottom, 16) }]}>
          <View style={styles.folhaTopo}>
            <Text style={styles.titulo} numberOfLines={1}>Implemento · {maquina.nome}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Fechar" disabled={mudar.ocupado} hitSlop={10} onPress={fechar} style={styles.fechar}>
              <Icone nome="fechar" cor={cores.texto} tamanho={20} espessura={2.2} />
            </Pressable>
          </View>
          {mudar.erro ? <Text accessibilityRole="alert" style={styles.falha}>Não deu para trocar. Confira a internet e tente de novo.</Text> : null}
          <FlatList
            data={implementos}
            keyExtractor={(i) => i.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.itens}
            ListEmptyComponent={<Text style={styles.vazio}>Nenhum implemento cadastrado ainda. Cadastre na aba Implementos, na tela de Máquinas.</Text>}
            renderItem={({ item }) => {
              const escolhido = item.id === maquina.implementoId;
              const emOutra = item.maquinaIds.some((id) => id !== maquina.id);
              return (
                <Pressable accessibilityRole="radio" accessibilityState={{ checked: escolhido }} disabled={mudar.ocupado} onPress={() => escolher(item.id)} style={[styles.item, mudar.ocupado && pendente !== item.id && styles.itemTravado]}>
                  <View style={styles.itemTextos}>
                    <Text style={[styles.itemNome, escolhido && styles.itemEscolhido]} numberOfLines={1}>{item.nome}</Text>
                    <Text style={styles.itemDetalhe} numberOfLines={1}>{resumoDoImplemento(item)}{emOutra ? ' · está em outra máquina (sai de lá)' : ''}</Text>
                  </View>
                  {pendente === item.id && mudar.ocupado ? <ActivityIndicator color={cores.mata} /> : escolhido ? <Icone nome="confere" cor={cores.mata} tamanho={20} espessura={2.6} /> : null}
                </Pressable>
              );
            }}
            ListFooterComponent={
              maquina.implementoId ? (
                <Pressable accessibilityRole="button" disabled={mudar.ocupado} onPress={() => escolher(null)} style={styles.tirar}>
                  {pendente === 'nenhum' && mudar.ocupado ? <ActivityIndicator color={cores.perigo} /> : <Text style={styles.tirarTexto}>Tirar o implemento desta máquina</Text>}
                </Pressable>
              ) : undefined
            }
          />
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  linha: { paddingVertical: 13, gap: 6, borderBottomWidth: 1, borderBottomColor: cores.divisor, marginBottom: -1 },
  // No painel do mapa a linha não tem divisor: quem fecha é o botão de baixo.
  linhaCompacta: { borderBottomWidth: 0, marginBottom: 0, paddingVertical: 4 },
  topo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 16 },
  rotulo: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 18, color: cores.textoMedio },
  escolha: { flexShrink: 1, minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.fundo, paddingLeft: 14, paddingRight: 10, flexDirection: 'row', alignItems: 'center', gap: 6 },
  valor: { flexShrink: 1, fontFamily: fontes.semi, fontSize: 14, lineHeight: 18, color: cores.texto },
  semValor: { color: cores.primario },
  // O ícone "voltar" aponta para a esquerda: virado, indica que abre uma lista.
  seta: { transform: [{ rotate: '-90deg' }] },
  apoio: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 16, color: cores.textoSuave },
  folha: { flex: 1, backgroundColor: cores.fundo, paddingTop: 18, paddingHorizontal: MARGEM_TELA, gap: 12 },
  folhaTopo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  titulo: { flex: 1, fontFamily: fontes.rotulo, fontSize: 20, lineHeight: 26, color: cores.texto },
  fechar: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  falha: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.perigoTexto, backgroundColor: cores.perigoFundo, borderWidth: 1, borderColor: cores.perigoBorda, borderRadius: 22, paddingVertical: 12, paddingHorizontal: 14, overflow: 'hidden' },
  itens: { paddingBottom: 16 },
  item: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: cores.divisor, paddingVertical: 10 },
  itemTravado: { opacity: 0.4 },
  itemTextos: { flex: 1, gap: 2 },
  itemNome: { fontFamily: fontes.medio, fontSize: 16, lineHeight: 20, color: cores.texto },
  itemEscolhido: { fontFamily: fontes.semi, color: cores.mata },
  itemDetalhe: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 16, color: cores.textoSuave },
  vazio: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 20, color: cores.textoMedio, paddingVertical: 18 },
  tirar: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  tirarTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.perigo },
});
