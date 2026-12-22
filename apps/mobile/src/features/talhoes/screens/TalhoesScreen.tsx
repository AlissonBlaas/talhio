import type { Talhao } from '@talhio/shared';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useConexaoDeere } from '@/features/conexao';
import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { Carregando, ErroComTentarDeNovo, Vazio } from '@/shared/components/estado-tela';
import { Icone } from '@/shared/components/Icone';
import { useSessao } from '@/shared/lib/sessao';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { useTalhoes } from '../hooks/useTalhoes';
import { useTalhoesEmLote, type AcaoEmLote, type AndamentoDoLote } from '../hooks/useTalhoesEmLote';
import { talhoesKeys } from '../talhoes.keys';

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

type Filtro = 'todos' | 'so-no-talhio' | 'criados-la';
/** Grupo escolhido no filtro: nulo = qualquer um; '' = os talhões sem grupo. */
type FiltroDeGrupo = string | null;

/**
 * Todos os talhões da fazenda numa lista, para cuidar de muitos de uma vez. A tela mostra só a busca, o botão de
 * filtros e a lista; os filtros e as ações (enviar para a John Deere, agrupar, arquivar, apagar) abrem em folhas, cada
 * ação com a explicação do que faz. Talhão importado fica só no Talhio até alguém mandar daqui (ou até o plano dele
 * ir ao trator).
 */
export function TalhoesScreen() {
  const { bottom } = useSafeAreaInsets();
  const router = useRouter();
  const sessao = useSessao();
  const admin = sessao.status === 'logado' && sessao.usuario.papel === 'admin';
  const { conexao } = useConexaoDeere();
  const deereLigada = conexao?.modo === 'deere' && conexao.estado === 'pronto';
  const { talhoes, carregando, erro, atualizar } = useTalhoes();
  const lote = useTalhoesEmLote();
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [grupoDoFiltro, setGrupoDoFiltro] = useState<FiltroDeGrupo>(null);
  const [folha, setFolha] = useState<'adicionar' | 'filtros' | 'acoes' | 'agrupar' | null>(null);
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
    return ordenados.filter(
      (t) =>
        (!termo || semAcento(`${t.nome} ${t.grupo ?? ''}`).includes(termo)) &&
        (filtro === 'todos' || (filtro === 'so-no-talhio' ? situacao(t).soNoTalhio : criadoLaPeloTalhio(t))) &&
        (grupoDoFiltro === null || (t.grupo ?? '') === grupoDoFiltro),
    );
  }, [ordenados, busca, filtro, grupoDoFiltro]);
  const filtrosLigados = (filtro === 'todos' ? 0 : 1) + (grupoDoFiltro === null ? 0 : 1);
  const escolhidos = useMemo(() => ordenados.filter((t) => marcados.has(t.id)), [ordenados, marcados]);
  const paraEnviar = escolhidos.filter((t) => situacao(t).soNoTalhio);
  // Os que existem na conta John Deere (criados pelo Talhio ou vindos de lá): arquivar e apagar mexem lá também.
  const naJohnDeere = escolhidos.length - paraEnviar.length;
  const todosMarcados = visiveis.length > 0 && visiveis.every((t) => marcados.has(t.id));

  /** Fecha a folha e só então segue, para a tela nova não abrir por baixo dela. */
  const irPara = (rota: '/importar' | '/novo-talhao') => {
    setFolha(null);
    router.navigate(rota);
  };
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
    setFolha(null);
    setNomeDoGrupo('');
    setMarcados(new Set());
  };
  const fazer = (acao: AcaoEmLote, lista: Talhao[]) => {
    setFolha(null);
    setMarcados(new Set());
    void lote.rodar(acao, lista);
  };

  /** O que apagar faz com ESTES talhões: diz quantos saem também da John Deere e quantos só existem no Talhio. */
  const oQueApaga =
    naJohnDeere === 0
      ? `${escolhidos.length === 1 ? 'Ele só existe' : 'Eles só existem'} no Talhio: ${escolhidos.length === 1 ? 'sai' : 'saem'} daqui, com as linhas, e nada muda na John Deere.`
      : paraEnviar.length === 0
        ? `${escolhidos.length === 1 ? 'Sai' : 'Saem'} do Talhio e também da conta John Deere da fazenda, com as linhas.`
        : `${quantos(naJohnDeere)} ${naJohnDeere === 1 ? 'sai' : 'saem'} do Talhio e também da conta John Deere; ${quantos(paraEnviar.length)} ${paraEnviar.length === 1 ? 'só existe' : 'só existem'} no Talhio e ${paraEnviar.length === 1 ? 'sai' : 'saem'} só daqui.`;

  const aoEnviar = () =>
    Alert.alert(`Enviar ${quantos(paraEnviar.length)} para a John Deere?`, 'Eles são criados na conta John Deere da fazenda, com o contorno. Leva alguns segundos por talhão.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Enviar', onPress: () => fazer('enviar', paraEnviar) },
    ]);
  const aoArquivar = () =>
    Alert.alert(`Arquivar ${quantos(escolhidos.length)}?`, 'Eles somem do mapa e das listas. Dá para restaurar depois, em Configurações > Talhões arquivados.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Arquivar', onPress: () => fazer('arquivar', escolhidos) },
    ]);
  const aoApagar = () =>
    Alert.alert(`Apagar ${quantos(escolhidos.length)} de vez?`, `${oQueApaga} Não tem volta.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Apagar de vez', style: 'destructive', onPress: () => fazer('apagar', escolhidos) },
    ]);

  return (
    <View style={styles.tela}>
      <CabecalhoTela consultas={[talhoesKeys.lista()]} voltar titulo="Talhões" subtitulo={talhoes ? quantos(talhoes.length) : 'Todos os talhões da fazenda'}
        direita={
          admin ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Adicionar talhões" onPress={() => setFolha('adicionar')} style={styles.adicionar}>
              <Text style={styles.acoesTexto}>Adicionar</Text>
            </Pressable>
          ) : null
        }
      />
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
          <Vazio>{admin ? 'Nenhum talhão ainda. Toque em "Adicionar" para importar os da fazenda ou desenhar um no mapa.' : 'Nenhum talhão ainda.'}</Vazio>
        </View>
      ) : (
        <>
          <View style={styles.topo}>
            <View style={styles.linhaDaBusca}>
              <TextInput accessibilityLabel="Buscar talhão" value={busca} onChangeText={setBusca} placeholder="Buscar pelo nome" placeholderTextColor={cores.textoSuave} autoCorrect={false} style={styles.busca} />
              <Pressable accessibilityRole="button" accessibilityLabel={filtrosLigados > 0 ? `Filtros, ${filtrosLigados} em uso` : 'Filtros'} onPress={() => setFolha('filtros')} style={[styles.filtros, filtrosLigados > 0 && styles.filtrosLigados]}>
                <Icone nome="ajustes" cor={filtrosLigados > 0 ? cores.sobreEscuro : cores.texto} tamanho={18} />
                <Text style={[styles.filtrosTexto, filtrosLigados > 0 && styles.filtrosTextoLigado]}>{filtrosLigados > 0 ? `Filtros · ${filtrosLigados}` : 'Filtros'}</Text>
              </Pressable>
            </View>
            {lote.andamento ? <Andamento andamento={lote.andamento} aoFechar={lote.fechar} /> : null}
            <View style={styles.contagem}>
              <Text style={styles.contagemTexto}>{visiveis.length === talhoes.length ? quantos(talhoes.length) : `${visiveis.length} de ${quantos(talhoes.length)}`}</Text>
              {admin && visiveis.length > 0 ? (
                <Pressable accessibilityRole="button" disabled={lote.rodando} hitSlop={10} onPress={marcarTodos} style={styles.marcarTodos}>
                  <Text style={styles.elo}>{todosMarcados ? 'Desmarcar todos' : 'Marcar todos'}</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
          <FlatList
            data={visiveis}
            keyExtractor={(t) => t.id}
            extraData={marcados}
            keyboardShouldPersistTaps="handled"
            initialNumToRender={20}
            contentContainerStyle={[styles.lista, { paddingBottom: Math.max(bottom, 16) + (marcados.size > 0 ? 96 : 20) }]}
            ListEmptyComponent={<Text style={styles.nada}>Nenhum talhão com esse nome ou filtro.</Text>}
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
                    <Text numberOfLines={1} style={styles.detalhe}>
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
              <View style={styles.barraTextos}>
                <Text style={styles.barraTitulo}>{marcados.size === 1 ? '1 marcado' : `${marcados.size} marcados`}</Text>
                <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setMarcados(new Set())}>
                  <Text style={styles.elo}>Desmarcar</Text>
                </Pressable>
              </View>
              <Pressable accessibilityRole="button" onPress={() => setFolha('acoes')} style={styles.acoes}>
                <Text style={styles.acoesTexto}>O que fazer</Text>
              </Pressable>
            </View>
          ) : null}
        </>
      )}

      <Modal visible={folha === 'adicionar'} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setFolha(null)}>
        <ScrollView contentContainerStyle={[styles.folha, { paddingBottom: Math.max(bottom, 16) + 16 }]}>
          <Text style={styles.folhaTitulo}>Adicionar talhões</Text>
          <Acao titulo="Importar de arquivo" apoio="KML, KMZ, Shapefile, DXF do CAD ou a pasta do monitor John Deere." aoTocar={() => irPara('/importar')} />
          <Acao titulo="Desenhar no mapa" apoio="Marque os cantos na foto de satélite." aoTocar={() => irPara('/novo-talhao')} />
          <Pressable accessibilityRole="button" onPress={() => setFolha(null)} style={[styles.botao, styles.neutro]}>
            <Text style={styles.neutroTexto}>Fechar</Text>
          </Pressable>
        </ScrollView>
      </Modal>

      <Modal visible={folha === 'filtros'} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setFolha(null)}>
        <ScrollView contentContainerStyle={[styles.folha, { paddingBottom: Math.max(bottom, 16) + 16 }]}>
          <Text style={styles.folhaTitulo}>Filtros</Text>
          <Text style={styles.secao}>Onde o talhão está</Text>
          <Opcao rotulo={`Todos · ${ordenados.length}`} escolhida={filtro === 'todos'} aoTocar={() => setFiltro('todos')} />
          <Opcao rotulo={`Só no Talhio · ${quantosSoNoTalhio}`} apoio="Ainda não foram enviados para a John Deere." escolhida={filtro === 'so-no-talhio'} aoTocar={() => setFiltro('so-no-talhio')} />
          <Opcao rotulo={`Criados pelo Talhio na John Deere · ${quantosCriadosLa}`} apoio="Para conferir ou limpar o que foi enviado para lá." escolhida={filtro === 'criados-la'} aoTocar={() => setFiltro('criados-la')} />
          {grupos.length > 0 ? (
            <>
              <Text style={styles.secao}>Grupo</Text>
              <Opcao rotulo="Todos os grupos" escolhida={grupoDoFiltro === null} aoTocar={() => setGrupoDoFiltro(null)} />
              {grupos.map((g) => (
                <Opcao key={g} rotulo={g} escolhida={grupoDoFiltro === g} aoTocar={() => setGrupoDoFiltro(g)} />
              ))}
              <Opcao rotulo="Sem grupo" escolhida={grupoDoFiltro === ''} aoTocar={() => setGrupoDoFiltro('')} />
            </>
          ) : null}
          <Pressable accessibilityRole="button" onPress={() => setFolha(null)} style={[styles.botao, styles.principal]}>
            <Text style={styles.principalTexto}>Ver {quantos(visiveis.length)}</Text>
          </Pressable>
          {filtrosLigados > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setFiltro('todos');
                setGrupoDoFiltro(null);
              }}
              style={[styles.botao, styles.neutro]}>
              <Text style={styles.neutroTexto}>Limpar filtros</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </Modal>

      <Modal visible={folha === 'acoes' || folha === 'agrupar'} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setFolha(null)}>
        <KeyboardAvoidingView style={styles.tela} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.folha, { paddingBottom: Math.max(bottom, 16) + 16 }]}>
            <Text style={styles.folhaTitulo}>{quantos(escolhidos.length)} {escolhidos.length === 1 ? 'marcado' : 'marcados'}</Text>
            {folha === 'agrupar' ? (
              <>
                <Text style={styles.apoio}>O grupo junta talhões sob um nome (quarteirão, fazenda) para organizar a lista e o mapa. Não muda nada na John Deere.</Text>
                <TextInput accessibilityLabel="Nome do grupo" value={nomeDoGrupo} onChangeText={setNomeDoGrupo} placeholder="Nome do grupo (ex.: Quarteirão 3)" placeholderTextColor={cores.textoSuave} maxLength={40} autoFocus style={styles.campo} />
                <Pressable accessibilityRole="button" disabled={nomeDoGrupo.trim().length === 0} onPress={() => void aoAgrupar(nomeDoGrupo.trim())} style={[styles.botao, styles.principal, nomeDoGrupo.trim().length === 0 && styles.apagado]}>
                  <Text style={styles.principalTexto}>Salvar grupo</Text>
                </Pressable>
                {grupos.length > 0 ? <Text style={styles.secao}>Ou pôr num grupo que já existe</Text> : null}
                {grupos.map((g) => (
                  <Acao key={g} titulo={g} aoTocar={() => void aoAgrupar(g)} />
                ))}
                {escolhidos.some((t) => t.grupo) ? <Acao titulo="Tirar do grupo" apoio="Os talhões continuam como estão, só ficam sem grupo." aoTocar={() => void aoAgrupar(null)} /> : null}
                <Pressable accessibilityRole="button" onPress={() => setFolha('acoes')} style={[styles.botao, styles.neutro]}>
                  <Text style={styles.neutroTexto}>Voltar</Text>
                </Pressable>
              </>
            ) : (
              <>
                {deereLigada && paraEnviar.length > 0 ? (
                  <Acao titulo={`Enviar ${paraEnviar.length === escolhidos.length ? '' : `${paraEnviar.length} `}para a John Deere`} apoio="Cria na conta John Deere da fazenda os que ainda estão só no Talhio. É o que permite mandar linha e plano ao trator." aoTocar={aoEnviar} />
                ) : null}
                <Acao titulo="Agrupar" apoio="Junta sob um nome (quarteirão, fazenda) para organizar a lista e o mapa." aoTocar={() => setFolha('agrupar')} />
                <Acao titulo="Arquivar" apoio={`Some do mapa e das listas${naJohnDeere > 0 ? ', aqui e na John Deere' : ''}. Dá para restaurar depois.`} aoTocar={aoArquivar} />
                <Acao titulo="Apagar de vez" apoio={`${oQueApaga} Não tem volta.`} perigo aoTocar={aoApagar} />
                <Pressable accessibilityRole="button" onPress={() => setFolha(null)} style={[styles.botao, styles.neutro]}>
                  <Text style={styles.neutroTexto}>Fechar</Text>
                </Pressable>
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

/** Uma escolha única dentro da folha de filtros. */
function Opcao({ rotulo, apoio, escolhida, aoTocar }: { rotulo: string; apoio?: string; escolhida: boolean; aoTocar: () => void }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ selected: escolhida }} onPress={aoTocar} style={[styles.opcao, escolhida && styles.opcaoEscolhida]}>
      <View style={[styles.bolinha, escolhida && styles.bolinhaCheia]} />
      <View style={styles.itemTextos}>
        <Text style={styles.opcaoRotulo}>{rotulo}</Text>
        {apoio ? <Text style={styles.detalhe}>{apoio}</Text> : null}
      </View>
    </Pressable>
  );
}

/** Uma ação da folha "O que fazer": o nome e, embaixo, o que ela faz com os talhões marcados. */
function Acao({ titulo, apoio, perigo = false, aoTocar }: { titulo: string; apoio?: string; perigo?: boolean; aoTocar: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={aoTocar} style={styles.acao}>
      <Text style={[styles.acaoTitulo, perigo && styles.perigoTexto]}>{titulo}</Text>
      {apoio ? <Text style={styles.detalhe}>{apoio}</Text> : null}
    </Pressable>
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
  topo: { paddingHorizontal: MARGEM_TELA, paddingTop: 14, gap: 10 },
  linhaDaBusca: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  busca: { flex: 1, height: 50, paddingHorizontal: 16, borderRadius: 25, borderWidth: 1, borderColor: cores.campoBorda, backgroundColor: cores.cartao, fontFamily: fontes.regular, fontSize: 16, color: cores.texto },
  filtros: { height: 50, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, borderRadius: 25, borderWidth: 1, borderColor: cores.campoBorda, backgroundColor: cores.cartao },
  filtrosLigados: { backgroundColor: cores.mata, borderColor: cores.mata },
  filtrosTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.texto },
  filtrosTextoLigado: { color: cores.sobreEscuro },
  contagem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 28 },
  contagemTexto: { fontFamily: fontes.regular, fontSize: 14, color: cores.textoMedio },
  marcarTodos: { minHeight: 28, justifyContent: 'center' },
  elo: { fontFamily: fontes.rotulo, fontSize: 14, color: cores.mata },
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
  barra: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: cores.cartao, borderTopWidth: 1, borderTopColor: cores.borda, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: MARGEM_TELA, paddingTop: 14 },
  barraTextos: { flex: 1, gap: 2 },
  barraTitulo: { fontFamily: fontes.rotulo, fontSize: 16, color: cores.texto },
  acoes: { height: 50, borderRadius: 25, backgroundColor: cores.milho, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 26 },
  adicionar: { minHeight: 44, borderRadius: 22, backgroundColor: cores.milho, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  acoesTexto: { fontFamily: fontes.rotulo, fontSize: 16, color: cores.sobreMilho },
  folha: { backgroundColor: cores.fundo, paddingHorizontal: MARGEM_TELA, paddingTop: 24, gap: 10, flexGrow: 1 },
  folhaTitulo: { fontFamily: fontes.titulo, fontSize: 24, lineHeight: 29, color: cores.texto, marginBottom: 4 },
  secao: { fontFamily: fontes.rotulo, fontSize: 14, color: cores.textoMedio, marginTop: 10 },
  apoio: { fontFamily: fontes.regular, fontSize: 15, lineHeight: 21, color: cores.textoMedio },
  opcao: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.cartao },
  opcaoEscolhida: { borderColor: cores.mata, backgroundColor: cores.primarioSuave },
  opcaoRotulo: { fontFamily: fontes.rotulo, fontSize: 16, lineHeight: 20, color: cores.texto },
  bolinha: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: cores.campoBorda },
  bolinhaCheia: { borderColor: cores.mata, borderWidth: 6 },
  acao: { gap: 3, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 20, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.cartao },
  acaoTitulo: { fontFamily: fontes.titulo, fontSize: 18, lineHeight: 22, color: cores.texto },
  campo: { height: 52, paddingHorizontal: 16, borderRadius: 26, borderWidth: 1, borderColor: cores.campoBorda, backgroundColor: cores.cartao, fontFamily: fontes.regular, fontSize: 16, color: cores.texto },
  botao: { minHeight: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, marginTop: 6 },
  principal: { backgroundColor: cores.milho },
  principalTexto: { fontFamily: fontes.rotulo, fontSize: 16, color: cores.sobreMilho },
  neutro: { borderWidth: 1.5, borderColor: cores.borda },
  neutroTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.texto },
  perigoTexto: { color: cores.perigoTexto },
  apagado: { opacity: 0.5 },
  andamento: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: cores.primarioSuave, borderRadius: 20, padding: 14 },
  andamentoTexto: { flex: 1, fontFamily: fontes.medio, fontSize: 14, lineHeight: 20, color: cores.texto },
  resultado: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 20, padding: 14, gap: 6 },
  falhaTitulo: { fontFamily: fontes.rotulo, fontSize: 14, color: cores.perigoTexto },
  falha: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoMedio },
  ok: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  okTexto: { fontFamily: fontes.rotulo, fontSize: 14, color: cores.mata },
});
