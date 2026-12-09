import { filtrarPorTexto } from '@talhio/shared';
import { memo, useCallback, useDeferredValue, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icone } from '@/shared/components/Icone';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

/** Um item da lista. `outrosNomes` também entram na busca (nome técnico, apelido); `detalhe` aparece à direita. */
export type OpcaoDeBusca = { chave: string; rotulo: string; outrosNomes?: string[]; detalhe?: string };

type Props = {
  rotulo: string;
  /** O texto do item escolhido; nulo = nada escolhido. */
  valor: string | null;
  /** A chave do item escolhido, quando dois itens podem ter o mesmo texto (dois talhões com o mesmo nome). */
  escolhida?: string | null;
  opcoes: OpcaoDeBusca[];
  /** Nulo = a pessoa limpou a escolha. */
  aoEscolher: (opcao: OpcaoDeBusca | null) => void;
  /** Como está a lista: pronta, ainda chegando do servidor ou não veio (aí aparece "Tentar de novo"). */
  estado?: 'pronto' | 'carregando' | 'falhou';
  aoTentarDeNovo?: () => void;
  /** Mensagem de erro do formulário; presente, o campo fica vermelho. */
  erro?: string | null;
  textos: { titulo: string; buscar: string; escolher: string };
  /**
   * Com ela, a lista aceita um nome NOVO: digitado um texto que não está na lista, aparece "Usar “texto”" no topo. É
   * para listas que crescem com o uso (variedade, produto): o que foi usado uma vez passa a aparecer para escolher.
   */
  aoCriar?: (texto: string) => void;
};

const ALTURA_DO_ITEM = 52;
/** Quantos itens a lista mostra de uma vez: o resto aparece ao digitar. */
const LIMITE = 60;

/**
 * Campo de escolha com busca: na tela é uma linha só, com o que foi escolhido; tocar abre uma folha com o campo de
 * busca e a lista, que filtra enquanto a pessoa digita (sem acento, sem caixa; quem começa pelo texto vem primeiro).
 * Só aceita item da lista: não existe texto livre. A lista inteira fica no aparelho, então filtrar não chama o servidor.
 * Usado no plano (cultura) e na escala (talhão, quando a fazenda tem muitos).
 */
export const Autocompletar = memo(function Autocompletar({ rotulo, valor, escolhida, opcoes, aoEscolher, estado = 'pronto', aoTentarDeNovo, erro, textos, aoCriar }: Props) {
  const [aberto, setAberto] = useState(false);
  const escolher = useCallback(
    (opcao: OpcaoDeBusca | null) => {
      aoEscolher(opcao);
      setAberto(false);
    },
    [aoEscolher],
  );
  return (
    <View style={styles.campo}>
      <Text style={styles.rotulo}>{rotulo}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${rotulo}: ${valor ?? 'nada escolhido'}. Toque para escolher`}
        onPress={() => setAberto(true)}
        style={[styles.entrada, erro ? styles.entradaErro : null]}
      >
        <Text style={[styles.valor, valor ? null : styles.semValor]} numberOfLines={1}>
          {valor ?? textos.escolher}
        </Text>
        <View style={styles.seta}>
          <Icone nome="voltar" cor={cores.textoSuave} tamanho={18} espessura={2.2} />
        </View>
      </Pressable>
      {erro ? <Text style={styles.erro}>{erro}</Text> : null}
      <Modal visible={aberto} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setAberto(false)}>
        {aberto ? (
          <Folha
            valor={valor}
            escolhida={escolhida}
            opcoes={opcoes}
            estado={estado}
            aoTentarDeNovo={aoTentarDeNovo}
            textos={textos}
            aoEscolher={escolher}
            aoCriar={
              aoCriar
                ? (texto) => {
                    aoCriar(texto);
                    setAberto(false);
                  }
                : undefined
            }
            aoFechar={() => setAberto(false)}
          />
        ) : null}
      </Modal>
    </View>
  );
});

type DaFolha = Pick<Props, 'valor' | 'escolhida' | 'opcoes' | 'aoEscolher' | 'aoTentarDeNovo' | 'textos' | 'aoCriar'> & { estado: NonNullable<Props['estado']>; aoFechar: () => void };

/** A folha aberta: só existe enquanto está na tela, então a busca recomeça vazia a cada abertura. */
function Folha({ valor, escolhida, opcoes, estado, aoTentarDeNovo, textos, aoEscolher, aoCriar, aoFechar }: DaFolha) {
  const margens = useSafeAreaInsets();
  const [busca, setBusca] = useState('');
  // Digitar não espera a lista: o filtro roda com o texto "atrasado" e o teclado continua solto.
  const procurado = useDeferredValue(busca);
  const visiveis = useMemo(() => filtrarPorTexto(opcoes, procurado, (o) => [o.rotulo, ...(o.outrosNomes ?? [])], LIMITE), [opcoes, procurado]);
  const haMais = !procurado.trim() && opcoes.length > visiveis.length;
  // Nome novo: só quando a lista aceita e o que foi digitado não é igual a nenhum item (sem contar caixa).
  const digitado = busca.trim();
  const novo = aoCriar && digitado && !opcoes.some((o) => o.rotulo.trim().toLowerCase() === digitado.toLowerCase()) ? digitado : null;
  const desenhar = useCallback(({ item }: { item: OpcaoDeBusca }) => <Item opcao={item} escolhido={escolhida !== undefined ? item.chave === escolhida : item.rotulo === valor} aoTocar={aoEscolher} />, [valor, escolhida, aoEscolher]);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.folha, { paddingBottom: Math.max(margens.bottom, 16) }]}>
      <View style={styles.topo}>
        <Text style={styles.titulo}>{textos.titulo}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Fechar" hitSlop={10} onPress={aoFechar} style={styles.fechar}>
          <Icone nome="fechar" cor={cores.texto} tamanho={20} espessura={2.2} />
        </Pressable>
      </View>
      <TextInput
        value={busca}
        onChangeText={setBusca}
        placeholder={textos.buscar}
        placeholderTextColor={cores.textoSuave}
        autoFocus
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="while-editing"
        accessibilityLabel={textos.buscar}
        // Enter com um resultado só já escolhe.
        onSubmitEditing={() => (visiveis.length === 1 ? aoEscolher(visiveis[0]!) : novo && visiveis.length === 0 ? aoCriar?.(novo) : undefined)}
        style={styles.busca}
      />
      {novo ? (
        <Pressable accessibilityRole="button" onPress={() => aoCriar?.(novo)} style={styles.criar}>
          <Icone nome="mais" cor={cores.sobreMilho} tamanho={16} espessura={2.4} />
          <Text style={styles.criarTexto} numberOfLines={1}>
            Usar “{novo}”
          </Text>
        </Pressable>
      ) : null}
      {estado === 'carregando' && opcoes.length === 0 && !aoCriar ? (
        <View style={styles.aviso}>
          <ActivityIndicator color={cores.mata} />
          <Text style={styles.avisoTexto}>Buscando a lista…</Text>
        </View>
      ) : estado === 'falhou' && opcoes.length === 0 && !aoCriar ? (
        <View style={styles.aviso}>
          <Text style={styles.avisoTexto}>A lista não veio. Confira a internet e tente de novo.</Text>
          {aoTentarDeNovo ? (
            <Pressable accessibilityRole="button" onPress={aoTentarDeNovo} style={styles.tentar}>
              <Text style={styles.tentarTexto}>Tentar de novo</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <FlatList
          data={visiveis}
          keyExtractor={(o) => o.chave}
          renderItem={desenhar}
          getItemLayout={(_, indice) => ({ length: ALTURA_DO_ITEM, offset: ALTURA_DO_ITEM * indice, index: indice })}
          initialNumToRender={14}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.itens}
          ListEmptyComponent={
            <Text style={styles.vazio}>
              {aoCriar ? (procurado.trim() ? `Nada na lista com “${procurado.trim()}”. Toque em “Usar” para ficar com esse nome: da próxima vez ele aparece aqui.` : 'A lista ainda está vazia. Digite o nome: da próxima vez ele aparece aqui para escolher.') : `Nada com “${procurado.trim()}”. Confira como está escrito.`}
            </Text>
          }
          ListFooterComponent={
            <>
              {haMais ? <Text style={styles.vazio}>Digite para ver as outras {opcoes.length - visiveis.length}.</Text> : null}
              {valor ? (
                <Pressable accessibilityRole="button" onPress={() => aoEscolher(null)} style={styles.limpar}>
                  <Text style={styles.limparTexto}>Limpar a escolha</Text>
                </Pressable>
              ) : null}
            </>
          }
        />
      )}
    </KeyboardAvoidingView>
  );
}

type PropsDeVarios = {
  rotulo: string;
  /** As chaves dos itens marcados. */
  marcadas: string[];
  opcoes: OpcaoDeBusca[];
  /** Marca ou desmarca um item. */
  aoAlternar: (chave: string) => void;
  /** `escolher` aparece na linha quando nada está marcado; `varios` diz o que são os itens ("talhões"). */
  textos: { titulo: string; buscar: string; escolher: string; varios: string };
};

/**
 * O mesmo campo de busca, para marcar VÁRIOS itens: na tela é uma linha com o resumo do que está marcado; a folha
 * tem a busca e a lista, cada toque marca ou desmarca e ela só fecha em "Concluir". Os marcados aparecem primeiro.
 */
export const AutocompletarVarios = memo(function AutocompletarVarios({ rotulo, marcadas, opcoes, aoAlternar, textos }: PropsDeVarios) {
  const [aberto, setAberto] = useState(false);
  const nomes = useMemo(() => opcoes.filter((o) => marcadas.includes(o.chave)).map((o) => o.rotulo), [opcoes, marcadas]);
  const resumo = nomes.length === 0 ? null : nomes.length <= 2 ? nomes.join(', ') : `${nomes.length} ${textos.varios}: ${nomes.slice(0, 2).join(', ')} e mais ${nomes.length - 2}`;
  return (
    <View style={styles.campoSolto}>
      {rotulo ? <Text style={styles.rotulo}>{rotulo}</Text> : null}
      <Pressable accessibilityRole="button" accessibilityLabel={`${rotulo || textos.titulo}: ${resumo ?? textos.escolher}. Toque para escolher`} onPress={() => setAberto(true)} style={styles.entrada}>
        <Text style={[styles.valor, resumo ? null : styles.semValor]} numberOfLines={1}>
          {resumo ?? textos.escolher}
        </Text>
        <View style={styles.seta}>
          <Icone nome="voltar" cor={cores.textoSuave} tamanho={18} espessura={2.2} />
        </View>
      </Pressable>
      <Modal visible={aberto} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setAberto(false)}>
        {aberto ? <FolhaDeVarios marcadas={marcadas} opcoes={opcoes} aoAlternar={aoAlternar} textos={textos} aoFechar={() => setAberto(false)} /> : null}
      </Modal>
    </View>
  );
});

function FolhaDeVarios({ marcadas, opcoes, aoAlternar, textos, aoFechar }: Omit<PropsDeVarios, 'rotulo'> & { aoFechar: () => void }) {
  const margens = useSafeAreaInsets();
  const [busca, setBusca] = useState('');
  const procurado = useDeferredValue(busca);
  // A ordem é fixada ao abrir (os já marcados primeiro): marcar um item não o faz pular de lugar debaixo do dedo.
  const [ordenadas] = useState(() => [...opcoes].sort((a, b) => Number(marcadas.includes(b.chave)) - Number(marcadas.includes(a.chave))));
  const visiveis = useMemo(() => filtrarPorTexto(ordenadas, procurado, (o) => [o.rotulo, ...(o.outrosNomes ?? [])], LIMITE), [ordenadas, procurado]);
  const haMais = !procurado.trim() && ordenadas.length > visiveis.length;
  const alternar = useCallback((opcao: OpcaoDeBusca) => aoAlternar(opcao.chave), [aoAlternar]);
  const desenhar = useCallback(({ item }: { item: OpcaoDeBusca }) => <Item opcao={item} escolhido={marcadas.includes(item.chave)} aoTocar={alternar} variosMarcaveis />, [marcadas, alternar]);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.folha, { paddingBottom: Math.max(margens.bottom, 16) }]}>
      <View style={styles.topo}>
        <Text style={styles.titulo}>{textos.titulo}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Fechar" hitSlop={10} onPress={aoFechar} style={styles.fechar}>
          <Icone nome="fechar" cor={cores.texto} tamanho={20} espessura={2.2} />
        </Pressable>
      </View>
      <TextInput
        value={busca}
        onChangeText={setBusca}
        placeholder={textos.buscar}
        placeholderTextColor={cores.textoSuave}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="while-editing"
        accessibilityLabel={textos.buscar}
        style={styles.busca}
      />
      <FlatList
        style={styles.lista}
        data={visiveis}
        extraData={marcadas}
        keyExtractor={(o) => o.chave}
        renderItem={desenhar}
        getItemLayout={(_, indice) => ({ length: ALTURA_DO_ITEM, offset: ALTURA_DO_ITEM * indice, index: indice })}
        initialNumToRender={14}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.itens}
        ListEmptyComponent={<Text style={styles.vazio}>Nada com “{procurado.trim()}”. Confira como está escrito.</Text>}
        ListFooterComponent={haMais ? <Text style={styles.vazio}>Digite para ver os outros {ordenadas.length - visiveis.length}.</Text> : undefined}
      />
      <Pressable accessibilityRole="button" onPress={aoFechar} style={styles.concluir}>
        <Text style={styles.concluirTexto}>{marcadas.length > 0 ? `Concluir · ${marcadas.length} ${marcadas.length === 1 ? 'marcado' : 'marcados'}` : 'Concluir'}</Text>
      </Pressable>
    </KeyboardAvoidingView>
  );
}

const Item = memo(function Item({ opcao, escolhido, aoTocar, variosMarcaveis = false }: { opcao: OpcaoDeBusca; escolhido: boolean; aoTocar: (opcao: OpcaoDeBusca) => void; variosMarcaveis?: boolean }) {
  return (
    <Pressable accessibilityRole={variosMarcaveis ? 'checkbox' : 'radio'} accessibilityState={{ checked: escolhido }} onPress={() => aoTocar(opcao)} style={styles.item}>
      {variosMarcaveis ? <View style={[styles.caixa, escolhido && styles.caixaMarcada]}>{escolhido ? <Icone nome="confere" cor={cores.sobreMilho} tamanho={16} espessura={3} /> : null}</View> : null}
      <Text style={[styles.itemTexto, escolhido && styles.itemEscolhido]} numberOfLines={1}>
        {opcao.rotulo}
      </Text>
      {opcao.detalhe ? <Text style={styles.detalhe}>{opcao.detalhe}</Text> : null}
      {escolhido && !variosMarcaveis ? <Icone nome="confere" cor={cores.mata} tamanho={20} espessura={2.6} /> : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  campo: { gap: 6, flex: 1 },
  campoSolto: { gap: 6 },
  rotulo: { fontFamily: fontes.medio, fontSize: 13, lineHeight: 16, color: cores.textoMedio },
  entrada: { height: 48, borderRadius: 22, borderWidth: 1, borderColor: cores.campoBorda, backgroundColor: cores.campoFundo, paddingLeft: 12, paddingRight: 8, flexDirection: 'row', alignItems: 'center', gap: 8 },
  entradaErro: { borderColor: cores.erroBorda },
  valor: { flex: 1, fontFamily: fontes.medio, fontSize: 15, color: cores.texto },
  semValor: { color: cores.desabilitadoTexto },
  // O ícone "voltar" aponta para a esquerda: virado, indica que abre uma lista.
  seta: { transform: [{ rotate: '-90deg' }] },
  erro: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 15, color: cores.perigo },
  folha: { flex: 1, backgroundColor: cores.fundo, paddingTop: 18, paddingHorizontal: MARGEM_TELA, gap: 12 },
  topo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titulo: { fontFamily: fontes.rotulo, fontSize: 20, lineHeight: 26, color: cores.texto },
  fechar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.neutroFundo },
  busca: { height: 48, borderRadius: 24, borderWidth: 1, borderColor: cores.campoBorda, backgroundColor: cores.campoFundo, paddingHorizontal: 16, fontFamily: fontes.medio, fontSize: 16, color: cores.texto },
  lista: { flex: 1 },
  itens: { paddingBottom: 12 },
  caixa: { width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: cores.bordaForte, alignItems: 'center', justifyContent: 'center' },
  caixaMarcada: { backgroundColor: cores.milho, borderColor: cores.milho },
  concluir: { minHeight: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.milho },
  concluirTexto: { fontFamily: fontes.rotulo, fontSize: 17, color: cores.sobreMilho },
  item: { height: ALTURA_DO_ITEM, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: cores.divisor },
  itemTexto: { flex: 1, fontFamily: fontes.medio, fontSize: 16, color: cores.texto },
  itemEscolhido: { fontFamily: fontes.rotuloLeve, color: cores.mata },
  detalhe: { fontFamily: fontes.regular, fontSize: 12, color: cores.textoSuave },
  vazio: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 20, color: cores.textoSuave, paddingVertical: 16 },
  aviso: { alignItems: 'center', gap: 12, paddingVertical: 32 },
  avisoTexto: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 20, color: cores.textoSuave, textAlign: 'center' },
  tentar: { minHeight: 44, paddingHorizontal: 20, borderRadius: 22, backgroundColor: cores.milho, alignItems: 'center', justifyContent: 'center' },
  tentarTexto: { fontFamily: fontes.rotuloLeve, fontSize: 15, color: cores.sobreMilho },
  criar: { minHeight: 48, borderRadius: 24, backgroundColor: cores.milho, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 16 },
  criarTexto: { flexShrink: 1, fontFamily: fontes.rotuloLeve, fontSize: 15, color: cores.sobreMilho },
  limpar: { minHeight: 44, justifyContent: 'center', marginTop: 4 },
  limparTexto: { fontFamily: fontes.medio, fontSize: 14, color: cores.perigoTexto },
});
