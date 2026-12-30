import { AvisoDoMapa3DSchema, CAMINHO_DO_MAPA_3D, fichaDaAgua, type DadosDoMapa3D, type PedidoDaAgua } from '@talhio/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';
import type { WebView, WebViewMessageEvent } from 'react-native-webview';

import { useAgua, useDatasDaAgua, useHistoricoDaAgua, useRelevo, useRelevoEmPdf } from '@/features/talhoes';
import { CURVA_DO_CABECALHO } from '@/shared/components/CabecalhoTela';
import { compartilharArquivo } from '@/shared/lib/compartilharArquivo';
import { siglaTalhao } from '@/shared/lib/format';

import { nomeCurtoDoTalhao } from '../rotulos';
import { useMapaDaFazenda } from './useMapaDaFazenda';

const PAINEL = process.env.EXPO_PUBLIC_URL_DO_PAINEL ?? 'https://app.talhio.com.br';
const ENDERECO = `${PAINEL}${CAMINHO_DO_MAPA_3D}`;
/** A página que não abriu neste tempo não vai abrir: sinal fraco ou painel fora do ar. */
const PRAZO_PARA_ABRIR_MS = 25_000;

/** A página manda JPEG (com a foto de satélite) ou PNG; o começo do arquivo diz qual é. */
const compartilhar = (base64: string) => {
  const tipo = base64.startsWith('/9j/') ? 'jpg' : 'png';
  return compartilharArquivo(base64, `relevo-dos-talhoes.${tipo}`, tipo, 'Relevo dos talhões');
};

/**
 * O mapa em 3D: uma página do painel web desenha o terreno (a biblioteca de mapas do celular não sabe), e daqui saem
 * os dados. A página não recebe login nem token, só o que vai desenhado: talhões, máquinas e relevo.
 */
export function useMapa3D() {
  const mapa = useMapaDaFazenda();
  const { relevo, erro: erroDoRelevo, atualizar: relerRelevo } = useRelevo();
  const pdf = useRelevoEmPdf();
  /** O que a página pediu: a última imagem, a de um dia ou dois dias para comparar. Nulo = a água não foi ligada. */
  const [pedidoDaAgua, setPedidoDaAgua] = useState<PedidoDaAgua | null>(null);
  const { agua, erro: erroDaAgua, atualizar: relerAgua } = useAgua(pedidoDaAgua);
  const datasDaAgua = useDatasDaAgua(pedidoDaAgua !== null);
  const motivoSemAgua = erroDaAgua?.message ?? null;
  const pagina = useRef<WebView<object>>(null);
  /** Quantas vezes a página avisou que abriu: cada aviso (ela pode se recarregar sozinha) recebe tudo de novo. */
  const [aberturas, setAberturas] = useState(0);
  const pronta = aberturas > 0;
  const [falhou, setFalhou] = useState(false);
  /** Muda para montar a página de novo (tentar de novo, ou o sistema matou o processo dela). */
  const [vez, setVez] = useState(0);

  const { talhoes, talhoesGeo, maquinas, maquinasGeo } = mapa;
  const dosTalhoes = useMemo<DadosDoMapa3D['talhoes']>(() => {
    const feito = new Map(talhoesGeo.features.map((f) => [f.properties.id, f.properties]));
    return talhoes.map((t) => ({ id: t.id, nome: t.nome, curto: siglaTalhao(nomeCurtoDoTalhao(t.nome, t.grupo)), grupo: t.grupo, areaHa: t.areaHa, contorno: t.contorno, feita: feito.get(t.id)?.feita, feito: feito.get(t.id)?.feito }));
  }, [talhoes, talhoesGeo]);
  const dasMaquinas = useMemo<DadosDoMapa3D['maquinas']>(() => {
    const nomes = new Map(maquinas.map((m) => [m.id, m.nome]));
    return maquinasGeo.features.map((f) => ({ id: f.properties.id, nome: nomes.get(f.properties.id) ?? 'Máquina', status: f.properties.status, desenho: f.properties.desenho, lng: f.geometry.coordinates[0]!, lat: f.geometry.coordinates[1]! }));
  }, [maquinas, maquinasGeo]);

  // O chão já coberto no talhão escolhido, como no mapa normal.
  const { areaFeitaGeo, talhaoSelecionadoId, maquinaSelecionadaId } = mapa;
  const daAreaFeita = useMemo<DadosDoMapa3D['areaFeita']>(() => areaFeitaGeo.features.map((f) => ({ operacao: f.properties.operacao, rastro: f.properties.rastro, retangulos: f.geometry.coordinates as [number, number][][][] })), [areaFeitaGeo]);

  // Cada parte vai quando muda: a posição nova de um trator não leva os contornos nem o terreno junto.
  const entregar = (dados: DadosDoMapa3D) => pagina.current?.injectJavaScript(`window.receberDoApp && window.receberDoApp(${JSON.stringify(dados)}); true;`);
  useEffect(() => {
    if (aberturas && !mapa.carregando) entregar({ talhoes: dosTalhoes });
  }, [aberturas, mapa.carregando, dosTalhoes]);
  useEffect(() => {
    if (aberturas) entregar({ maquinas: dasMaquinas });
  }, [aberturas, dasMaquinas]);
  useEffect(() => {
    if (aberturas && relevo) entregar({ relevo });
  }, [aberturas, relevo]);

  // Vai mesmo nula: é como a página sabe que este aplicativo busca a água, e mostra o botão.
  useEffect(() => {
    if (aberturas) entregar({ agua, erroDaAgua: motivoSemAgua });
  }, [aberturas, agua, motivoSemAgua]);

  useEffect(() => {
    if (aberturas) entregar({ datasDaAgua });
  }, [aberturas, datasDaAgua]);

  useEffect(() => {
    if (aberturas) entregar({ areaFeita: daAreaFeita });
  }, [aberturas, daAreaFeita]);
  // Quem guarda a escolha é o aplicativo: fechar a ficha aqui desmarca lá também.
  useEffect(() => {
    if (aberturas) entregar({ selecao: talhaoSelecionadoId ? { tipo: 'talhao', id: talhaoSelecionadoId } : maquinaSelecionadaId ? { tipo: 'maquina', id: maquinaSelecionadaId } : null });
  }, [aberturas, talhaoSelecionadoId, maquinaSelecionadaId]);

  useEffect(() => {
    if (pronta || falhou) return;
    const relogio = setTimeout(() => setFalhou(true), PRAZO_PARA_ABRIR_MS);
    return () => clearTimeout(relogio);
  }, [pronta, falhou, vez]);

  const abrirDeNovo = () => {
    setAberturas(0);
    setFalhou(false);
    setVez((v) => v + 1);
  };

  const { selecao } = mapa;
  const aguaNoTempo = useHistoricoDaAgua(pedidoDaAgua !== null, selecao?.tipo === 'talhao' ? selecao.talhao.id : null);
  return {
    /** O que foi tocado, com a mesma ficha do mapa normal, e a altitude do talhão. */
    selecao,
    altitude: selecao?.tipo === 'talhao' ? (relevo?.talhoes.find((t) => t.talhaoId === selecao.talhao.id) ?? null) : null,
    /** Só depois de ligar a água no mapa: o que a imagem mostra do talhão ou, comparando, os dois dias e o que mudou. */
    agua: selecao?.tipo === 'talhao' ? fichaDaAgua(agua, selecao.talhao.id) : [],
    aguaNoTempo,
    limparSelecao: mapa.limparSelecao,
    baixandoPdf: pdf.baixando,
    baixarPdf: () => pdf.baixar(undefined, { onError: (erro) => Alert.alert('Não foi possível gerar o PDF', erro.message) }),
    pagina,
    vez,
    // A página desce os botões dela o que o cabeçalho cobre.
    endereco: `${ENDERECO}?topo=${CURVA_DO_CABECALHO}`,
    /** Só a página do mapa abre aqui dentro. */
    podeAbrir: (url: string) => url.split(/[?#]/)[0] === ENDERECO || url === 'about:blank',
    carregando: !falhou && !erroDoRelevo && (!pronta || !relevo || mapa.carregando),
    erro: falhou ? 'Não foi possível abrir o mapa em 3D. Confira a internet.' : (erroDoRelevo?.message ?? mapa.erro?.message ?? null),
    tentarDeNovo: () => {
      if (erroDoRelevo) relerRelevo();
      if (mapa.erro) mapa.atualizar();
      if (falhou) abrirDeNovo();
    },
    aoFalhar: () => setFalhou(true),
    abrirDeNovo,
    aoReceber: (evento: WebViewMessageEvent) => {
      let bruto: unknown = null;
      try {
        bruto = JSON.parse(evento.nativeEvent.data);
      } catch {
        return;
      }
      const aviso = AvisoDoMapa3DSchema.safeParse(bruto);
      if (!aviso.success) return;
      if (aviso.data.tipo === 'pronto') {
        setFalhou(false);
        setAberturas((n) => n + 1);
      } else if (aviso.data.tipo === 'toque') {
        const tocado = aviso.data.selecao;
        if (!tocado) mapa.limparSelecao();
        else if (tocado.tipo === 'talhao') mapa.selecionarTalhao(tocado.id);
        else mapa.selecionarMaquina(tocado.id);
      } else if (aviso.data.tipo === 'agua') {
        const { dia, antes } = aviso.data;
        if (erroDaAgua && dia === pedidoDaAgua?.dia && antes === pedidoDaAgua?.antes) relerAgua();
        else setPedidoDaAgua({ dia, antes });
      } else compartilhar(aviso.data.base64).catch(() => Alert.alert('Não foi possível compartilhar', 'Tente de novo.'));
    },
  };
}
