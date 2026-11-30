import type { Talhao } from '@talhio/shared';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useConexaoDeere } from '@/features/conexao';
import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { Carregando, ErroComTentarDeNovo, Vazio } from '@/shared/components/estado-tela';
import { Icone } from '@/shared/components/Icone';
import { useSessao } from '@/shared/lib/sessao';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { useTalhoes } from '../hooks/useTalhoes';
import { useTalhoesEmLote, type AcaoEmLote, type AndamentoDoLote } from '../hooks/useTalhoesEmLote';

const semAcento = (texto: string) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const hectares = (ha: number) => `${ha.toLocaleString('pt-BR', { maximumFractionDigits: ha < 10 ? 2 : 1 })} ha`;
const quantos = (n: number) => `${n} ${n === 1 ? 'talhão' : 'talhões'}`;

/** De onde o talhão é e se já está na conta John Deere da fazenda. */
function situacao(t: Talhao): { texto: string; soNoTalhio: boolean } {
  if (!t.doApp && !t.deArquivo) return { texto: 'Veio da John Deere', soNoTalhio: false };
  return t.naDeere ? { texto: 'Na John Deere', soNoTalhio: false } : { texto: 'Só no Talhio', soNoTalhio: true };
}

/** Talhão do app ou de arquivo que o Talhio criou na conta John Deere: é o que dá para limpar de lá por aqui. */
const criadoLaPeloTalhio = (t: Talhao) => (t.doApp === true || t.deArquivo === true) && t.naDeere === true;

const FAZENDO: Record<AcaoEmLote, string> = { enviar: 'Enviando para a John Deere', arquivar: 'Arquivando', apagar: 'Apagando' };
const FEITO: Record<AcaoEmLote, (n: number) => string> = {
  enviar: (n) => `${quantos(n)} na John Deere.`,
  arquivar: (n) => `${quantos(n)} ${n === 1 ? 'arquivado' : 'arquivados'}.`,
  apagar: (n) => `${quantos(n)} ${n === 1 ? 'apagado' : 'apagados'}.`,
};

/**
 * Todos os talhões da fazenda numa lista, para cuidar de muitos de uma vez: busca, seleção múltipla e, para o
 * administrador, enviar para a John Deere, arquivar ou apagar os escolhidos. Talhão importado fica só no Talhio até
 * alguém mandar daqui (ou até o plano dele ir ao trator).
 */
export function TalhoesScreen() {
  const { bottom } = useSafeAreaInsets();
  const sessao = useSessao();
  const admin = sessao.status === 'logado' && sessao.usuario.papel === 'admin';
  const { conexao } = useConexaoDeere();
  const deereLigada = conexao?.modo === 'deere' && conexao.estado === 'pronto';
  const { talhoes, carregando, erro, atualizar } = useTalhoes();
  const lote = useTalhoesEmLote();
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<'todos' | 'so-no-talhio' | 'criados-la'>('todos');
  const [agrupando, setAgrupando] = useState(false);
  const [nomeDoGrupo, setNomeDoGrupo] = useState('');
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());

  // Por grupo (os sem grupo no fim) e, dentro dele, pelo nome.
  const ordenados = useMemo(
    () =>
      [...(talhoes ?? [])].sort((a, b) => {
        if ((a.grupo ?? '') !== (b.grupo ?? '')) return !a.grupo ? 1 : !b.grupo ? -1 : a.grupo.localeCompare(b.grupo, 'pt-BR', { numeric: true });
        return a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true });
      }),
    [talhoes],
  );
  const quantosSoNoTalhio = useMemo(() => ordenados.filter((t) => situacao(t).soNoTalhio).length, [ordenados]);
  const quantosCriadosLa = useMemo(() => ordenados.filter(criadoLaPeloTalhio).length, [ordenados]);
  const grupos = useMemo(() => [...new Set(ordenados.flatMap((t) => (t.grupo ? [t.grupo] : [])))], [ordenados]);
  const visiveis = useMemo(() => {
    const termo = semAcento(busca.trim());
    return ordenados.filter((t) => (!termo || semAcento(`${t.nome} ${t.grupo ?? ''}`).includes(termo)) && (filtro === 'todos' || (filtro === 'so-no-talhio' ? situacao(t).soNoTalhio : criadoLaPeloTalhio(t))));
  }, [ordenados, busca, filtro]);
  const escolhidos = useMemo(() => ordenados.filter((t) => marcados.has(t.id)), [ordenados, marcados]);
  const paraEnviar = escolhidos.filter((t) => situacao(t).soNoTalhio);
  const todosMarcados = visiveis.length > 0 && visiveis.every((t) => marcados.has(t.id));

  const alternar = (id: string) =>
    setMarcados((antes) => {
      const novo = new Set(antes);
      if (!novo.delete(id)) novo.add(id);
      return novo;
    });
  const marcarTodos = () =>
    setMarcados((antes) => {
      const novo = new Set(antes);
      for (const t of visiveis) (todosMarcados ? novo.delete(t.id) : novo.add(t.id));
      return novo;
    });
  const aoAgrupar = async (grupo: string | null) => {
    const falha = await lote.agrupar(escolhidos, grupo);
    if (falha) return Alert.alert('Não consegui agrupar', falha);
    setAgrupando(false);
    setNomeDoGrupo('');
    setMarcados(new Set());
  };
  const fazer = (acao: AcaoEmLote, lista: Talhao[]) => {
    setMarcados(new Set());
    void lote.rodar(acao, lista);
  };

  const aoEnviar = () =>
    Alert.alert(`Enviar ${quantos(paraEnviar.length)} para a John Deere?`, 'Eles são criados na conta John Deere da fazenda, com o contorno, e passam a poder receber linha e plano no trator. Leva alguns segundos por talhão.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Enviar', onPress: () => fazer('enviar', paraEnviar) },
    ]);
  const aoArquivar = () =>
    Alert.alert(`Arquivar ${quantos(escolhidos.length)}?`, 'Eles somem do mapa e das listas, aqui e na John Deere. Dá para restaurar depois, em Configurações > Talhões arquivados.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Arquivar', onPress: () => fazer('arquivar', escolhidos) },
    ]);
  const aoApagar = () =>
    Alert.alert(`Apagar ${quantos(escolhidos.length)} de vez?`, 'Eles são apagados do Talhio e da conta John Deere da fazenda, com as linhas deles. Não tem volta. Se a dúvida for só tirar do mapa, use Arquivar.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Apagar de vez', style: 'destructive', onPress: () => fazer('apagar', escolhidos) },
    ]);

  return (
    <KeyboardAvoidingView style={styles.tela} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <CabecalhoTela voltar titulo="Talhões" subtitulo={talhoes ? `${quantos(talhoes.length)}${quantosSoNoTalhio > 0 ? ` · ${quantosSoNoTalhio} só no Talhio` : ''}` : 'Todos os talhões da fazenda'} />
      {carregando ? (
        <View style={styles.espera}>
          <Carregando />
        </View>
      ) : erro || !talhoes ? (
        <View style={styles.espera}>
          <ErroComTentarDeNovo mensagem={erro?.message ?? 'Não consegui carregar os talhões.'} aoTentar={atualizar} />
        </View>
      ) : talhoes.length === 0 ? (
        <View style={styles.espera}>
          <Vazio>Nenhum talhão ainda. Importe os talhões da fazenda ou desenhe um no mapa.</Vazio>
        </View>
      ) : (
        <>
          <View style={styles.topo}>
            <TextInput accessibilityLabel="Buscar talhão" value={busca} onChangeText={setBusca} placeholder="Buscar pelo nome" placeholderTextColor={cores.textoSuave} autoCorrect={false} style={styles.busca} />
            {lote.andamento ? <Andamento andamento={lote.andamento} aoFechar={lote.fechar} /> : null}
            {quantosSoNoTalhio > 0 ? (
              <Pressable accessibilityRole="switch" accessibilityState={{ checked: filtro === 'so-no-talhio' }} onPress={() => setFiltro((f) => (f === 'so-no-talhio' ? 'todos' : 'so-no-talhio'))} style={styles.linhaDeOpcao}>
                <Caixa marcada={filtro === 'so-no-talhio'} />
                <Text style={styles.opcaoTexto}>Só os que ainda não estão na John Deere ({quantosSoNoTalhio})</Text>
              </Pressable>
            ) : null}
            {quantosCriadosLa > 0 ? (
              <Pressable accessibilityRole="switch" accessibilityState={{ checked: filtro === 'criados-la' }} onPress={() => setFiltro((f) => (f === 'criados-la' ? 'todos' : 'criados-la'))} style={styles.linhaDeOpcao}>
                <Caixa marcada={filtro === 'criados-la'} />
                <Text style={styles.opcaoTexto}>Só os que o Talhio criou na John Deere ({quantosCriadosLa})</Text>
              </Pressable>
            ) : null}
            {admin && visiveis.length > 0 ? (
              <Pressable accessibilityRole="button" disabled={lote.rodando} onPress={marcarTodos} style={styles.linhaDeOpcao}>
                <Caixa marcada={todosMarcados} />
                <Text style={styles.opcaoTexto}>{todosMarcados ? 'Desmarcar todos' : `Marcar todos (${visiveis.length})`}</Text>
              </Pressable>
            ) : null}
          </View>
          <FlatList
            data={visiveis}
            keyExtractor={(t) => t.id}
            extraData={marcados}
            keyboardShouldPersistTaps="handled"
            initialNumToRender={20}
            contentContainerStyle={[styles.lista, { paddingBottom: Math.max(bottom, 16) + (marcados.size > 0 ? (agrupando ? 380 : 210) : 20) }]}
            ListEmptyComponent={<Text style={styles.nada}>Nenhum talhão com esse nome.</Text>}
            renderItem={({ item }) => {
              const s = situacao(item);
              const marcado = marcados.has(item.id);
              return (
                <Pressable
                  accessibilityRole={admin ? 'checkbox' : 'text'}
                  accessibilityState={admin ? { checked: marcado } : undefined}
                  accessibilityLabel={`${item.nome}, ${hectares(item.areaHa)}, ${s.texto}`}
                  disabled={!admin || lote.rodando}
                  onPress={() => alternar(item.id)}
                  style={[styles.item, marcado && styles.itemMarcado]}>
                  {admin ? <Caixa marcada={marcado} /> : null}
                  <View style={styles.itemTextos}>
                    <Text numberOfLines={1} style={styles.nome}>
                      {item.nome}
                    </Text>
                    <Text style={styles.detalhe}>
                      {item.grupo ? `${item.grupo} · ` : ''}
                      {hectares(item.areaHa)} · <Text style={s.soNoTalhio ? styles.soNoTalhio : undefined}>{s.texto}</Text>
                    </Text>
                  </View>
                </Pressable>
              );
            }}
          />
          {admin && marcados.size > 0 ? (
            <View style={[styles.barra, { paddingBottom: Math.max(bottom, 12) }]}>
              <Text style={styles.barraTitulo}>{quantos(marcados.size)} {marcados.size === 1 ? 'marcado' : 'marcados'}</Text>
              {deereLigada && paraEnviar.length > 0 ? (
                <Pressable accessibilityRole="button" onPress={aoEnviar} style={[styles.botao, styles.principal]}>
                  <Text style={styles.principalTexto}>Enviar {paraEnviar.length === escolhidos.length ? '' : `${paraEnviar.length} `}para a John Deere</Text>
                </Pressable>
              ) : null}
              {agrupando ? (
                <View style={styles.grupo}>
                  <TextInput accessibilityLabel="Nome do grupo" value={nomeDoGrupo} onChangeText={setNomeDoGrupo} placeholder="Nome do grupo (ex.: Quarteirão 3)" placeholderTextColor={cores.textoSuave} maxLength={40} autoFocus style={styles.busca} />
                  {grupos.slice(0, 4).map((g) => (
                    <Pressable key={g} accessibilityRole="button" onPress={() => void aoAgrupar(g)} style={styles.grupoExistente}>
                      <Text numberOfLines={1} style={styles.opcaoTexto}>Pôr em "{g}"</Text>
                    </Pressable>
                  ))}
                  <View style={styles.botoes}>
                    <Pressable accessibilityRole="button" onPress={() => void aoAgrupar(null)} style={[styles.botao, styles.neutro]}>
                      <Text style={styles.neutroTexto}>Tirar do grupo</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" disabled={nomeDoGrupo.trim().length === 0} onPress={() => void aoAgrupar(nomeDoGrupo.trim())} style={[styles.botao, styles.principalDoGrupo, nomeDoGrupo.trim().length === 0 && styles.apagado]}>
                      <Text style={styles.principalTexto}>Salvar grupo</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <Pressable accessibilityRole="button" onPress={() => setAgrupando(true)} style={[styles.botao, styles.neutro, styles.inteiro]}>
                  <Text style={styles.neutroTexto}>Agrupar (quarteirão, fazenda…)</Text>
                </Pressable>
              )}
              <View style={styles.botoes}>
                <Pressable accessibilityRole="button" onPress={aoArquivar} style={[styles.botao, styles.neutro]}>
                  <Text style={styles.neutroTexto}>Arquivar</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={aoApagar} style={[styles.botao, styles.neutro]}>
                  <Text style={styles.perigoTexto}>Apagar de vez</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </>
      )}
    </KeyboardAvoidingView>
  );
}

function Caixa({ marcada }: { marcada: boolean }) {
  return <View style={[styles.caixa, marcada && styles.caixaMarcada]}>{marcada ? <Icone nome="confere" cor={cores.sobreEscuro} tamanho={15} /> : null}</View>;
}

/** O lote andando ("7 de 23") e, no fim, o que deu certo e o que não deu, com o motivo de cada um. */
function Andamento({ andamento, aoFechar }: { andamento: AndamentoDoLote; aoFechar: () => void }) {
  const certos = andamento.total - andamento.falhas.length;
  if (!andamento.terminou) {
    return (
      <View style={styles.andamento}>
        <ActivityIndicator color={cores.folha} size="small" />
        <Text style={styles.andamentoTexto}>
          {FAZENDO[andamento.acao]}: {andamento.feitos} de {andamento.total}. Deixe esta tela aberta até terminar.
        </Text>
      </View>
    );
  }
  return (
    <View accessibilityRole="alert" style={styles.resultado}>
      {certos > 0 ? <Text style={styles.andamentoTexto}>{FEITO[andamento.acao](certos)}</Text> : null}
      {andamento.falhas.length > 0 ? (
        <>
          <Text style={styles.falhaTitulo}>{quantos(andamento.falhas.length)} não {andamento.falhas.length === 1 ? 'deu' : 'deram'} certo:</Text>
          {andamento.falhas.slice(0, 8).map((f) => (
            <Text key={f.nome} style={styles.falha}>
              {f.nome}: {f.motivo}
            </Text>
          ))}
          {andamento.falhas.length > 8 ? <Text style={styles.falha}>e mais {andamento.falhas.length - 8}.</Text> : null}
        </>
      ) : null}
      <Pressable accessibilityRole="button" onPress={aoFechar} style={styles.ok}>
        <Text style={styles.okTexto}>Entendi</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  espera: { flex: 1, justifyContent: 'center' },
  topo: { paddingHorizontal: MARGEM_TELA, paddingTop: 14, gap: 6 },
  busca: { height: 50, paddingHorizontal: 16, borderRadius: 25, borderWidth: 1, borderColor: cores.campoBorda, backgroundColor: cores.cartao, fontFamily: fontes.regular, fontSize: 16, color: cores.texto, marginBottom: 4 },
  linhaDeOpcao: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 },
  opcaoTexto: { flex: 1, fontFamily: fontes.medio, fontSize: 14, lineHeight: 19, color: cores.texto },
  caixa: { width: 24, height: 24, borderRadius: 8, borderWidth: 2, borderColor: cores.campoBorda, alignItems: 'center', justifyContent: 'center' },
  caixaMarcada: { backgroundColor: cores.mata, borderColor: cores.mata },
  lista: { paddingHorizontal: MARGEM_TELA, paddingTop: 8, gap: 8 },
  nada: { fontFamily: fontes.regular, fontSize: 15, color: cores.textoMedio, textAlign: 'center', paddingVertical: 24 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 20, paddingVertical: 12, paddingHorizontal: 14, minHeight: 60 },
  itemMarcado: { borderColor: cores.mata, backgroundColor: cores.primarioSuave },
  itemTextos: { flex: 1, gap: 2 },
  nome: { fontFamily: fontes.titulo, fontSize: 17, lineHeight: 21, color: cores.texto },
  detalhe: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoMedio },
  soNoTalhio: { fontFamily: fontes.semi, color: cores.texto },
  barra: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: cores.cartao, borderTopWidth: 1, borderTopColor: cores.borda, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: MARGEM_TELA, paddingTop: 14, gap: 10 },
  barraTitulo: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.texto },
  botoes: { flexDirection: 'row', gap: 10 },
  botao: { flex: 1, minHeight: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  principal: { flex: 0, backgroundColor: cores.milho },
  principalDoGrupo: { backgroundColor: cores.milho },
  inteiro: { flex: 0 },
  apagado: { opacity: 0.5 },
  grupo: { gap: 8 },
  grupoExistente: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 22, backgroundColor: cores.primarioSuave },
  principalTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.sobreMilho },
  neutro: { borderWidth: 1.5, borderColor: cores.borda },
  neutroTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.texto },
  perigoTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.perigoTexto },
  andamento: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: cores.primarioSuave, borderRadius: 20, padding: 14 },
  andamentoTexto: { flex: 1, fontFamily: fontes.medio, fontSize: 14, lineHeight: 20, color: cores.texto },
  resultado: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 20, padding: 14, gap: 6 },
  falhaTitulo: { fontFamily: fontes.rotulo, fontSize: 14, color: cores.perigoTexto },
  falha: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoMedio },
  ok: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  okTexto: { fontFamily: fontes.rotulo, fontSize: 14, color: cores.mata },
});
