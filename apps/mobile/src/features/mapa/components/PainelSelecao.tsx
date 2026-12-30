import type { AguaNoTempo, Operacao, RelevoDoTalhao } from '@talhio/shared';
import { Fragment, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ImplementoDaMaquina, StatusPill } from '@/features/maquinas';
import { ArquivarTalhao, CriarNaDeere } from '@/features/talhoes';
import { Icone } from '@/shared/components/Icone';
import { hectares, horaDoDia, horasMinutos, minusculaInicial, siglaTalhao } from '@/shared/lib/format';
import { useSouAdmin } from '@/shared/lib/sessao';
import { cores, fontes } from '@/shared/theme/tokens';

import { useAlturaDoTeclado } from '../hooks/useAlturaDoTeclado';
import { HistoricoDaAgua } from './HistoricoDaAgua';
import type { Selecao } from '../hooks/useMapaDaFazenda';

/** As operações que o mapa pinta nas passadas feitas, com a MESMA cor da linha no mapa. */
const FEITO = {
  plantio: { rotulo: 'Plantio', cor: cores.passadaPlantio },
  pulverizacao: { rotulo: 'Pulverização', cor: cores.passadaPulverizacao },
  colheita: { rotulo: 'Colheita', cor: cores.passadaColheita },
} as const;

const OPERACAO: Record<Operacao, { rotulo: string; texto: string; fundo: string; cor: string }> = {
  plantio: { rotulo: 'Plantio', texto: cores.plantioTexto, fundo: cores.plantioFundo, cor: cores.plantio },
  pulverizacao: { rotulo: 'Pulverização', texto: cores.pulverizacaoTexto, fundo: cores.pulverizacaoFundo, cor: cores.pulverizacao },
  adubacao: { rotulo: 'Adubação', texto: cores.plantioTexto, fundo: cores.plantioFundo, cor: cores.plantio },
  colheita: { rotulo: 'Colheita', texto: cores.sucesso, fundo: cores.sucessoFundo, cor: cores.sucesso },
};

const metros = (m: number) => `${m.toFixed(1).replace('.', ',')} m`;

type Props = {
  selecao: Selecao;
  /** No mapa em 3D: a ficha não passa da metade da tela (o que sobra, rola). A página centra o que foi tocado na metade de cima. */
  ateAMetade?: boolean;
  /** Só no mapa em 3D: a altitude do talhão, junto com o resto da ficha. */
  altitude?: RelevoDoTalhao | null;
  /** Só no mapa em 3D com a água ligada: o que a imagem mostra do talhão e, comparando dois dias, o que mudou. */
  agua?: { rotulo: string; valor: string }[];
  /** Só no 3D com a água ligada: o que as imagens guardadas viram no talhão. */
  aguaNoTempo?: AguaNoTempo | null;
  aoFechar: () => void;
  aoVerMaquina: (maquinaId: string) => void;
  aoPlanejar: (talhaoId: string) => void;
  aoLinhaAb: (talhaoId: string) => void;
  /** Editar o talhão: só aparece nos desenhados no app. */
  aoEditarTalhao: (talhaoId: string) => void;
};

const SEM_AGUA: never[] = [];

/** Painel inferior do mapa: legenda quando nada está selecionado, detalhes quando há seleção. */
export function PainelSelecao({ selecao, ateAMetade = false, altitude = null, agua = SEM_AGUA, aguaNoTempo = null, aoFechar, aoVerMaquina, aoPlanejar, aoLinhaAb, aoEditarTalhao }: Props) {
  const { bottom } = useSafeAreaInsets();
  // Com o teclado aberto (largura do implemento), o painel sobe junto: senão o campo ficaria atrás do teclado.
  const teclado = useAlturaDoTeclado();
  // Linha, plano e as opções do talhão mudam a fazenda: quem só consulta vê os dados, sem esses botões.
  const admin = useSouAdmin();
  const Corpo = ateAMetade ? CorpoQueRola : Fragment;
  // Com a água ligada, a ficha mostra a altitude e a água; o resto do talhão fica atrás de um toque.
  const Resto = agua.length > 0 ? RestoDaFicha : Fragment;
  return (
    <View style={[styles.painel, ateAMetade && styles.ateAMetade, teclado > 0 ? { bottom: teclado, paddingBottom: 16 } : { paddingBottom: Math.max(bottom, 22) + 8 }]}>
      <View style={styles.alca} />
      <Corpo>
        {selecao === null ? (
          <View style={styles.bloco}>
            <Text style={styles.titulo18}>Toque em um talhão ou máquina</Text>
            <View style={styles.legenda}>
              <ItemLegenda cor={cores.plantio} rotulo="Plantio" />
              <ItemLegenda cor={cores.pulverizacao} rotulo="Pulverização" />
              <ItemLegenda rotulo="Sem operação" />
            </View>
          </View>
        ) : selecao.tipo === 'maquina' ? (
          <View style={styles.bloco}>
            <Cabecalho
              titulo={selecao.maquina.nome}
              subtitulo={
                [selecao.maquina.operador, selecao.maquina.implemento ? minusculaInicial(selecao.maquina.implemento) : null].filter(Boolean).join(' · ') ||
                'Sem operador escalado'
              }
              aoFechar={aoFechar}>
              <StatusPill maquina={selecao.maquina} />
            </Cabecalho>
            <View style={styles.dados}>
              <Dado rotulo="Talhão" valor={selecao.maquina.talhaoNome ? siglaTalhao(selecao.maquina.talhaoNome) : '—'} />
              <Dado rotulo="Horas hoje" valor={horasMinutos(selecao.maquina.horasHoje)} />
              <Dado rotulo="Área hoje" valor={hectares(selecao.maquina.areaHojeHa)} />
            </View>
            {/* Só o essencial aqui, para o painel não cobrir o mapa: motor, combustível, paradas e o uso do dia ficam em "Ver máquina". */}
            <Text style={styles.linhaInfo} numberOfLines={1}>
              {selecao.maquina.status === 'sem-sinal'
                ? `Sem sinal desde ${horaDoDia(selecao.maquina.ultimoSinal)}`
                : [
                    selecao.maquina.velocidadeKmH === null ? null : `${selecao.maquina.velocidadeKmH.toFixed(1).replace('.', ',')} km/h`,
                    selecao.maquina.motorLigado ? 'motor ligado' : 'motor desligado',
                    'sinal agora',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
            </Text>
            {/* Qual implemento está na máquina, e trocar ali mesmo: a largura vem do cadastro dele. */}
            <ImplementoDaMaquina key={selecao.maquina.id} maquina={selecao.maquina} compacto />
            <Botao rotulo="Ver máquina" onPress={() => aoVerMaquina(selecao.maquina.id)} />
          </View>
        ) : (
          <View style={styles.bloco}>
            <Cabecalho
              titulo={selecao.talhao.nome}
              subtitulo={[selecao.talhao.cultura, hectares(selecao.talhao.areaHa)].filter(Boolean).join(' · ')}
              aoFechar={aoFechar}>
              <PillOperacao operacao={selecao.talhao.operacao} />
            </Cabecalho>
            {altitude ? (
              <Text style={styles.linhaInfo}>
                Altitude média {metros(altitude.mediaM)}, de {metros(altitude.minM)} a {metros(altitude.maxM)}
              </Text>
            ) : null}
            {agua.length > 0 ? (
              <View style={styles.agua}>
                {agua.map(({ rotulo, valor }) => (
                  <View key={rotulo} style={styles.aguaLinha}>
                    <Text style={styles.aguaRotulo}>{rotulo}</Text>
                    <Text style={styles.aguaValor}>{valor}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {aguaNoTempo ? <HistoricoDaAgua tempo={aguaNoTempo} /> : null}
            <Resto key={selecao.talhao.id}>
              {selecao.talhao.operacao && selecao.talhao.percentualFeito !== null ? (
                <View style={styles.progresso}>
                  <View style={styles.progressoTopo}>
                    <Text style={styles.progressoTitulo}>{Math.round(selecao.talhao.percentualFeito)}% feito</Text>
                    <Text style={styles.progressoDetalhe}>
                      {hectares((selecao.talhao.areaHa * selecao.talhao.percentualFeito) / 100)} de {hectares(selecao.talhao.areaHa)}
                    </Text>
                  </View>
                  <View style={styles.trilho}>
                    <View style={[styles.barra, { width: `${selecao.talhao.percentualFeito}%`, backgroundColor: OPERACAO[selecao.talhao.operacao].cor }]} />
                  </View>
                </View>
              ) : null}
              {/* Legenda e andamento por operação: a cor de cada linha do mapa e quanto do talhão ela já cobriu. */}
              {selecao.linhas.feitoPorOperacao.length > 0 ? (
                <View style={styles.feito}>
                  {selecao.linhas.feitoPorOperacao.map((p) => (
                    <View key={p.operacao} style={[styles.feitoLinha, !p.ligada && styles.feitoEscondido]}>
                      <View style={[styles.feitoCor, { backgroundColor: FEITO[p.operacao].cor }]} />
                      <Text style={styles.feitoNome}>{FEITO[p.operacao].rotulo}</Text>
                      <View style={styles.feitoTrilho}>
                        <View style={[styles.barra, { width: `${p.medido ? Math.min(100, p.cobertaPct) : 0}%`, backgroundColor: FEITO[p.operacao].cor }]} />
                      </View>
                      <Text style={styles.feitoPct}>{!p.ligada ? 'oculto' : p.medido ? `${Math.round(p.cobertaPct)}%` : 's/ medida'}</Text>
                    </View>
                  ))}
                  {selecao.linhas.feitoPorOperacao.some((p) => !p.medido) ? <Text style={styles.feitoNota}>Sem medida: o mapa mostra por onde a máquina passou, mas falta a largura do implemento dela para calcular a área.</Text> : null}
                </View>
              ) : null}
              {/* Uma linha no lugar das três caixas (a área já está no topo): só o que existe neste talhão agora. */}
              {resumoDoTalhao(selecao) ? (
                <Text style={styles.linhaInfo} numberOfLines={1}>
                  {resumoDoTalhao(selecao)}
                </Text>
              ) : null}
              {admin ? (
                <>
                  <View style={styles.botoes}>
                    <Pressable accessibilityRole="button" onPress={() => aoLinhaAb(selecao.talhao.id)} style={[styles.botao, styles.botaoSecundario]}>
                      <Text style={[styles.botaoTexto, { color: cores.texto }]}>{selecao.linhas.propria ? 'Trocar linha' : 'Criar linha AB'}</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" onPress={() => aoPlanejar(selecao.talhao.id)} style={[styles.botao, styles.botaoLargo]}>
                      <Text style={styles.botaoTexto}>Planejar e enviar</Text>
                    </Pressable>
                  </View>
                  {/* O que se usa pouco (John Deere, editar, arquivar) fica fechado: aberto, o painel cobria o mapa inteiro. */}
                  <MaisOpcoes key={selecao.talhao.id}>
                    <CriarNaDeere talhao={selecao.talhao} />
                    {selecao.talhao.doApp || selecao.talhao.deArquivo ? (
                      <Pressable accessibilityRole="button" onPress={() => aoEditarTalhao(selecao.talhao.id)} style={styles.editar}>
                        <Text style={styles.editarTexto}>Editar este talhão</Text>
                      </Pressable>
                    ) : null}
                    {/* Qualquer talhão pode ser arquivado; apagar de vez é pela tela de arquivados (Config). */}
                    <ArquivarTalhao talhao={selecao.talhao} aoArquivar={aoFechar} />
                  </MaisOpcoes>
                </>
              ) : null}
            </Resto>
          </View>
        )}
      </Corpo>
    </View>
  );
}

/** O conteúdo da ficha, que rola quando passa da altura permitida. */
function CorpoQueRola({ children }: { children: ReactNode }) {
  return (
    <ScrollView style={styles.rola} bounces={false} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

/** O que há no talhão agora, em uma linha: máquinas, passadas e a linha de plantio. Nulo = nada a dizer. */
function resumoDoTalhao(selecao: Extract<NonNullable<Selecao>, { tipo: 'talhao' }>): string | null {
  const { linhas, maquinasNoTalhao, talhao } = selecao;
  const partes = [
    maquinasNoTalhao > 0 ? `${maquinasNoTalhao} ${maquinasNoTalhao === 1 ? 'máquina aqui' : 'máquinas aqui'}` : null,
    linhas.total === 0 ? null : talhao.operacao || linhas.feitasPor === 'caminho' ? `${linhas.feitas} de ${linhas.total} passadas` : `${linhas.total} passadas`,
    linhas.direcaoGraus === null ? null : linhas.tipo === 'curva' ? `linhas curvas: ${linhas.nome}` : `linha AB: ${linhas.nome} · ${Math.round(linhas.direcaoGraus)}°`,
  ].filter(Boolean);
  return partes.length ? partes.join(' · ') : null;
}

/** O andamento e os botões do talhão, recolhidos enquanto a ficha mostra a água. */
function RestoDaFicha({ children }: { children: ReactNode }) {
  return (
    <MaisOpcoes abrir="Ver tudo do talhão" fechar="Ver menos">
      {children}
    </MaisOpcoes>
  );
}

/** As ações de pouco uso do talhão, fechadas até a pessoa pedir. Volta a fechar quando outro talhão é tocado (`key`). */
function MaisOpcoes({ children, abrir = 'Mais opções', fechar = 'Menos opções' }: { children: ReactNode; abrir?: string; fechar?: string }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: aberto }} onPress={() => setAberto((antes) => !antes)} style={styles.mais}>
        <Text style={styles.maisTexto}>{aberto ? fechar : abrir}</Text>
        <View style={{ transform: [{ rotate: aberto ? '90deg' : '270deg' }] }}>
          <Icone nome="voltar" cor={cores.textoMedio} tamanho={14} espessura={2.2} />
        </View>
      </Pressable>
      {aberto ? children : null}
    </>
  );
}

function Cabecalho({ titulo, subtitulo, aoFechar, children }: { titulo: string; subtitulo: string; aoFechar: () => void; children: ReactNode }) {
  return (
    <View style={styles.cabecalho}>
      <View style={styles.titulos}>
        <Text style={styles.titulo20} numberOfLines={1}>
          {titulo}
        </Text>
        <Text style={styles.subtitulo} numberOfLines={1}>
          {subtitulo}
        </Text>
      </View>
      <View style={styles.acoes}>
        {children}
        <Pressable accessibilityRole="button" accessibilityLabel="Fechar" hitSlop={6} onPress={aoFechar} style={styles.fechar}>
          <Icone nome="fechar" cor={cores.texto} tamanho={16} espessura={2} />
        </Pressable>
      </View>
    </View>
  );
}

function PillOperacao({ operacao }: { operacao: Operacao | null }) {
  const visual = operacao ? OPERACAO[operacao] : { rotulo: 'Aguardando', texto: cores.neutro, fundo: cores.neutroFundo };
  return (
    <View style={[styles.pill, { backgroundColor: visual.fundo }]}>
      <Text style={[styles.pillTexto, { color: visual.texto }]}>{visual.rotulo}</Text>
    </View>
  );
}

function Dado({ rotulo, valor, aviso = false }: { rotulo: string; valor: string; aviso?: boolean }) {
  return (
    <View style={styles.dado}>
      <Text style={styles.dadoRotulo}>{rotulo}</Text>
      <Text style={[styles.dadoValor, aviso ? styles.aviso : null]} numberOfLines={1}>
        {valor}
      </Text>
    </View>
  );
}

function Botao({ rotulo, onPress }: { rotulo: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.botao}>
      <Text style={styles.botaoTexto}>{rotulo}</Text>
    </Pressable>
  );
}

function ItemLegenda({ cor, rotulo }: { cor?: string; rotulo: string }) {
  return (
    <View style={styles.itemLegenda}>
      <View style={[styles.amostra, cor ? { backgroundColor: cor } : styles.amostraVazada]} />
      <Text style={styles.legendaTexto}>{rotulo}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  painel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: cores.cartao,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 10,
    paddingHorizontal: 20,
    gap: 14,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -8 },
    elevation: 16,
  },
  ateAMetade: { maxHeight: '50%' },
  rola: { flexGrow: 0, flexShrink: 1 },
  alca: { width: 40, height: 5, borderRadius: 3, backgroundColor: cores.alca, alignSelf: 'center' },
  bloco: { gap: 14 },
  titulo18: { fontFamily: fontes.titulo, fontSize: 18, lineHeight: 19, color: cores.texto },
  titulo20: { fontFamily: fontes.titulo, fontSize: 20, lineHeight: 22, color: cores.texto },
  subtitulo: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 16, color: cores.textoSuave },
  legenda: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  itemLegenda: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  amostra: { width: 14, height: 10, borderRadius: 3 },
  amostraVazada: { borderWidth: 2, borderColor: cores.talhaoContorno },
  legendaTexto: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 15, color: cores.textoMedio },
  cabecalho: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  titulos: { flex: 1, gap: 3 },
  acoes: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fechar: { width: 36, height: 36, borderRadius: 18, backgroundColor: cores.fundo, alignItems: 'center', justifyContent: 'center' },
  pill: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999 },
  pillTexto: { fontFamily: fontes.semi, fontSize: 12, lineHeight: 15 },
  dados: { flexDirection: 'row', gap: 8 },
  dado: { flex: 1, backgroundColor: cores.fundo, borderRadius: 22, paddingVertical: 10, paddingHorizontal: 12, gap: 2 },
  dadoRotulo: { fontFamily: fontes.regular, fontSize: 11, lineHeight: 14, color: cores.textoSuave },
  dadoValor: { fontFamily: fontes.semi, fontSize: 15, lineHeight: 19, color: cores.texto },
  agua: { gap: 4 },
  aguaLinha: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  aguaRotulo: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoSuave },
  aguaValor: { flex: 1, textAlign: 'right', fontFamily: fontes.semi, fontSize: 14, lineHeight: 18, color: cores.texto },
  botao: { height: 48, borderRadius: 999, backgroundColor: cores.milho, alignItems: 'center', justifyContent: 'center' },
  feito: { gap: 6 },
  feitoLinha: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  feitoEscondido: { opacity: 0.45 },
  feitoCor: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: cores.passadaBorda },
  feitoNome: { width: 96, fontFamily: fontes.medio, fontSize: 13, color: cores.texto },
  feitoTrilho: { flex: 1, height: 8, borderRadius: 4, backgroundColor: cores.fundo, overflow: 'hidden' },
  feitoNota: { fontFamily: fontes.regular, fontSize: 11, lineHeight: 15, color: cores.textoSuave },
  feitoPct: { width: 64, textAlign: 'right', fontFamily: fontes.semi, fontSize: 13, color: cores.texto },
  progresso: { gap: 6 },
  progressoTopo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  progressoTitulo: { fontFamily: fontes.semi, fontSize: 14, lineHeight: 18, color: cores.texto },
  progressoDetalhe: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 15, color: cores.textoSuave },
  trilho: { height: 8, borderRadius: 4, backgroundColor: cores.fundo, overflow: 'hidden' },
  barra: { height: 8, borderRadius: 4 },
  aviso: { color: cores.aviso },
  linhaInfo: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 15, color: cores.textoSuave },
  botoes: { flexDirection: 'row', gap: 8 },
  mais: { height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: -6, marginBottom: -8 },
  maisTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.textoMedio },
  editar: { height: 44, alignItems: 'center', justifyContent: 'center', marginTop: -6, marginBottom: -8 },
  editarTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.textoMedio, textDecorationLine: 'underline' },
  botaoSecundario: { flex: 1, backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.bordaForte },
  botaoLargo: { flex: 2 },
  botaoTexto: { fontFamily: fontes.rotulo, fontSize: 16, color: cores.sobreMilho },
});
