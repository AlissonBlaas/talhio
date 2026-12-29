import type { FeatureCollection, MultiLineString, MultiPolygon, Point, Polygon } from "geojson";
import maplibregl, { type GeoJSONSource, type StyleSpecification } from "maplibre-gl";

import desenhoColheitadeira from "./imagens/maquina-colheitadeira.png";
import desenhoPulverizador from "./imagens/maquina-pulverizador.png";
import desenhoTrator from "./imagens/maquina-trator.png";
import desenhoTratorPlantadeira from "./imagens/maquina-trator-plantadeira.png";
import grupo2 from "./imagens/grupo-2.png";
import grupo3 from "./imagens/grupo-3.png";
import grupo4 from "./imagens/grupo-4.png";
import grupo5 from "./imagens/grupo-5.png";
import grupo6 from "./imagens/grupo-6.png";
import grupo7 from "./imagens/grupo-7.png";
import grupo8 from "./imagens/grupo-8.png";
import grupo9 from "./imagens/grupo-9.png";
import grupoMais from "./imagens/grupo-mais.png";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Agua, Poligono, Relevo } from "@talhio/shared";
import { memo, useEffect, useRef } from "react";

import { COR_DA_NEVOA, FAIXA_DA_BORDA, prepararRelevo, type RelevoPreparado } from "./relevo";

/**
 * O mapa do Talhio na web. É o ÚNICO lugar do app web que conhece a biblioteca de mapas (`scripts/verificar-mapa.mjs`
 * confere). Não sabe nada de fazenda: recebe GeoJSON, a área a enquadrar e avisa o que foi tocado.
 *
 * Regras, as mesmas do aplicativo: os dados entram como fontes GeoJSON (nada de um elemento por talhão ou máquina),
 * a seleção é expressão de pintura pelo id e a câmera só anda quando a área a enquadrar muda.
 */
export type Limites = [oeste: number, sul: number, leste: number, norte: number];
/** `feita` = a operação que mais recentemente cobriu o talhão (plantio, pulverizacao, colheita) e `feito` = quanto (0 a 100). */
export type TalhoesGeo = FeatureCollection<Polygon, { id: string; nome: string; feita?: string; feito?: number }>;
/** O caminho de hoje de cada máquina (o `id` é o da máquina) e onde ela parou. */
export type RastrosGeo = FeatureCollection<MultiLineString, { id: string }>;
export type ParadasGeo = FeatureCollection<Point, { minutos: number }>;
/** O chão já coberto no talhão selecionado, um conjunto por operação. */
export type AreaFeitaGeo = FeatureCollection<MultiPolygon, { operacao: string; /** Só o rastro (sem área medida): sai mais apagado. */ rastro?: boolean }>;
export type Rotulo = { id: string; texto: string; centro: [number, number] };
/** Para onde a câmera vai agora. Objeto novo = vai de novo. */
export type Foco = ({ centro: [number, number]; zoom: number } | { limites: Limites }) & { /** Parte de baixo do mapa (0 a 1) coberta por outra coisa: o lugar fica no que sobra. */ livreEmbaixo?: number };
/** `desenho` (trator, trator-plantadeira, colheitadeira, pulverizador) escolhe o desenho da máquina, como no aplicativo. */
export type MaquinasGeo = FeatureCollection<Point, { id: string; nome: string; status: string; desenho?: string }>;
/** Os mesmos desenhos das máquinas do mapa do aplicativo (PNG de 128 px, coloridos, vistos de cima). Mudou lá, mude aqui. */
const DESENHOS_DAS_MAQUINAS: Record<string, string> = { "maquina-trator": desenhoTrator, "maquina-trator-plantadeira": desenhoTratorPlantadeira, "maquina-colheitadeira": desenhoColheitadeira, "maquina-pulverizador": desenhoPulverizador };
const DESENHOS = ["trator", "trator-plantadeira", "colheitadeira", "pulverizador"];
/** Selo com a quantidade de máquinas num grupo (as mesmas imagens do aplicativo: o estilo do mapa não tem letras). */
const SELOS_DO_GRUPO: Record<string, string> = { "grupo-2": grupo2, "grupo-3": grupo3, "grupo-4": grupo4, "grupo-5": grupo5, "grupo-6": grupo6, "grupo-7": grupo7, "grupo-8": grupo8, "grupo-9": grupo9, "grupo-mais": grupoMais };
/**
 * Máquinas a menos disso na tela (em pixels) viram UM marcador com a quantidade, como no aplicativo: o desenho tem uns
 * 40 px, então abaixo disso elas se cobririam. Agrupa até o zoom 20 (máquinas paradas no mesmo lugar continuam juntas).
 */
const RAIO_DO_GRUPO = 44;
const ZOOM_MAXIMO_DO_GRUPO = 20;
/** O que cada grupo sabe dos seus: quantas trabalhando e quantas paradas (para a cor do pontinho). */
const SOMAS_DO_GRUPO = {
  trabalhando: [["+", ["accumulated"], ["get", "trabalhando"]], ["case", ["==", ["get", "status"], "trabalhando"], 1, 0]],
  paradas: [["+", ["accumulated"], ["get", "paradas"]], ["case", ["==", ["get", "status"], "parada"], 1, 0]],
} as unknown as Record<string, maplibregl.ExpressionSpecification>;
const EH_GRUPO: maplibregl.FilterSpecification = ["has", "point_count"];
const SOLTA: maplibregl.FilterSpecification = ["!", ["has", "point_count"]];
/** Registros de campo: um ponto por registro, todos na mesma cor (como no aplicativo): "alguém anotou algo aqui". */
export type RegistrosGeo = FeatureCollection<Point, { id: string; categoria: string }>;

/**
 * Foto de satélite. Os tiles da Esri servem para desenvolvimento e teste; para uso comercial, troque por um
 * fornecedor contratado em VITE_SATELITE_TILES (endereço com {z}/{x}/{y}).
 */
const TILES = (import.meta.env.VITE_SATELITE_TILES as string | undefined) ?? "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
export const CREDITO_DA_FOTO = "Imagem: Esri, Maxar, Earthstar Geographics";
export const FOTO: maplibregl.RasterSourceSpecification = { type: "raster", tiles: [TILES], tileSize: 256, maxzoom: 17, attribution: CREDITO_DA_FOTO };
export const ESTILO_SATELITE: StyleSpecification = {
  version: 8,
  sources: { satelite: FOTO },
  layers: [{ id: "satelite", type: "raster", source: "satelite" }],
};
const VAZIO: FeatureCollection = { type: "FeatureCollection", features: [] };
/** Quantos nomes de talhão aparecem de uma vez e o respiro, em pixels, entre um e outro. */
const MAXIMO_DE_NOMES = 40;
const FOLGA_ENTRE_NOMES = 10;
/** As cores do mapa do aplicativo: contorno rosa, operações em laranja, azul e verde, máquinas pelo estado. */
const CORES = { contorno: "#E040FB", selecionado: "#F4C430", /** O talhão clicado fica neutro (contorno branco, quase sem cor) para a área feita aparecer. */ neutro: "#FFFFFF", plantio: "#F08A3C", pulverizacao: "#5AA9E6", colheita: "#56C486", trabalhando: "#3F7A2C", folhaClara: "#9CC46A", parada: "#E7B31F", semSinal: "#8C9189", rastro: "#FFFFFF" };
const COR_DA_OPERACAO: maplibregl.ExpressionSpecification = ["match", ["get", "feita"], "plantio", CORES.plantio, "pulverizacao", CORES.pulverizacao, "colheita", CORES.colheita, CORES.contorno];
/** Trabalhando desenhada por último (fica por cima), sem sinal por baixo. */
const ORDEM_DAS_MAQUINAS: maplibregl.ExpressionSpecification = ["match", ["get", "status"], "trabalhando", 3, "parada", 2, 1];
/** Desenho desconhecido aparece como trator. */
const DESENHO_DA_MAQUINA: maplibregl.ExpressionSpecification = ["case", ["in", ["get", "desenho"], ["literal", DESENHOS]], ["concat", "maquina-", ["get", "desenho"]], "maquina-trator"];
/** Cada estado do backend com a sua cor, no pontinho preso ao canto do desenho. */
const COR_DO_ESTADO: maplibregl.ExpressionSpecification = ["match", ["get", "status"], "trabalhando", CORES.trabalhando, "parada", CORES.parada, CORES.semSinal];
const tamanhoDoDesenho = (selecionadaId: string | null): maplibregl.ExpressionSpecification => ["case", ["==", ["get", "id"], selecionadaId ?? ""], 0.36, ["match", ["get", "status"], "trabalhando", 0.34, "parada", 0.3, 0.24]];
/** O anel em volta da máquina: transparente (só para o clique e o ponteiro) e amarelo na selecionada. */
const anelDaMaquina = (selecionadaId: string | null) => {
  const marcada: maplibregl.ExpressionSpecification = ["==", ["get", "id"], selecionadaId ?? ""];
  return {
    "circle-radius": ["case", marcada, 24, 16] as maplibregl.ExpressionSpecification,
    "circle-opacity": ["case", marcada, 0.35, 0] as maplibregl.ExpressionSpecification,
    "circle-stroke-opacity": ["case", marcada, 1, 0] as maplibregl.ExpressionSpecification,
  };
};
/** A mesma cor dos registros de campo no mapa do aplicativo. */
const COR_DO_REGISTRO = "#FF5A4F";
const COR_DA_AREA: maplibregl.ExpressionSpecification = ["match", ["get", "operacao"], "plantio", CORES.plantio, "pulverizacao", CORES.pulverizacao, "colheita", CORES.colheita, CORES.selecionado];

type Props = {
  talhoes: TalhoesGeo;
  maquinas: MaquinasGeo;
  rastros?: RastrosGeo;
  paradas?: ParadasGeo;
  areaFeita?: AreaFeitaGeo;
  /** Nomes por cima dos talhões (o estilo não tem letras: são elementos da página presos ao mapa). */
  rotulos?: Rotulo[];
  /** A área que a câmera enquadra. Mudou, a câmera vai até ela. */
  limites: Limites | null;
  foco?: Foco | null;
  talhaoSelecionadoId: string | null;
  maquinaSelecionadaId?: string | null;
  aoTocarTalhao: (id: string | null) => void;
  aoTocarMaquina: (id: string) => void;
  registros?: RegistrosGeo;
  registroSelecionadoId?: string | null;
  aoTocarRegistro?: (id: string) => void;
  /** Relevo: o terreno em 3D e/ou as cores de altitude. Nulo = mapa plano de sempre. */
  relevo?: RelevoNoMapa | null;
};

/** O terreno: os dados do servidor, os contornos onde a cor entra e o que está ligado. */
export type RelevoNoMapa = { dados: Relevo; contornos: Poligono[]; tresD: boolean; cores: boolean; /** A água na imagem de satélite, no lugar das cores de altitude. */ agua?: Agua | null; /** Quantas vezes a altura é aumentada no 3D (1 = tamanho real). */ aumento: number; /** O aumento que faz o relevo desta fazenda aparecer: vale para a sombra. */ aumentoSugerido: number };
const INCLINACAO = 66;
/** Tela em pé (celular): menos inclinado, senão metade dela seria céu. */
const INCLINACAO_EM_PE = 40;
/** No 3D em pé a fazenda é larga e a tela estreita: chega mais perto que o quadro inteiro, senão metade da tela é céu. */
const MAIS_PERTO_EM_PE = 0.5;
const emPe = (m: maplibregl.Map) => m.getContainer().clientHeight > m.getContainer().clientWidth;
const INCLINACAO_MAXIMA = 70;
/** No 3D o mapa desenha menos pontos em tela retina (o terreno inteiro é redesenhado a cada quadro); no 2D, todos. */
const NITIDEZ_NO_3D = 1.25;
/** O horizonte do 3D: tudo preto, da mesma cor em que a foto termina, para não aparecer borda nenhuma. */
const CEU: maplibregl.SkySpecification = { "sky-color": COR_DA_NEVOA, "horizon-color": COR_DA_NEVOA, "fog-color": COR_DA_NEVOA, "sky-horizon-blend": 0.7, "horizon-fog-blend": 0.8, "fog-ground-blend": 0.2 };

/** Pintura dos talhões: o selecionado fica neutro, de contorno branco (para a área feita aparecer); os outros, na cor da operação, mais fortes quanto mais feito. */
function pinturaDosTalhoes(selecionadoId: string | null, comRelevo: boolean) {
  const ativo: maplibregl.ExpressionSpecification = ["==", ["get", "id"], selecionadoId ?? ""];
  const temFeita: maplibregl.ExpressionSpecification = ["has", "feita"];
  return {
    fundoCor: ["case", ativo, CORES.neutro, temFeita, COR_DA_OPERACAO, CORES.contorno] as maplibregl.ExpressionSpecification,
    // Com as cores do relevo, o que já foi feito sai da frente (uma cor por cima da outra não diria nada).
    fundoOpacidade: comRelevo ? 0 : ["case", ativo, 0.06, temFeita, ["interpolate", ["linear"], ["coalesce", ["get", "feito"], 0], 0, 0.08, 100, 0.7], 0.06] as unknown as maplibregl.ExpressionSpecification,
    linhaCor: ["case", ativo, comRelevo ? CORES.selecionado : CORES.neutro, comRelevo ? CORES.neutro : CORES.contorno] as maplibregl.ExpressionSpecification,
    // `interpolate` pelo zoom tem de ser a expressão de fora.
    linhaLargura: ["interpolate", ["linear"], ["zoom"], 11, ["case", ativo, 3, 0.8], 14, ["case", ativo, 4, 2]] as maplibregl.ExpressionSpecification,
  };
}

/**
 * Clique num grupo de máquinas: aproxima até elas se separarem. Se continuam juntas mesmo no zoom máximo (paradas no
 * mesmo lugar), abre a primeira; as outras estão na lista ao lado.
 */
async function abrirGrupo(m: maplibregl.Map, grupo: maplibregl.MapGeoJSONFeature, abrir: (id: string) => void) {
  const fonte = m.getSource("maquinas") as GeoJSONSource | undefined;
  const grupoId = Number(grupo.properties.cluster_id);
  if (!fonte || grupo.geometry.type !== "Point") return;
  const centro = grupo.geometry.coordinates as [number, number];
  const zoom = await fonte.getClusterExpansionZoom(grupoId);
  if (zoom <= ZOOM_MAXIMO_DO_GRUPO) return void m.easeTo({ center: centro, zoom, duration: 600 });
  const [primeira] = await fonte.getClusterLeaves(grupoId, 1, 0);
  if (primeira?.properties?.id) abrir(String(primeira.properties.id));
}

export const MapaBase = memo(function MapaBase({ talhoes, maquinas, rastros, paradas, areaFeita, rotulos, limites, foco, talhaoSelecionadoId, maquinaSelecionadaId = null, aoTocarTalhao, aoTocarMaquina, registros, registroSelecionadoId = null, aoTocarRegistro, relevo = null }: Props) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<maplibregl.Map | null>(null);
  const pronto = useRef(false);
  // Os manipuladores podem ser recriados à vontade: o mapa sempre chama o mais novo.
  const tocar = useRef({ aoTocarTalhao, aoTocarMaquina, aoTocarRegistro });
  tocar.current = { aoTocarTalhao, aoTocarMaquina, aoTocarRegistro };
  const comCores = relevo?.cores === true;
  const agua = relevo?.agua ?? null;
  // Altitude ou água pintando os talhões: o que já foi feito sai da frente.
  const comRelevo = comCores || agua !== null;
  const dados = useRef({ talhoes, maquinas, rastros, paradas, areaFeita, registros, talhaoSelecionadoId, maquinaSelecionadaId, registroSelecionadoId, comRelevo });
  dados.current = { talhoes, maquinas, rastros, paradas, areaFeita, registros, talhaoSelecionadoId, maquinaSelecionadaId, registroSelecionadoId, comRelevo };

  useEffect(() => {
    if (!caixa.current) return;
    const m = new maplibregl.Map({ container: caixa.current, style: ESTILO_SATELITE, center: [-52.3, -31.7], zoom: 9, maxZoom: 21, maxPitch: 0, attributionControl: { compact: true } });
    mapa.current = m;
    // Girar: botão direito (ou Ctrl) + arrastar, dois dedos no toque, ou arrastar a bússola; um clique nela volta o norte
    // para cima. Só inclina no 3D (fora dele o limite de inclinação é zero).
    m.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }), "top-right");
    m.on("load", () => {
      const d = dados.current;
      // Os desenhos das máquinas (o mapa redesenha quando cada um chega); se um não carregar, a máquina fica só com o pontinho do estado.
      for (const [nome, endereco] of Object.entries({ ...DESENHOS_DAS_MAQUINAS, ...SELOS_DO_GRUPO })) {
        const imagem = new Image();
        imagem.onload = () => {
          if (mapa.current === m && !m.hasImage(nome)) m.addImage(nome, imagem);
        };
        imagem.src = endereco;
      }
      m.addSource("talhoes", { type: "geojson", data: d.talhoes });
      m.addSource("area-feita", { type: "geojson", data: d.areaFeita ?? VAZIO });
      m.addSource("rastros", { type: "geojson", data: d.rastros ?? VAZIO });
      m.addSource("paradas", { type: "geojson", data: d.paradas ?? VAZIO });
      m.addSource("maquinas", { type: "geojson", data: d.maquinas, cluster: true, clusterRadius: RAIO_DO_GRUPO, clusterMaxZoom: ZOOM_MAXIMO_DO_GRUPO, clusterProperties: SOMAS_DO_GRUPO });
      m.addSource("registros", { type: "geojson", data: d.registros ?? VAZIO });
      const p = pinturaDosTalhoes(d.talhaoSelecionadoId, d.comRelevo);
      m.addLayer({ id: "talhoes-fundo", type: "fill", source: "talhoes", paint: { "fill-color": p.fundoCor, "fill-opacity": p.fundoOpacidade } });
      // Sem contorno em cada retângulo: senão a área vira uma grade.
      m.addLayer({ id: "area-feita", type: "fill", source: "area-feita", paint: { "fill-color": COR_DA_AREA, "fill-opacity": ["case", ["boolean", ["get", "rastro"], false], 0.28, 0.65], "fill-antialias": false } });
      m.addLayer({ id: "talhoes-contorno", type: "line", source: "talhoes", layout: { "line-join": "round" }, paint: { "line-color": p.linhaCor, "line-width": p.linhaLargura } });
      // O caminho de hoje: uma borda escura por baixo para a linha clara não sumir no satélite.
      m.addLayer({ id: "rastros-borda", type: "line", source: "rastros", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": "rgba(12,20,16,0.8)", "line-width": 5 } });
      m.addLayer({ id: "rastros", type: "line", source: "rastros", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": CORES.rastro, "line-width": 2.5 } });
      m.addLayer({ id: "paradas", type: "circle", source: "paradas", minzoom: 13, paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 13, 2.5, 16, 5], "circle-color": CORES.parada, "circle-stroke-color": "rgba(12,20,16,0.8)", "circle-stroke-width": 1.5 } });
      // Máquinas como no aplicativo: o desenho da máquina (colorido, visto de cima) e um pontinho na cor do estado preso
      // ao canto; quem trabalha ganha a auréola. Sem sinal fica menor e apagada.
      m.addLayer({ id: "maquinas-aureola", type: "circle", source: "maquinas", filter: ["all", SOLTA, ["==", ["get", "status"], "trabalhando"]], paint: { "circle-radius": 24, "circle-color": CORES.folhaClara, "circle-opacity": 0.4, "circle-stroke-color": "#FFFFFF", "circle-stroke-width": 1.5, "circle-stroke-opacity": 0.9 } });
      const anel = anelDaMaquina(d.maquinaSelecionadaId);
      m.addLayer({
        id: "maquinas",
        type: "circle",
        source: "maquinas",
        filter: SOLTA,
        paint: { "circle-radius": anel["circle-radius"], "circle-color": "#FFFFFF", "circle-opacity": anel["circle-opacity"], "circle-stroke-color": CORES.selecionado, "circle-stroke-width": 3, "circle-stroke-opacity": anel["circle-stroke-opacity"] },
      });
      m.addLayer({
        id: "maquinas-tipo",
        type: "symbol",
        source: "maquinas",
        filter: SOLTA,
        layout: {
          "symbol-sort-key": ORDEM_DAS_MAQUINAS,
          "icon-image": DESENHO_DA_MAQUINA,
          "icon-size": tamanhoDoDesenho(d.maquinaSelecionadaId),
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
        paint: { "icon-opacity": ["match", ["get", "status"], "sem-sinal", 0.6, 1] },
      });
      m.addLayer({
        id: "maquinas-estado",
        type: "circle",
        source: "maquinas",
        filter: SOLTA,
        layout: { "circle-sort-key": ORDEM_DAS_MAQUINAS },
        paint: { "circle-radius": ["match", ["get", "status"], "sem-sinal", 4.5, 6], "circle-color": COR_DO_ESTADO, "circle-stroke-color": "#FFFFFF", "circle-stroke-width": 2, "circle-translate": [12, 12] },
      });
      // Máquinas perto demais umas das outras: UM marcador, numa base branca redonda com o trator dentro, o pontinho do
      // estado mais importante do grupo no mesmo canto da máquina sozinha e a quantidade no canto de cima.
      m.addLayer({ id: "maquinas-grupo", type: "circle", source: "maquinas", filter: EH_GRUPO, paint: { "circle-radius": 21, "circle-color": "#FFFFFF", "circle-opacity": 0.92, "circle-stroke-color": "#15321F", "circle-stroke-width": 1.5, "circle-stroke-opacity": 0.25 } });
      m.addLayer({ id: "maquinas-grupo-tipo", type: "symbol", source: "maquinas", filter: EH_GRUPO, layout: { "icon-image": "maquina-trator", "icon-size": 0.28, "icon-allow-overlap": true, "icon-ignore-placement": true } });
      m.addLayer({
        id: "maquinas-grupo-estado",
        type: "circle",
        source: "maquinas",
        filter: EH_GRUPO,
        paint: {
          "circle-radius": 6,
          "circle-color": ["case", [">", ["to-number", ["get", "trabalhando"], 0], 0], CORES.trabalhando, [">", ["to-number", ["get", "paradas"], 0], 0], CORES.parada, CORES.semSinal],
          "circle-stroke-color": "#FFFFFF",
          "circle-stroke-width": 2,
          "circle-translate": [15, 15],
        },
      });
      m.addLayer({
        id: "maquinas-grupo-quantidade",
        type: "symbol",
        source: "maquinas",
        filter: EH_GRUPO,
        layout: {
          "icon-image": ["case", [">", ["get", "point_count"], 9], "grupo-mais", ["concat", "grupo-", ["to-string", ["get", "point_count"]]]],
          // O deslocamento é na medida do desenho, antes de reduzir: 80 x 0,2 = 16 px.
          "icon-size": 0.2,
          "icon-offset": [80, -80],
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
      });
      // Registros de campo por cima de tudo, com borda branca (o selecionado, maior e com a borda amarela).
      m.addLayer({
        id: "registros",
        type: "circle",
        source: "registros",
        paint: {
          "circle-radius": ["case", ["==", ["get", "id"], d.registroSelecionadoId ?? ""], 9, 7],
          "circle-color": COR_DO_REGISTRO,
          "circle-stroke-color": ["case", ["==", ["get", "id"], d.registroSelecionadoId ?? ""], CORES.selecionado, "#FFFFFF"],
          "circle-stroke-width": ["case", ["==", ["get", "id"], d.registroSelecionadoId ?? ""], 4, 2],
        },
      });
      m.on("click", (evento) => {
        const [registro] = m.queryRenderedFeatures(evento.point, { layers: ["registros"] });
        if (registro && tocar.current.aoTocarRegistro) return tocar.current.aoTocarRegistro(String(registro.properties.id));
        const [grupo] = m.queryRenderedFeatures(evento.point, { layers: ["maquinas-grupo"] });
        if (grupo) return void abrirGrupo(m, grupo, (id) => tocar.current.aoTocarMaquina(id));
        const [maquina] = m.queryRenderedFeatures(evento.point, { layers: ["maquinas"] });
        if (maquina) return tocar.current.aoTocarMaquina(String(maquina.properties.id));
        const [talhao] = m.queryRenderedFeatures(evento.point, { layers: ["talhoes-fundo"] });
        tocar.current.aoTocarTalhao(talhao ? String(talhao.properties.id) : null);
      });
      // A mãozinha: UMA pergunta para as quatro camadas, com o mouse e o mapa parados. No 3D cada pergunta lê a placa de
      // vídeo de volta; uma por camada a cada movimento do mouse deixava o mapa pesado.
      let espera: ReturnType<typeof setTimeout> | undefined;
      m.on("mousemove", ({ point }) => {
        clearTimeout(espera);
        espera = setTimeout(() => {
          if (mapa.current !== m || m.isMoving()) return;
          m.getCanvas().style.cursor = m.queryRenderedFeatures(point, { layers: ["talhoes-fundo", "maquinas", "maquinas-grupo", "registros"] }).length > 0 ? "pointer" : "";
        }, 60);
      });
      pronto.current = true;
    });
    // A caixa muda de tamanho (janela, painel ao lado): o mapa acompanha, senão desenha no tamanho antigo.
    const observador = new ResizeObserver(() => m.resize());
    observador.observe(caixa.current);
    return () => {
      observador.disconnect();
      pronto.current = false;
      mapa.current = null;
      m.remove();
    };
  }, []);

  // Dado novo troca só o conteúdo da fonte.
  const trocar = (fonte: string, dado: FeatureCollection | undefined) => {
    if (pronto.current) (mapa.current?.getSource(fonte) as GeoJSONSource | undefined)?.setData(dado ?? VAZIO);
  };
  useEffect(() => {
    trocar("talhoes", talhoes);
  }, [talhoes]);
  useEffect(() => {
    trocar("maquinas", maquinas);
  }, [maquinas]);
  useEffect(() => {
    trocar("rastros", rastros);
  }, [rastros]);
  useEffect(() => {
    trocar("paradas", paradas);
  }, [paradas]);
  useEffect(() => {
    trocar("area-feita", areaFeita);
  }, [areaFeita]);
  useEffect(() => {
    trocar("registros", registros);
  }, [registros]);
  useEffect(() => {
    const m = mapa.current;
    if (!m || !pronto.current) return;
    const marcado: maplibregl.ExpressionSpecification = ["==", ["get", "id"], registroSelecionadoId ?? ""];
    m.setPaintProperty("registros", "circle-radius", ["case", marcado, 9, 7]);
    m.setPaintProperty("registros", "circle-stroke-color", ["case", marcado, CORES.selecionado, "#FFFFFF"]);
    m.setPaintProperty("registros", "circle-stroke-width", ["case", marcado, 4, 2]);
  }, [registroSelecionadoId]);

  // Seleção: muda só a pintura.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !pronto.current) return;
    const p = pinturaDosTalhoes(talhaoSelecionadoId, comRelevo);
    m.setPaintProperty("talhoes-fundo", "fill-color", p.fundoCor);
    m.setPaintProperty("talhoes-fundo", "fill-opacity", p.fundoOpacidade);
    m.setPaintProperty("talhoes-contorno", "line-color", p.linhaCor);
    m.setPaintProperty("talhoes-contorno", "line-width", p.linhaLargura);
    m.setLayoutProperty("area-feita", "visibility", comRelevo ? "none" : "visible");
  }, [talhaoSelecionadoId, comRelevo]);

  // Relevo. As fontes nascem quando ele é ligado e saem quando é desligado; os efeitos seguintes só ligam e desligam
  // o terreno e as cores. `quandoPronto` cobre o relevo ligado antes de o mapa abrir.
  const quandoPronto = (fazer: (m: maplibregl.Map) => void) => {
    const m = mapa.current;
    if (!m) return;
    if (pronto.current) return fazer(m);
    const depois = () => fazer(m);
    m.once("load", depois);
    return () => void m.off("load", depois);
  };
  const dadosDoRelevo = relevo?.dados;
  const contornosDoRelevo = relevo?.contornos;
  const aumentoSugerido = relevo?.aumentoSugerido ?? 1;
  const tresD = relevo?.tresD === true;
  const aumento = relevo?.aumento ?? 1;
  const ligarTerreno = useRef((_: maplibregl.Map) => {});
  ligarTerreno.current = (m) => {
    const terreno = tresD && m.getSource("relevo-terreno") ? { source: "relevo-terreno", exaggeration: aumento } : null;
    const atual = m.getTerrain();
    // Só troca o terreno quando ele muda. O mapa mede de novo o que está atrás de um morro só quando a câmera anda: sem o
    // empurrãozinho (imperceptível), as máquinas ficavam escondidas até alguém mexer no mapa.
    if (terreno?.exaggeration !== atual?.exaggeration || !terreno !== !atual) {
      m.setTerrain(terreno);
      if (terreno) m.once("idle", () => mapa.current === m && !m.isMoving() && m.jumpTo({ bearing: m.getBearing() + 0.001 }));
    }
    if (!m.getLayer("relevo-cor")) return;
    const mostrar = (camada: string, sim: boolean) => m.setLayoutProperty(camada, "visibility", sim ? "visible" : "none");
    mostrar("relevo-cor", comCores);
    // No 3D a foto do mundo inteiro dá lugar à da fazenda, que termina na névoa.
    for (const camada of ["limite-fundo", "limite-foto", "limite-nevoa"]) mostrar(camada, tresD);
    mostrar("satelite", !tresD);
  };
  const terrenoPreparado = useRef<RelevoPreparado | null>(null);
  useEffect(() => {
    if (!dadosDoRelevo || !contornosDoRelevo) return;
    const preparado = prepararRelevo(dadosDoRelevo, contornosDoRelevo, aumentoSugerido);
    terrenoPreparado.current = preparado;
    const cancelar = quandoPronto((m) => {
      m.addSource("relevo-terreno", preparado.terreno);
      m.addSource("relevo-sombra", preparado.sombra);
      m.addSource("relevo-cor", preparado.cor);
      m.addLayer({ id: "relevo-cor", type: "raster", source: "relevo-cor", paint: { "raster-opacity": 0.92, "raster-fade-duration": 0 } }, "talhoes-fundo");
      m.addLayer({ id: "relevo-sombra", type: "hillshade", source: "relevo-sombra", paint: { "hillshade-exaggeration": 0.5, "hillshade-shadow-color": "#0C1410", "hillshade-highlight-color": "#FFFFFF", "hillshade-accent-color": "#0C1410" } }, "talhoes-fundo");
      m.addSource("limite-foto", { ...FOTO, bounds: preparado.limites });
      m.addSource("limite-nevoa", preparado.nevoa);
      m.addLayer({ id: "limite-fundo", type: "background", paint: { "background-color": COR_DA_NEVOA } }, "relevo-cor");
      m.addLayer({ id: "limite-foto", type: "raster", source: "limite-foto" }, "relevo-cor");
      m.addLayer({ id: "limite-nevoa", type: "raster", source: "limite-nevoa", paint: { "raster-fade-duration": 0 } }, "talhoes-fundo");
      ligarTerreno.current(m);
    });
    return () => {
      cancelar?.();
      const m = mapa.current;
      if (m && pronto.current) {
        m.setTerrain(null);
        m.setLayoutProperty("satelite", "visibility", "visible");
        for (const camada of ["relevo-cor", "relevo-sombra", "limite-fundo", "limite-foto", "limite-nevoa"]) if (m.getLayer(camada)) m.removeLayer(camada);
        for (const fonte of ["relevo-terreno", "relevo-sombra", "relevo-cor", "limite-foto", "limite-nevoa"]) if (m.getSource(fonte)) m.removeSource(fonte);
      }
      terrenoPreparado.current = null;
      preparado.soltar();
    };
  }, [dadosDoRelevo, contornosDoRelevo, aumentoSugerido]);
  // A água entra embaixo da sombra do terreno e da névoa. Vem depois do efeito de cima de propósito: precisa das camadas dele.
  useEffect(() => {
    if (!agua || !terrenoPreparado.current) return;
    const preparada = terrenoPreparado.current.agua(agua);
    const cancelar = quandoPronto((m) => {
      m.addSource("agua", preparada.fonte);
      m.addLayer({ id: "agua", type: "raster", source: "agua", paint: { "raster-fade-duration": 0 } }, "relevo-sombra");
    });
    return () => {
      cancelar?.();
      const m = mapa.current;
      if (m && pronto.current) {
        if (m.getLayer("agua")) m.removeLayer("agua");
        if (m.getSource("agua")) m.removeSource("agua");
      }
      preparada.soltar();
    };
  }, [agua, dadosDoRelevo, contornosDoRelevo, aumentoSugerido]);
  useEffect(() => quandoPronto((m) => ligarTerreno.current(m)), [tresD, comCores, aumento]);
  // O limite do 3D: a câmera não sai da fazenda nem se afasta além de ela caber na tela. No 2D o mapa continua livre.
  useEffect(() => {
    if (!tresD || !dadosDoRelevo) return;
    const folga = FAIXA_DA_BORDA * 0.8;
    const oeste = Math.min(...dadosDoRelevo.regioes.map((r) => r.oeste)) + folga;
    const leste = Math.max(...dadosDoRelevo.regioes.map((r) => r.oeste + r.colunas * r.passoLng)) - folga;
    const sul = Math.min(...dadosDoRelevo.regioes.map((r) => r.norte - r.linhas * r.passoLat)) + folga;
    const norte = Math.max(...dadosDoRelevo.regioes.map((r) => r.norte)) - folga;
    const cancelar = quandoPronto((m) => {
      const inteira = m.cameraForBounds([oeste, sul, leste, norte], { bearing: 0 })?.zoom;
      if (inteira !== undefined) m.setMinZoom(Math.max(0, inteira - 0.4));
      m.transformCameraUpdate = ({ center }) => ({ center: new maplibregl.LngLat(Math.min(leste, Math.max(oeste, center.lng)), Math.min(norte, Math.max(sul, center.lat))) });
    });
    return () => {
      cancelar?.();
      const m = mapa.current;
      if (!m) return;
      m.transformCameraUpdate = null;
      m.setMinZoom(null);
    };
  }, [tresD, dadosDoRelevo]);
  // Entrar no 3D inclina a câmera; sair endireita e só então trava a inclinação.
  const estavaEm3D = useRef(false);
  useEffect(() => {
    if (tresD === estavaEm3D.current) return;
    estavaEm3D.current = tresD;
    return quandoPronto((m) => {
      if (tresD) {
        m.setMaxPitch(INCLINACAO_MAXIMA);
        m.setSky(CEU);
        m.setPixelRatio(Math.min(window.devicePixelRatio, NITIDEZ_NO_3D));
        m.easeTo({ pitch: emPe(m) ? INCLINACAO_EM_PE : INCLINACAO, duration: 900 });
      } else {
        m.once("moveend", () => {
          if (estavaEm3D.current) return;
          m.setMaxPitch(0);
          m.setPixelRatio(window.devicePixelRatio);
        });
        m.easeTo({ pitch: 0, bearing: 0, duration: 700 });
      }
    });
  }, [tresD]);
  useEffect(() => {
    const m = mapa.current;
    if (!m || !pronto.current) return;
    for (const [nome, valor] of Object.entries(anelDaMaquina(maquinaSelecionadaId))) m.setPaintProperty("maquinas", nome, valor);
    m.setLayoutProperty("maquinas-tipo", "icon-size", tamanhoDoDesenho(maquinaSelecionadaId));
  }, [maquinaSelecionadaId]);

  // Nomes dos talhões: elementos da página presos ao mapa. Só aparecem os que cabem sem um cobrir o outro (os
  // primeiros da lista têm a preferência, o selecionado sempre aparece), e a conta é refeita quando a câmera PARA.
  // De propósito sem `maplibregl.Marker`: no 3D cada marcador lê a tela de volta da placa de vídeo a cada quadro para
  // saber se um morro o cobre; com 227 talhões eram 460 leituras por quadro, e o mapa travava. Aqui só os nomes à
  // vista (até 40) são movidos, com uma conta simples por nome.
  const nomes = useRef<{ id: string; elemento: HTMLElement; centro: [number, number]; largura: number; altura: number }[]>([]);
  const moverNomes = useRef(() => {});
  moverNomes.current = () => {
    const m = mapa.current;
    if (!m) return;
    for (const nome of nomes.current) {
      if (nome.elemento.hidden) continue;
      const ponto = m.project(nome.centro);
      nome.elemento.style.transform = `translate(${ponto.x.toFixed(1)}px, ${ponto.y.toFixed(1)}px) translate(-50%, -50%)`;
    }
  };
  const arrumarNomes = useRef(() => {});
  arrumarNomes.current = () => {
    const m = mapa.current;
    if (!m) return;
    const { clientWidth: larguraDaTela, clientHeight: alturaDaTela } = m.getContainer();
    const ocupados: { x0: number; y0: number; x1: number; y1: number }[] = [];
    const selecionado = dados.current.talhaoSelecionadoId;
    const naOrdem = [...nomes.current].sort((a, b) => Number(b.id === selecionado) - Number(a.id === selecionado));
    for (const nome of naOrdem) {
      const ponto = m.project(nome.centro);
      const largura = nome.largura + FOLGA_ENTRE_NOMES;
      const altura = nome.altura + FOLGA_ENTRE_NOMES;
      const caixaDoNome = { x0: ponto.x - largura / 2, y0: ponto.y - altura / 2, x1: ponto.x + largura / 2, y1: ponto.y + altura / 2 };
      const naTela = caixaDoNome.x1 > 0 && caixaDoNome.y1 > 0 && caixaDoNome.x0 < larguraDaTela && caixaDoNome.y0 < alturaDaTela;
      const livre = !ocupados.some((o) => caixaDoNome.x0 < o.x1 && caixaDoNome.x1 > o.x0 && caixaDoNome.y0 < o.y1 && caixaDoNome.y1 > o.y0);
      const mostra = naTela && (nome.id === selecionado || (livre && ocupados.length < MAXIMO_DE_NOMES));
      nome.elemento.hidden = !mostra;
      if (mostra) ocupados.push(caixaDoNome);
    }
    moverNomes.current();
  };
  useEffect(() => {
    const m = mapa.current;
    if (!m || !rotulos?.length) return;
    const camada = document.createElement("div");
    camada.className = "rotulos-do-mapa";
    const elementos = rotulos.map((rotulo) => {
      const elemento = document.createElement("span");
      elemento.className = "rotulo-do-talhao";
      elemento.textContent = rotulo.texto;
      camada.append(elemento);
      return elemento;
    });
    m.getCanvasContainer().append(camada);
    // O tamanho de cada nome é medido uma vez só, todos juntos.
    nomes.current = rotulos.map((rotulo, i) => ({ id: rotulo.id, elemento: elementos[i]!, centro: rotulo.centro, largura: elementos[i]!.offsetWidth, altura: elementos[i]!.offsetHeight }));
    const arrumar = () => arrumarNomes.current();
    const mover = () => moverNomes.current();
    arrumar();
    m.on("render", mover);
    m.on("moveend", arrumar);
    m.on("load", arrumar);
    return () => {
      m.off("render", mover);
      m.off("moveend", arrumar);
      m.off("load", arrumar);
      nomes.current = [];
      camada.remove();
    };
  }, [rotulos]);
  useEffect(() => {
    arrumarNomes.current();
  }, [talhaoSelecionadoId]);

  // A câmera só anda quando a área a enquadrar muda de verdade. Aberto já no 3D, este movimento leva a inclinação junto
  // (ele cancela o que inclina a câmera).
  const chave = limites ? limites.join(",") : null;
  useEffect(() => {
    const m = mapa.current;
    if (!m || !limites) return;
    const enquadrar = () => {
      const { clientWidth, clientHeight } = m.getContainer();
      const folga = Math.min(60, clientWidth * 0.06);
      const caixa: [number, number, number, number] = [limites[0], limites[1], limites[2], limites[3]];
      const duration = pronto.current ? 600 : 0;
      if (!estavaEm3D.current || !emPe(m)) return void m.fitBounds(caixa, { padding: folga, duration, maxZoom: 16, ...(estavaEm3D.current ? { pitch: INCLINACAO } : {}) });
      // Em pé: a fazenda na parte de cima da tela, que a legenda não cobre.
      const camera = m.cameraForBounds(caixa, { padding: folga, maxZoom: 16 });
      if (camera) m.easeTo({ ...camera, zoom: Math.min(16, (camera.zoom ?? m.getZoom()) + MAIS_PERTO_EM_PE), pitch: INCLINACAO_EM_PE, offset: [0, -clientHeight * 0.12], duration });
    };
    if (pronto.current) enquadrar();
    else m.once("load", enquadrar);
    // `limites` entra pela chave: o mesmo retângulo num objeto novo não move a câmera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  // Ir a um lugar a pedido (clicar numa máquina, "N trabalhando"): cada pedido é um objeto novo.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !foco) return;
    const ir = () => {
      const coberto = m.getContainer().clientHeight * (foco.livreEmbaixo ?? 0);
      if ("limites" in foco) m.fitBounds([foco.limites[0], foco.limites[1], foco.limites[2], foco.limites[3]], { padding: coberto ? { top: 70, right: 50, bottom: coberto + 20, left: 50 } : 80, bearing: m.getBearing(), duration: 700, maxZoom: 16 });
      else m.flyTo({ center: foco.centro, offset: [0, -coberto / 2], zoom: Math.max(m.getZoom(), foco.zoom), duration: 900 });
    };
    // Pedido que chega antes de o mapa abrir (o "Ver no mapa" de um registro) vai depois do enquadramento inicial.
    if (pronto.current) ir();
    else m.once("load", ir);
  }, [foco]);

  return <div ref={caixa} className="mapa" role="application" aria-label="Mapa da fazenda" />;
});
