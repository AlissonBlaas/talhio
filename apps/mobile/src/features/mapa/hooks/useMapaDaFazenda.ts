import type { Maquina, Talhao } from '@talhio/shared';
import { useMemo, useState } from 'react';

import { useLinhasDoTalhao, type LinhasDoTalhao } from '@/features/linhas';
import { useMaquinas, useParadasDasMaquinas, usePontosDasMaquinas, useRastrosDasMaquinas } from '@/features/maquinas';
import { limitesDosTalhoes, useAndamentoDosTalhoes, useTalhoes } from '@/features/talhoes';
import type { PropriedadesDoTalhao, RotuloDeTalhao } from '@/mapa-motor';
import { siglaTalhao } from '@/shared/lib/format';

import { useFiltrosDoMapa } from '../filtros';
import { grupoDoTalhao, nomeCurtoDoTalhao } from '../rotulos';

/** Centro aproximado do talhão, para posicionar a etiqueta. */
function centro(talhao: Talhao): [number, number] {
  const anel = (talhao.contorno.coordinates[0] ?? []).slice(0, -1);
  const n = anel.length || 1;
  return [anel.reduce((s, p) => s + p[0], 0) / n, anel.reduce((s, p) => s + p[1], 0) / n];
}

/** Largura e altura da caixa do talhão, em graus. */
function tamanhoDe(talhoes: Talhao[]): [number, number] {
  const pontos = talhoes.flatMap((t) => t.contorno.coordinates[0] ?? []);
  const lngs = pontos.map((p) => p[0]);
  const lats = pontos.map((p) => p[1]);
  return [Math.max(...lngs) - Math.min(...lngs), Math.max(...lats) - Math.min(...lats)];
}

export type Selecao = { tipo: 'talhao'; talhao: Talhao; maquinasNoTalhao: number; linhas: LinhasDoTalhao } | { tipo: 'maquina'; maquina: Maquina } | null;

/**
 * Lógica da tela de mapa: junta talhões e máquinas, monta o GeoJSON das camadas
 * e controla o que está selecionado. A tela só desenha.
 */
export function useMapaDaFazenda() {
  const { talhoes: todosOsTalhoes, carregando: carregandoTalhoes, erro: erroTalhoes, atualizar: atualizarTalhoes } = useTalhoes();
  const { maquinas, carregando: carregandoMaquinas, erro: erroMaquinas, atualizar: atualizarMaquinas } = useMaquinas();
  const [selecionado, setSelecionado] = useState<{ tipo: 'talhao' | 'maquina'; id: string } | null>(null);

  // Os dados das camadas não levam a seleção: tocar num talhão ou máquina muda só a pintura
  // (ver CamadaTalhoes e CamadaMaquinas), sem reenviar nenhum contorno ou ponto ao mapa.
  // O que já foi feito em cada talhão: a operação mais recente entre as LIGADAS no filtro e quanto dela cobriu o
  // talhão, arredondado de 5 em 5 (para o mapa só ser refeito quando a cor muda de verdade).
  const andamento = useAndamentoDosTalhoes();
  const { filtros } = useFiltrosDoMapa();
  // Grupos (quarteirões) escondidos nos Filtros saem de tudo: contorno, nome, enquadramento e toque.
  const talhoes = useMemo(() => (filtros.gruposEscondidos.length === 0 ? todosOsTalhoes : todosOsTalhoes.filter((t) => !filtros.gruposEscondidos.includes(t.grupo ?? ''))), [todosOsTalhoes, filtros.gruposEscondidos]);
  const feitoPorTalhao = useMemo(() => {
    const mapa = new Map<string, { feita: string; feito: number; pct: number }>();
    for (const t of andamento) {
      const ligadas = t.porOperacao.filter((p) => filtros.operacoes[p.operacao]);
      const ultima = ligadas.sort((a, b) => b.ate.localeCompare(a.ate) || b.cobertaPct - a.cobertaPct)[0];
      if (ultima && ultima.cobertaPct >= 1) mapa.set(t.talhaoId, { feita: ultima.operacao, feito: Math.min(100, Math.round(ultima.cobertaPct / 5) * 5), pct: Math.round(ultima.cobertaPct) });
    }
    return mapa;
  }, [andamento, filtros.operacoes]);
  const talhoesGeo = useMemo<GeoJSON.FeatureCollection<GeoJSON.Polygon, PropriedadesDoTalhao>>(
    () => ({
      type: 'FeatureCollection',
      features: talhoes.map((t) => {
        const feito = feitoPorTalhao.get(t.id);
        return { type: 'Feature', id: t.id, properties: { id: t.id, operacao: t.operacao ?? 'nenhuma', ...(feito ? { feita: feito.feita, feito: feito.feito } : {}) }, geometry: t.contorno };
      }),
    }),
    [talhoes, feitoPorTalhao],
  );
  // A etiqueta leva a porcentagem feita, para ler a fazenda inteira sem tocar em nenhum talhão.
  // Do maior para o menor: com muitos talhões só cabem alguns nomes na tela, e os grandes têm a vez (`useRotulosQueCabem`).
  // O mapa mostra só o nome curto (o que muda dentro do grupo); a porcentagem e o nome inteiro ficam para o talhão
  // selecionado e para a ficha dele. Com centenas de quarteirões, nome + porcentagem em todos era o que poluía.
  const talhaoSelecionadoId = selecionado?.tipo === 'talhao' ? selecionado.id : null;
  const rotulos = useMemo<RotuloDeTalhao[]>(
    () =>
      [...talhoes].sort((a, b) => b.areaHa - a.areaHa).map((t) => {
        const feito = feitoPorTalhao.get(t.id);
        const curto = siglaTalhao(nomeCurtoDoTalhao(t.nome, t.grupo));
        const comPorcentagem = feito && t.id === talhaoSelecionadoId;
        return { id: t.id, texto: comPorcentagem ? `${curto} · ${feito.pct}%` : curto, descricao: feito ? `${t.nome}, ${feito.pct}% feito` : t.nome, centro: centro(t), tamanho: tamanhoDe([t]) };
      }),
    [talhoes, feitoPorTalhao, talhaoSelecionadoId],
  );
  // Um nome por grupo, no meio dos talhões dele (só para o mapa afastado). Grupos de um talhão só não entram.
  const grupos = useMemo(() => {
    const porGrupo = new Map<string, Talhao[]>();
    for (const t of talhoes) {
      const g = grupoDoTalhao(t.nome, t.grupo);
      if (g) porGrupo.set(g, [...(porGrupo.get(g) ?? []), t]);
    }
    return [...porGrupo].filter(([, membros]) => membros.length > 1).sort((a, b) => b[1].length - a[1].length);
  }, [talhoes]);
  const rotulosDeGrupo = useMemo<RotuloDeTalhao[]>(
    () =>
      grupos.map(([nome, membros]) => {
        const centros = membros.map(centro);
        return { id: `grupo:${nome}`, texto: nome, descricao: `${nome}, ${membros.length} talhões`, centro: [centros.reduce((s, c) => s + c[0], 0) / centros.length, centros.reduce((s, c) => s + c[1], 0) / centros.length] as [number, number], grupo: true, tamanho: tamanhoDe(membros) };
      }),
    [grupos],
  );
  /** Os limites de um grupo, para enquadrar ao tocar no nome dele. */
  const limitesDoGrupo = (rotuloId: string) => limitesDosTalhoes(grupos.find(([nome]) => `grupo:${nome}` === rotuloId)?.[1] ?? []);
  const maquinasGeo = usePontosDasMaquinas();
  const rastrosDoServidor = useRastrosDasMaquinas();
  const paradasGeo = useParadasDasMaquinas();
  // A ponta de cada caminho vai até onde a máquina está AGORA: a posição chega a cada 2 s, o caminho a cada 10 s.
  // Sem isso a linha ficaria sempre um pedaço atrás do trator. Só liga se o ponto está perto do fim do caminho
  // (até ~500 m), para não riscar uma reta que a máquina não percorreu.
  const rastrosGeo = useMemo(() => {
    const posicoes = new Map(maquinasGeo.features.map((f) => [f.properties.id, f.geometry.coordinates as [number, number]]));
    let mudou = false;
    const features = rastrosDoServidor.features.map((f) => {
      const agora = posicoes.get(f.properties.id);
      const ultimoTrecho = f.geometry.coordinates.at(-1);
      const fim = ultimoTrecho?.at(-1);
      if (!agora || !ultimoTrecho || !fim) return f;
      const dLat = (agora[1] - fim[1]!) * 111_320;
      const dLng = (agora[0] - fim[0]!) * 111_320 * Math.cos((fim[1]! * Math.PI) / 180);
      const metros = Math.hypot(dLat, dLng);
      if (metros < 1 || metros > 500) return f;
      mudou = true;
      return { ...f, geometry: { ...f.geometry, coordinates: [...f.geometry.coordinates.slice(0, -1), [...ultimoTrecho, agora]] } };
    });
    return mudou ? { ...rastrosDoServidor, features } : rastrosDoServidor;
  }, [rastrosDoServidor, maquinasGeo]);
  // Sem talhões (ex.: organização só com máquinas), o mapa enquadra as máquinas, para nunca ficar vazio.
  // Esse enquadramento é calculado UMA vez: se acompanhasse cada movimento, o mapa voltaria a afastar
  // sempre que um trator andasse, desfazendo o zoom de quem tocou numa máquina.
  const [limitesDasMaquinas, setLimitesDasMaquinas] = useState<[number, number, number, number] | null>(null);
  if (!limitesDasMaquinas && maquinasGeo.features.length > 0) {
    const pontos = maquinasGeo.features.map((f) => f.geometry.coordinates);
    const lngs = pontos.map((p) => p[0]!);
    const lats = pontos.map((p) => p[1]!);
    setLimitesDasMaquinas([Math.min(...lngs) - 0.01, Math.min(...lats) - 0.01, Math.max(...lngs) + 0.01, Math.max(...lats) + 0.01]);
  }
  const limitesDosTalhoesDaFazenda = useMemo(() => limitesDosTalhoes(talhoes), [talhoes]);
  const limites = limitesDosTalhoesDaFazenda ?? limitesDasMaquinas;

  // Linhas do trator: do talhão selecionado ou do talhão onde está a máquina selecionada.
  const talhaoDasLinhasId = selecionado?.tipo === 'maquina' ? maquinas.find((m) => m.id === selecionado.id)?.talhaoId : selecionado?.id;
  // O filtro do mapa decide quais operações são pintadas e se as passadas que faltam aparecem. O objeto só muda
  // quando a escolha muda, para as passadas não serem refeitas a cada posição nova de trator.
  const mostrar = useMemo(() => ({ operacoes: filtros.operacoes, passadasQueFaltam: filtros.passadasQueFaltam }), [filtros.operacoes, filtros.passadasQueFaltam]);
  const linhas = useLinhasDoTalhao(talhoes.find((t) => t.id === talhaoDasLinhasId) ?? null, null, mostrar);

  let selecao: Selecao = null;
  if (selecionado?.tipo === 'talhao') {
    const talhao = talhoes.find((t) => t.id === selecionado.id);
    if (talhao) selecao = { tipo: 'talhao', talhao, maquinasNoTalhao: maquinas.filter((m) => m.talhaoId === talhao.id).length, linhas };
  } else if (selecionado?.tipo === 'maquina') {
    const maquina = maquinas.find((m) => m.id === selecionado.id);
    if (maquina) selecao = { tipo: 'maquina', maquina };
  }

  return {
    talhoes,
    maquinas,
    talhoesGeo,
    maquinasGeo,
    rastrosGeo,
    paradasGeo,
    linhaGeo: linhas.geo,
    /** O chão por onde as máquinas passaram no talhão selecionado (ou no da máquina selecionada). */
    areaFeitaGeo: linhas.areaFeitaGeo,
    limites,
    rotulos,
    rotulosDeGrupo,
    limitesDoGrupo,
    talhaoSelecionadoId: selecionado?.tipo === 'talhao' ? selecionado.id : null,
    maquinaSelecionadaId: selecionado?.tipo === 'maquina' ? selecionado.id : null,
    selecao,
    selecionarTalhao: (id: string) => setSelecionado({ tipo: 'talhao', id }),
    selecionarMaquina: (id: string) => setSelecionado({ tipo: 'maquina', id }),
    limparSelecao: () => setSelecionado(null),
    // O mapa abre com o que chegar primeiro (talhões ou máquinas); o resto entra quando estiver pronto.
    carregando: carregandoTalhoes && carregandoMaquinas,
    carregandoResto: carregandoTalhoes || carregandoMaquinas,
    erro: talhoes.length === 0 && maquinas.length === 0 ? (erroTalhoes ?? erroMaquinas) : null,
    atualizar: () => {
      atualizarTalhoes();
      atualizarMaquinas();
    },
  };
}
