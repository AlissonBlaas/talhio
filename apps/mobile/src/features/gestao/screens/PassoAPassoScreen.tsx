import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, SlideInLeft, SlideInRight } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { Icone } from '@/shared/components/Icone';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { DesenhoDaArea, DesenhoDoCaderno, DesenhoDoComeco, DesenhoDoEstoque, DesenhoDosCustos } from '../components/DesenhosDoPassoAPasso';
import { useSouAdmin } from '../hooks/useGestao';
import { marcarPassoAPassoVisto } from '../passoAPasso';

type Passo = {
  titulo: string;
  texto: string;
  detalhe?: string;
  desenho: ReactNode;
};

/** O que a gestão da safra faz, na ordem em que a pessoa vai usar. Só o que o produto já faz. */
const PASSOS: Passo[] = [
  {
    titulo: 'O custo da safra, sem planilha',
    texto: 'Sementes, fertilizantes, defensivos e diesel somados por hectare e por talhão. Você vê quanto a safra já custou até hoje.',
    desenho: <DesenhoDosCustos />,
  },
  {
    titulo: 'Um caderno para cada talhão',
    texto: 'Cada talhão tem a sua linha do tempo: o que já foi feito e o que está planejado. Os planos que você faz no Talhio entram sozinhos.',
    detalhe: 'Linha cheia é o que foi feito. Tracejada é o que ainda falta.',
    desenho: <DesenhoDoCaderno />,
  },
  {
    titulo: 'A área feita vem das máquinas',
    texto: 'Você não precisa anotar quantos hectares foram feitos. O Talhio mede pelo caminho das máquinas que trabalharam no talhão.',
    detalhe: 'Para isso, cada máquina precisa estar com o implemento e a largura certos.',
    desenho: <DesenhoDaArea />,
  },
  {
    titulo: 'O estoque baixa sozinho',
    texto: 'O que sai do estoque é a dose do plano vezes a área já feita. Até alguém tocar em "Confirmar o que foi feito" no caderno, esse número aparece como estimado (≈).',
    detalhe: 'O saldo e o aviso de falta só aparecem para insumo que tem compra lançada.',
    desenho: <DesenhoDoEstoque />,
  },
  {
    titulo: 'Comece pelas compras',
    texto: 'Lance o que a fazenda comprou de insumos, com a quantidade e o preço. É isso que dá o saldo do estoque e o custo da safra.',
    detalhe: 'Com compras lançadas, o relatório no WhatsApp também leva como está o estoque dos insumos.',
    desenho: <DesenhoDoComeco />,
  },
];

/**
 * Passo a passo da gestão da safra: abre sozinho na primeira vez que a pessoa entra na gestão neste aparelho e
 * pode ser visto de novo pelo botão no fim da gestão (`?rever=1`). Concluir ou pular marca como visto.
 */
export function PassoAPassoScreen() {
  const router = useRouter();
  const { bottom } = useSafeAreaInsets();
  const { rever } = useLocalSearchParams<{ rever?: string }>();
  const revendo = rever === '1';
  const admin = useSouAdmin();
  const [indice, setIndice] = useState(0);
  const [indo, setIndo] = useState<'frente' | 'tras'>('frente');
  const passo = PASSOS[indice];
  const ultimo = indice === PASSOS.length - 1;

  const ir = (para: number) => {
    setIndo(para > indice ? 'frente' : 'tras');
    setIndice(para);
  };

  // Veio do botão da gestão: volta para ela. Primeira vez: a gestão entra no lugar do passo a passo.
  const entrarNaGestao = () => {
    marcarPassoAPassoVisto();
    if (revendo && router.canGoBack()) router.back();
    else router.replace('/gestao');
  };

  const lancarCompra = () => {
    marcarPassoAPassoVisto();
    if (revendo) {
      router.replace('/gestao/compra');
      return;
    }
    router.replace('/gestao');
    router.push('/gestao/compra');
  };

  const entrada = indo === 'frente' ? SlideInRight.duration(320) : SlideInLeft.duration(320);

  return (
    <View style={styles.tela}>
      <CabecalhoTela
        voltar
        titulo="Gestão da safra"
        subtitulo={`Passo ${indice + 1} de ${PASSOS.length}`}
        progresso={PASSOS.map((_, i) => i <= indice)}
        direita={
          !ultimo ? (
            <Pressable accessibilityRole="button" onPress={entrarNaGestao} hitSlop={8} style={styles.pular}>
              <Text style={styles.pularTexto}>Pular</Text>
            </Pressable>
          ) : null
        }
      />

      {/* Só o conteúdo do passo rola; o cabeçalho e os botões ficam sempre à vista. */}
      <ScrollView style={styles.rolagem} contentContainerStyle={styles.rolagemConteudo} showsVerticalScrollIndicator={false}>
        <Animated.View key={indice} entering={entrada} style={styles.corpo}>
          <View style={styles.abertura}>
            <Text style={styles.titulo}>{passo.titulo}</Text>
            <Text style={styles.texto}>{passo.texto}</Text>
          </View>
          {passo.desenho}
          {passo.detalhe ? (
            <Animated.View entering={FadeIn.delay(400).duration(300)} style={styles.detalhe}>
              <Text style={styles.detalheTexto}>{passo.detalhe}</Text>
            </Animated.View>
          ) : null}
        </Animated.View>
      </ScrollView>

      <View style={[styles.botoes, { paddingBottom: Math.max(bottom, 16) }]}>
        {ultimo ? (
          <>
            {admin ? <Principal rotulo="Lançar a primeira compra" aoTocar={lancarCompra} /> : null}
            {admin ? <Secundario rotulo="Ir para a gestão" aoTocar={entrarNaGestao} /> : <Principal rotulo="Ir para a gestão" aoTocar={entrarNaGestao} />}
          </>
        ) : (
          <Principal rotulo="Continuar" aoTocar={() => ir(indice + 1)} />
        )}
        {indice > 0 ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Voltar ao passo ${indice}`} onPress={() => ir(indice - 1)} hitSlop={6} style={styles.anterior}>
            <Icone nome="voltar" cor={cores.mata} tamanho={18} espessura={2.4} />
            <Text style={styles.anteriorTexto}>Passo anterior</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function Principal({ rotulo, aoTocar }: { rotulo: string; aoTocar: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={aoTocar} style={({ pressed }) => [styles.botao, pressed && { opacity: 0.85 }]}>
      <Text style={styles.botaoTexto}>{rotulo}</Text>
    </Pressable>
  );
}

function Secundario({ rotulo, aoTocar }: { rotulo: string; aoTocar: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={aoTocar} style={({ pressed }) => [styles.secundario, pressed && { opacity: 0.85 }]}>
      <Text style={styles.secundarioTexto}>{rotulo}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  rolagem: { flex: 1 },
  rolagemConteudo: { paddingBottom: 20 },
  corpo: { paddingHorizontal: MARGEM_TELA, paddingTop: 20, gap: 16 },
  abertura: { gap: 6 },
  titulo: {
    fontFamily: fontes.titulo,
    fontSize: 26,
    lineHeight: 31,
    color: cores.texto,
  },
  texto: {
    fontFamily: fontes.regular,
    fontSize: 16,
    lineHeight: 23,
    color: cores.textoMedio,
  },
  detalhe: {
    backgroundColor: cores.primarioSuave,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  detalheTexto: {
    fontFamily: fontes.medio,
    fontSize: 14,
    lineHeight: 20,
    color: cores.textoSobreSuave,
  },
  botoes: {
    paddingHorizontal: MARGEM_TELA,
    paddingTop: 12,
    gap: 6,
    backgroundColor: cores.fundo,
    borderTopWidth: 1,
    borderTopColor: cores.divisor,
  },
  botao: {
    minHeight: 52,
    borderRadius: 26,
    backgroundColor: cores.milho,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  botaoTexto: {
    fontFamily: fontes.rotulo,
    fontSize: 17,
    color: cores.sobreMilho,
  },
  secundario: {
    minHeight: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: cores.bordaForte,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  secundarioTexto: {
    fontFamily: fontes.rotulo,
    fontSize: 16,
    color: cores.mata,
  },
  anterior: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
  },
  anteriorTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.mata },
  pular: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(241,242,236,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pularTexto: {
    fontFamily: fontes.rotulo,
    fontSize: 15,
    color: cores.textoSobreEscuro,
  },
});
