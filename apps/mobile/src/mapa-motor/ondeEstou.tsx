import { LocationManager, UserLocation } from '@maplibre/maplibre-react-native';
import { memo, useCallback, useState, type RefObject } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { cores } from '@/shared/theme/tokens';

import type { LngLat, MapaControle } from './tipos';

/** Onde o aparelho está e o quanto essa leitura pode estar fora, em metros (o que o próprio GPS informa). */
export type Posicao = { ponto: LngLat; precisaoM: number };

/**
 * A pessoa já deixou o app ver a localização nesta abertura do app: o ponto azul aparece nos mapas sem perguntar de
 * novo. O app NUNCA pede a permissão sozinho: só quando a pessoa toca no botão.
 */
let permitiu = false;

type Leitura = NonNullable<Awaited<ReturnType<typeof LocationManager.getCurrentPosition>>>;

/**
 * A última posição publicada pelo GPS e quem está esperando a próxima. No iPhone a leitura única da biblioteca só
 * devolve o que o rastreamento já guardou, então o rastreamento é ligado aqui, por um ouvinte que fica.
 */
let ultima: Leitura | undefined;
let ouvindo = false;
const esperando = new Set<(leitura: Leitura) => void>();

function ouvirSempre() {
  if (ouvindo) return;
  try {
    LocationManager.addListener((leitura) => {
      ultima = leitura;
      esperando.forEach((avisar) => avisar(leitura));
      esperando.clear();
    });
    ouvindo = true;
  } catch {
    // sem rastreamento: `ler` cai na leitura única
  }
}

/** A posição que já temos, ou a primeira que o GPS publicar nos próximos `ms` milissegundos; nulo se nenhuma vier. */
function primeiraPosicao(ms: number): Promise<Leitura | undefined> {
  if (ultima) return Promise.resolve(ultima);
  return new Promise((resolve) => {
    const aviso = (leitura: Leitura) => {
      clearTimeout(prazo);
      resolve(leitura);
    };
    const prazo = setTimeout(() => {
      esperando.delete(aviso);
      resolve(undefined);
    }, ms);
    esperando.add(aviso);
  });
}

/**
 * A localização de quem usa o app, só no aparelho: nada é enviado ao servidor. `ler` pede a permissão (na primeira
 * vez o sistema pergunta) e devolve a posição; nulo = sem permissão ou sem leitura do GPS.
 */
export function useOndeEstou() {
  const [mostrar, setMostrar] = useState(permitiu);
  const [buscando, setBuscando] = useState(false);
  const ler = useCallback(async (): Promise<Posicao | 'sem-permissao' | 'sem-posicao'> => {
    setBuscando(true);
    try {
      if (!(await LocationManager.requestPermissions())) return 'sem-permissao';
      permitiu = true;
      setMostrar(true);
      // A leitura única falha com facilidade (GPS ainda frio, lugar fechado). Se falhar, espera a primeira posição que o
      // GPS publicar, por até 12 s.
      ouvirSempre();
      const lida = ultima ?? (await LocationManager.getCurrentPosition()) ?? (await primeiraPosicao(12_000));
      if (!lida) return 'sem-posicao';
      return { ponto: [lida.coords.longitude, lida.coords.latitude], precisaoM: lida.coords.accuracy };
    } catch {
      return 'sem-posicao';
    } finally {
      setBuscando(false);
    }
  }, []);
  return { /** Desenhar o ponto azul (`CamadaOndeEstou`) dentro do mapa. */ mostrar, buscando, ler };
}

let perguntou = false;

/**
 * Pede a permissão de localização ao abrir o app (a janela do próprio iOS ou Android), UMA vez por abertura. Se a
 * pessoa já permitiu, o sistema não pergunta; se negou, no iOS não pergunta de novo e o botão "Onde estou" avisa.
 */
export function pedirLocalizacaoAoAbrir() {
  if (perguntou) return;
  perguntou = true;
  Promise.resolve()
    .then(async () => {
      if (await LocationManager.requestPermissions()) permitiu = true;
    })
    .catch(() => undefined);
}

/** O que dizer quando a leitura não veio. */
export function avisarSemLocalizacao(motivo: 'sem-permissao' | 'sem-posicao') {
  if (motivo === 'sem-permissao') Alert.alert('Localização desligada', 'O Talhio não tem permissão para ver onde você está. Libere a localização do Talhio nos ajustes do celular e toque de novo.');
  else Alert.alert('Não achei sua localização', 'O celular não informou a posição agora. Em lugar aberto costuma levar alguns segundos: tente de novo.');
}

/** O ponto azul de onde a pessoa está, com o círculo da incerteza. Vai DENTRO do `MapaBase`, só quando `mostrar`. */
export const CamadaOndeEstou = memo(function CamadaOndeEstou() {
  return <UserLocation accuracy minDisplacement={2} />;
});

type Props = {
  /** O mesmo `ref` passado ao `MapaBase`. */
  controle: RefObject<MapaControle | null>;
  /** O que `useOndeEstou` devolve (a tela é quem desenha a `CamadaOndeEstou` dentro do mapa). */
  onde: ReturnType<typeof useOndeEstou>;
  style?: StyleProp<ViewStyle>;
};

/** Botão "onde estou": pede a localização e leva o mapa até a pessoa. */
export function BotaoOndeEstou({ controle, onde, style }: Props) {
  const ir = async () => {
    const lida = await onde.ler();
    if (typeof lida === 'string') return avisarSemLocalizacao(lida);
    controle.current?.irPara(lida.ponto, { zoomMinimo: 16 });
  };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Ir para onde estou" accessibilityState={{ busy: onde.buscando }} disabled={onde.buscando} onPress={() => void ir()} style={[styles.botao, style]}>
      {onde.buscando ? (
        <ActivityIndicator color={cores.sobreEscuro} />
      ) : (
        <Svg width={22} height={22} viewBox="0 0 22 22">
          <Circle cx={11} cy={11} r={6} stroke={cores.sobreEscuro} strokeWidth={2} fill="none" />
          <Circle cx={11} cy={11} r={2.2} fill={onde.mostrar ? cores.milho : cores.sobreEscuro} />
          <Path d="M11 1v3M11 18v3M1 11h3M18 11h3" stroke={cores.sobreEscuro} strokeWidth={2} strokeLinecap="round" />
        </Svg>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  botao: { width: 44, height: 44, borderRadius: 14, backgroundColor: cores.controleMapa, alignItems: 'center', justifyContent: 'center' },
});
