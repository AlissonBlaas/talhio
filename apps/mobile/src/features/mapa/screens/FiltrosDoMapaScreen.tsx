import type { OperacaoNoMapa } from '@talhio/shared';
import { ScrollView, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMaquinas } from '@/features/maquinas';
import { useTalhoes } from '@/features/talhoes';
import { BarraDeStatus } from '@/shared/components/BarraDeStatus';
import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { useFiltrosDoMapa, type FiltrosDoMapa } from '../filtros';

const OPERACOES: { valor: OperacaoNoMapa; rotulo: string; apoio: string; cor: string }[] = [
  { valor: 'plantio', rotulo: 'Plantio', apoio: 'Por onde os tratores passaram (adubação entra junto).', cor: cores.passadaPlantio },
  { valor: 'pulverizacao', rotulo: 'Pulverização', apoio: 'Por onde os pulverizadores passaram.', cor: cores.passadaPulverizacao },
  { valor: 'colheita', rotulo: 'Colheita', apoio: 'Por onde as colheitadeiras passaram.', cor: cores.passadaColheita },
];

const ESTADOS: { valor: keyof FiltrosDoMapa['maquinas']; rotulo: string; cor: string }[] = [
  { valor: 'trabalhando', rotulo: 'Trabalhando', cor: cores.folha },
  { valor: 'parada', rotulo: 'Paradas com sinal', cor: cores.parada },
  { valor: 'sem-sinal', rotulo: 'Sem sinal', cor: cores.semSinalNoMapa },
];

/** Uma linha de ligar e desligar: a cor do que ela controla, o nome, um apoio curto e a marca de ligado. */
function Linha({ rotulo, apoio, cor, ligado, aoTocar }: { rotulo: string; apoio?: string; cor?: string; ligado: boolean; aoTocar: () => void }) {
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: ligado }} accessibilityLabel={rotulo} onPress={aoTocar} style={styles.linha}>
      {cor ? <View style={[styles.cor, { backgroundColor: cor }]} /> : null}
      <View style={styles.textos}>
        <Text style={[styles.rotulo, !ligado && styles.rotuloDesligado]}>{rotulo}</Text>
        {apoio ? <Text style={styles.apoio}>{apoio}</Text> : null}
      </View>
      <View style={[styles.chave, ligado && styles.chaveLigada]}>
        <View style={[styles.pino, ligado && styles.pinoLigado]} />
      </View>
    </Pressable>
  );
}

/**
 * O que o mapa da fazenda mostra: passadas feitas por operação, passadas que faltam, máquinas por estado e o caminho
 * de hoje. Cada toque já vale no mapa (ao voltar ele está como escolhido). Aqui também fica dito até onde o passado
 * alcança, para ninguém estranhar um talhão sem as linhas antigas.
 */
export function FiltrosDoMapaScreen() {
  const { bottom } = useSafeAreaInsets();
  const { filtros, escondidos, alternarOperacao, alternarMaquinas, alternarCaminhoDeHoje, alternarPassadasQueFaltam, alternarGrupo, mostrarTudo } = useFiltrosDoMapa();
  const { talhoes } = useTalhoes();
  // Os grupos que existem, com quantos talhões cada um; '' = os que não estão em grupo nenhum.
  const grupos = [...talhoes.reduce((soma, t) => soma.set(t.grupo ?? '', (soma.get(t.grupo ?? '') ?? 0) + 1), new Map<string, number>())].sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b, 'pt-BR', { numeric: true })));
  const { maquinas } = useMaquinas();
  const quantas = (estado: string) => maquinas.filter((m) => m.status === estado).length;

  return (
    <View style={styles.tela}>
      <ScrollView contentContainerStyle={[styles.conteudo, { paddingBottom: Math.max(bottom, 16) + 16 }]} showsVerticalScrollIndicator={false}>
        <CabecalhoTela titulo="Filtros do mapa" subtitulo="Escolha o que aparece no mapa da fazenda." voltar />

        <View style={styles.corpo}>
          <View style={styles.bloco}>
            <Text style={styles.titulo}>Passadas já feitas</Text>
            {OPERACOES.map((o) => (
              <Linha key={o.valor} rotulo={o.rotulo} apoio={o.apoio} cor={o.cor} ligado={filtros.operacoes[o.valor]} aoTocar={() => alternarOperacao(o.valor)} />
            ))}
            <Linha rotulo="Passadas que faltam" apoio="As linhas tracejadas em branco." cor={cores.passadaPendente} ligado={filtros.passadasQueFaltam} aoTocar={alternarPassadasQueFaltam} />
          </View>

          <View style={styles.bloco}>
            <Text style={styles.titulo}>Máquinas</Text>
            {ESTADOS.map((e) => (
              <Linha key={e.valor} rotulo={`${e.rotulo} · ${quantas(e.valor)}`} cor={e.cor} ligado={filtros.maquinas[e.valor]} aoTocar={() => alternarMaquinas(e.valor)} />
            ))}
            <Linha rotulo="Caminho de hoje" apoio="A linha do que cada máquina andou hoje e onde parou." ligado={filtros.caminhoDeHoje} aoTocar={alternarCaminhoDeHoje} />
          </View>

          {grupos.some(([nome]) => nome !== '') ? (
            <View style={styles.bloco}>
              <Text style={styles.titulo}>Grupos de talhões</Text>
              {grupos.map(([nome, quantos]) => (
                <Linha key={nome || 'sem-grupo'} rotulo={`${nome || 'Sem grupo'} · ${quantos}`} ligado={!filtros.gruposEscondidos.includes(nome)} aoTocar={() => alternarGrupo(nome)} />
              ))}
              <Text style={styles.apoio}>Os grupos são montados em "Talhões", no menu: marque os talhões e toque em "Agrupar".</Text>
            </View>
          ) : null}

          {escondidos > 0 ? (
            <Pressable accessibilityRole="button" onPress={mostrarTudo} style={styles.botao}>
              <Text style={styles.botaoTexto}>Mostrar tudo</Text>
            </Pressable>
          ) : null}

          <View style={styles.aviso}>
            <Text style={styles.avisoTitulo}>Por que as linhas mais antigas não aparecem</Text>
            <Text style={styles.avisoTexto}>
              As passadas feitas são desenhadas pelo caminho que cada máquina percorreu, e a John Deere só fornece esse caminho dos últimos 45 dias. O que foi feito antes disso, e antes de a fazenda usar o Talhio, não tem como ser desenhado.
            </Text>
            <Text style={styles.avisoTexto}>Daqui para frente o Talhio guarda cada dia, e o mapa mostra até 6 meses para trás, uma safra inteira.</Text>
            <Text style={styles.avisoTexto}>A linha mostra por onde a máquina passou trabalhando. Para ela aparecer, a máquina precisa ter a largura do implemento informada, ou o talhão precisa ter linhas.</Text>
          </View>
        </View>
      </ScrollView>
      <BarraDeStatus sobre="verde" />
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  conteudo: { gap: 16, flexGrow: 1 },
  corpo: { gap: 16, paddingHorizontal: MARGEM_TELA },
  bloco: { borderRadius: 22, backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 },
  titulo: { fontFamily: fontes.titulo, fontSize: 18, color: cores.texto, marginBottom: 4 },
  linha: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: cores.divisor },
  cor: { width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: cores.bordaForte },
  textos: { flex: 1, gap: 2 },
  rotulo: { fontFamily: fontes.rotulo, fontSize: 16, color: cores.texto },
  rotuloDesligado: { fontFamily: fontes.medio, color: cores.textoSuave },
  apoio: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 17, color: cores.textoSuave },
  chave: { width: 50, height: 30, borderRadius: 15, padding: 3, backgroundColor: cores.bordaForte, justifyContent: 'center' },
  chaveLigada: { backgroundColor: cores.folha },
  pino: { width: 24, height: 24, borderRadius: 12, backgroundColor: cores.cartao },
  pinoLigado: { alignSelf: 'flex-end' },
  botao: { minHeight: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.milho },
  botaoTexto: { fontFamily: fontes.rotulo, fontSize: 17, color: cores.sobreMilho },
  aviso: { borderRadius: 22, backgroundColor: cores.primarioSuave, padding: 16, gap: 8 },
  avisoTitulo: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.textoSobreSuave },
  avisoTexto: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 20, color: cores.textoSobreSuave },
});
