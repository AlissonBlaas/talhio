import type { Feature, FeatureCollection } from "geojson";
import maplibregl, { type GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { memo, useEffect, useRef } from "react";

import { ESTILO_SATELITE, type Limites, type TalhoesGeo } from "./MapaBase";

export type Canto = [lng: number, lat: number];

type Props = {
  /** Os talhões que já existem, só de referência (contorno claro, sem toque). O canto encaixa neles. */
  talhoes: TalhoesGeo;
  /** Onde a câmera começa. Depois disso quem manda na câmera é a pessoa. */
  limites: Limites | null;
  cantos: Canto[];
  selecionado: number | null;
  /** O que escrever sobre cada lado (o comprimento, já em texto), na ordem dos cantos. Só aparece no lado que tem espaço na tela. */
  medidas?: string[];
  /** Régua: com uma lista (mesmo vazia) o clique MEDE em vez de pôr canto. Nulo = desenhando. */
  regua?: Canto[] | null;
  /** Um ponto de referência no mapa (onde a pessoa está, ou a coordenada que ela digitou). */
  marca?: Canto | null;
  /** Objeto novo = a câmera vai até lá. */
  foco?: { centro: Canto; zoom: number } | null;
  /** Encaixar o canto no canto ou na borda de um talhão vizinho que esteja perto. Segurar Alt solta por um instante. */
  encaixar?: boolean;
  /** Mudança pronta: canto novo, canto inserido no meio de um lado, ou canto solto depois de arrastado. */
  aoMudar: (cantos: Canto[], selecionado: number | null) => void;
  /** Enquanto o canto é arrastado (não entra no desfazer). */
  aoArrastar: (cantos: Canto[]) => void;
  aoSelecionar: (indice: number | null) => void;
  aoMedir?: (pontos: Canto[]) => void;
};

const CORES = { desenho: "#F4C430", fundo: "rgba(244,196,48,0.22)", meio: "#FFFFFF", referencia: "#F1F2EC", borda: "#15321F", regua: "#7FD4FF", encaixe: "#7FD4FF", marca: "#3B82F6" };
/** Alcance do encaixe, em pixels da tela: o canto do vizinho puxa de mais longe que a borda. */
const ALCANCE_DO_CANTO = 12;
const ALCANCE_DA_BORDA = 8;
/** Lado mais curto que isto na tela fica sem a medida escrita (não cabe). */
const LADO_MINIMO_PX = 64;
const VAZIO: FeatureCollection = { type: "FeatureCollection", features: [] };

/** Tudo do desenho numa fonte só: o chão, a linha, os cantos e o ponto do meio de cada lado. */
function geoDoDesenho(cantos: Canto[]): FeatureCollection {
  const feicoes: Feature[] = [];
  if (cantos.length >= 3) feicoes.push({ type: "Feature", properties: { tipo: "chao" }, geometry: { type: "Polygon", coordinates: [[...cantos, cantos[0]!]] } });
  if (cantos.length >= 2) feicoes.push({ type: "Feature", properties: { tipo: "linha" }, geometry: { type: "LineString", coordinates: cantos.length >= 3 ? [...cantos, cantos[0]!] : cantos } });
  cantos.forEach((canto, i) => {
    feicoes.push({ type: "Feature", properties: { tipo: "canto", i }, geometry: { type: "Point", coordinates: canto } });
    const proximo = cantos[(i + 1) % cantos.length]!;
    // Lado que fecha o contorno só existe com 3 cantos ou mais.
    if (cantos.length >= 2 && (i < cantos.length - 1 || cantos.length >= 3)) feicoes.push({ type: "Feature", properties: { tipo: "meio", i }, geometry: { type: "Point", coordinates: [(canto[0] + proximo[0]) / 2, (canto[1] + proximo[1]) / 2] } });
  });
  return { type: "FeatureCollection", features: feicoes };
}

function geoDaRegua(pontos: Canto[] | null | undefined): FeatureCollection {
  if (!pontos || pontos.length === 0) return VAZIO;
  const feicoes: Feature[] = pontos.map((p) => ({ type: "Feature", properties: { tipo: "ponto" }, geometry: { type: "Point", coordinates: p } }));
  if (pontos.length >= 2) feicoes.push({ type: "Feature", properties: { tipo: "linha" }, geometry: { type: "LineString", coordinates: pontos } });
  return { type: "FeatureCollection", features: feicoes };
}

const geoDoPonto = (ponto: Canto | null | undefined): FeatureCollection => (ponto ? { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: ponto } }] } : VAZIO);

/** Os anéis (sem repetir o ponto de fechamento) em que um canto pode encaixar. */
function aneisDe(talhoes: TalhoesGeo): Canto[][] {
  const aneis: Canto[][] = [];
  for (const feicao of talhoes.features) {
    const anel = (feicao.geometry.coordinates[0] ?? []).map((p) => [p[0]!, p[1]!] as Canto);
    if (anel.length > 1 && anel[0]![0] === anel[anel.length - 1]![0] && anel[0]![1] === anel[anel.length - 1]![1]) anel.pop();
    if (anel.length >= 2) aneis.push(anel);
  }
  return aneis;
}

/**
 * Onde o ponto encaixa: no canto mais perto (até 12 px) ou, sem canto perto, no ponto mais próximo de uma borda (até
 * 8 px). A conta é feita na TELA, para o alcance ser o mesmo em qualquer zoom. Nulo = não encaixa em nada.
 */
function encaixeEm(m: maplibregl.Map, ponto: { x: number; y: number }, aneis: Canto[][]): Canto | null {
  let canto: { d: number; em: Canto } | null = null;
  let borda: { d: number; x: number; y: number } | null = null;
  const vista = m.getBounds();
  for (const anel of aneis) {
    // Anel inteiro fora da tela não entra na conta.
    if (!anel.some((p) => vista.contains(p))) continue;
    const naTela = anel.map((p) => m.project(p));
    naTela.forEach((a, i) => {
      const dCanto = Math.hypot(a.x - ponto.x, a.y - ponto.y);
      if (dCanto <= ALCANCE_DO_CANTO && (!canto || dCanto < canto.d)) canto = { d: dCanto, em: anel[i]! };
      const b = naTela[(i + 1) % naTela.length]!;
      const [vx, vy] = [b.x - a.x, b.y - a.y];
      const tamanho2 = vx * vx + vy * vy;
      if (tamanho2 === 0) return;
      const t = Math.max(0, Math.min(1, ((ponto.x - a.x) * vx + (ponto.y - a.y) * vy) / tamanho2));
      const [x, y] = [a.x + t * vx, a.y + t * vy];
      const dBorda = Math.hypot(x - ponto.x, y - ponto.y);
      if (dBorda <= ALCANCE_DA_BORDA && (!borda || dBorda < borda.d)) borda = { d: dBorda, x, y };
    });
  }
  const c = canto as { d: number; em: Canto } | null;
  if (c) return c.em;
  const b = borda as { d: number; x: number; y: number } | null;
  if (!b) return null;
  const { lng, lat } = m.unproject([b.x, b.y]);
  return [lng, lat];
}

/**
 * Mapa para desenhar o contorno de um talhão com o mouse: clicar no mapa põe um canto, arrastar um canto ajusta,
 * clicar no ponto branco do meio de um lado cria um canto ali (é assim que se acompanha uma curva). Perto de um
 * talhão vizinho o canto encaixa nele. Com a régua ligada, o clique mede em vez de desenhar. Não sabe o que é talhão
 * nem salva nada: recebe os cantos e avisa cada mudança.
 */
export const MapaDeDesenho = memo(function MapaDeDesenho({ talhoes, limites, cantos, selecionado, medidas, regua = null, marca = null, foco = null, encaixar = true, aoMudar, aoArrastar, aoSelecionar, aoMedir }: Props) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<maplibregl.Map | null>(null);
  const pronto = useRef(false);
  const enquadrou = useRef(false);
  const etiquetas = useRef<maplibregl.Marker[]>([]);
  const arrumarMedidas = useRef<() => void>(() => {});
  const aneis = useRef<Canto[][]>([]);
  const atual = useRef({ talhoes, cantos, selecionado, medidas, regua, encaixar, aoMudar, aoArrastar, aoSelecionar, aoMedir });
  atual.current = { talhoes, cantos, selecionado, medidas, regua, encaixar, aoMudar, aoArrastar, aoSelecionar, aoMedir };

  useEffect(() => {
    if (!caixa.current) return;
    const m = new maplibregl.Map({ container: caixa.current, style: ESTILO_SATELITE, center: [-52.3, -31.7], zoom: 9, maxZoom: 21, attributionControl: { compact: true }, doubleClickZoom: false });
    mapa.current = m;
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    m.addControl(new maplibregl.ScaleControl({ unit: "metric", maxWidth: 120 }), "bottom-left");
    m.getCanvas().style.cursor = "crosshair";
    // As setas do teclado são do canto marcado (ajuste fino), não da câmera.
    m.keyboard.disable();
    aneis.current = aneisDe(atual.current.talhoes);
    /** Canto sendo arrastado: o índice, se já andou e como os cantos estão agora. */
    let arrasto: { i: number; andou: boolean; cantos: Canto[] } | null = null;
    /** Quando um canto foi solto: o clique que o navegador manda junto com esse soltar não é um canto novo. */
    let soltouEm = -1000;
    const marcado = (): maplibregl.ExpressionSpecification => ["==", ["get", "i"], atual.current.selecionado ?? -1];
    const mostrarEncaixe = (ponto: Canto | null) => (m.getSource("encaixe") as GeoJSONSource | undefined)?.setData(geoDoPonto(ponto));
    /** O ponto do mouse, já encaixado se houver onde (e mostra o anel azul no lugar). `tambem` = pontos do próprio desenho que valem como alvo. */
    const lugar = (evento: maplibregl.MapMouseEvent, tambem: Canto[] = []): Canto => {
      const solto: Canto = [evento.lngLat.lng, evento.lngLat.lat];
      if (!atual.current.encaixar || evento.originalEvent.altKey) return mostrarEncaixe(null), solto;
      const alvo = encaixeEm(m, evento.point, tambem.length >= 2 ? [...aneis.current, tambem] : aneis.current);
      mostrarEncaixe(alvo);
      return alvo ?? solto;
    };

    // A medida de cada lado é um elemento preso ao mapa (o estilo não tem letras). Só aparece no lado que cabe na tela.
    arrumarMedidas.current = () => {
      const { cantos: agora, medidas: textos } = atual.current;
      const lados = textos && agora.length >= 2 ? (agora.length >= 3 ? agora.length : agora.length - 1) : 0;
      while (etiquetas.current.length > lados) etiquetas.current.pop()!.remove();
      for (let i = 0; i < lados; i++) {
        const [de, ate] = [agora[i]!, agora[(i + 1) % agora.length]!];
        let etiqueta = etiquetas.current[i];
        if (!etiqueta) {
          const elemento = document.createElement("div");
          elemento.className = "medida-do-lado";
          etiqueta = new maplibregl.Marker({ element: elemento, anchor: "bottom", offset: [0, -10] }).setLngLat(de).addTo(m);
          etiquetas.current[i] = etiqueta;
        }
        const [a, b] = [m.project(de), m.project(ate)];
        const elemento = etiqueta.getElement();
        elemento.textContent = textos?.[i] ?? "";
        elemento.hidden = !textos?.[i] || Math.hypot(b.x - a.x, b.y - a.y) < LADO_MINIMO_PX;
        etiqueta.setLngLat([(de[0] + ate[0]) / 2, (de[1] + ate[1]) / 2]);
      }
    };
    m.on("zoomend", () => arrumarMedidas.current());
    // Foto que não chega (sem internet, bloqueio): o mapa só se dá por pronto num novo quadro, e sem foto nenhum quadro
    // novo é pedido. Pedimos um, senão o desenho nunca começaria.
    m.on("error", () => m.triggerRepaint());

    m.on("load", () => {
      m.addSource("referencia", { type: "geojson", data: atual.current.talhoes });
      m.addSource("desenho", { type: "geojson", data: geoDoDesenho(atual.current.cantos) });
      m.addSource("regua", { type: "geojson", data: geoDaRegua(atual.current.regua) });
      m.addSource("marca", { type: "geojson", data: geoDoPonto(marca) });
      m.addSource("encaixe", { type: "geojson", data: VAZIO });
      m.addLayer({ id: "referencia", type: "line", source: "referencia", paint: { "line-color": CORES.referencia, "line-width": 1.2, "line-opacity": 0.7 } });
      m.addLayer({ id: "desenho-chao", type: "fill", source: "desenho", filter: ["==", ["get", "tipo"], "chao"], paint: { "fill-color": CORES.fundo } });
      m.addLayer({ id: "desenho-linha", type: "line", source: "desenho", filter: ["==", ["get", "tipo"], "linha"], layout: { "line-join": "round" }, paint: { "line-color": CORES.desenho, "line-width": 3 } });
      m.addLayer({ id: "desenho-meios", type: "circle", source: "desenho", filter: ["==", ["get", "tipo"], "meio"], paint: { "circle-radius": 5, "circle-color": CORES.meio, "circle-stroke-color": CORES.borda, "circle-stroke-width": 1.5 } });
      m.addLayer({ id: "desenho-cantos", type: "circle", source: "desenho", filter: ["==", ["get", "tipo"], "canto"], paint: { "circle-radius": ["case", marcado(), 10, 7], "circle-color": CORES.desenho, "circle-stroke-color": ["case", marcado(), "#FFFFFF", CORES.borda], "circle-stroke-width": 2 } });
      m.addLayer({ id: "regua-linha", type: "line", source: "regua", filter: ["==", ["get", "tipo"], "linha"], layout: { "line-join": "round" }, paint: { "line-color": CORES.regua, "line-width": 2.5, "line-dasharray": [2, 1.5] } });
      m.addLayer({ id: "regua-pontos", type: "circle", source: "regua", filter: ["==", ["get", "tipo"], "ponto"], paint: { "circle-radius": 5, "circle-color": CORES.regua, "circle-stroke-color": CORES.borda, "circle-stroke-width": 1.5 } });
      m.addLayer({ id: "marca", type: "circle", source: "marca", paint: { "circle-radius": 7, "circle-color": CORES.marca, "circle-stroke-color": "#FFFFFF", "circle-stroke-width": 2.5 } });
      m.addLayer({ id: "encaixe", type: "circle", source: "encaixe", paint: { "circle-radius": 13, "circle-color": "rgba(127,212,255,0.15)", "circle-stroke-color": CORES.encaixe, "circle-stroke-width": 2 } });

      for (const camada of ["desenho-cantos", "desenho-meios"]) {
        m.on("mouseenter", camada, () => {
          if (!atual.current.regua) m.getCanvas().style.cursor = camada === "desenho-cantos" ? "grab" : "copy";
        });
        m.on("mouseleave", camada, () => (m.getCanvas().style.cursor = arrasto ? "grabbing" : "crosshair"));
      }
      m.on("mousedown", "desenho-cantos", (evento) => {
        // Medindo, o canto é só um alvo da régua: não se arrasta.
        if (atual.current.regua) return;
        const i = Number(evento.features?.[0]?.properties.i);
        if (!Number.isInteger(i)) return;
        // Segura o mapa parado: quem anda é o canto.
        evento.preventDefault();
        arrasto = { i, andou: false, cantos: atual.current.cantos };
        m.getCanvas().style.cursor = "grabbing";
      });
      m.on("mousemove", (evento) => {
        if (!arrasto) return;
        arrasto.andou = true;
        const para = lugar(evento);
        arrasto.cantos = arrasto.cantos.map((canto, i) => (i === arrasto!.i ? para : canto));
        atual.current.aoArrastar(arrasto.cantos);
      });
      m.on("mouseup", () => {
        if (!arrasto) return;
        const { i, andou, cantos: novos } = arrasto;
        arrasto = null;
        soltouEm = performance.now();
        mostrarEncaixe(null);
        m.getCanvas().style.cursor = "grab";
        if (andou) atual.current.aoMudar(novos, i);
        else atual.current.aoSelecionar(i);
      });
      m.on("click", (evento) => {
        if (performance.now() - soltouEm < 80) return;
        const { cantos: agora, aoMudar: mudar, regua: medindo, aoMedir: medir } = atual.current;
        if (medindo) {
          // A régua também encaixa nos cantos do próprio desenho: é como se confere um lado.
          const ponto = lugar(evento, agora);
          mostrarEncaixe(null);
          return medir?.([...medindo, ponto]);
        }
        const [meio] = m.queryRenderedFeatures(evento.point, { layers: ["desenho-meios"] });
        if (meio) {
          const depoisDe = Number(meio.properties.i);
          const [de, ate] = [agora[depoisDe], agora[(depoisDe + 1) % agora.length]];
          if (!de || !ate) return;
          return mudar([...agora.slice(0, depoisDe + 1), [(de[0] + ate[0]) / 2, (de[1] + ate[1]) / 2], ...agora.slice(depoisDe + 1)], depoisDe + 1);
        }
        const ponto = lugar(evento);
        mostrarEncaixe(null);
        mudar([...agora, ponto], agora.length);
      });
      pronto.current = true;
      arrumarMedidas.current();
    });
    const observador = new ResizeObserver(() => m.resize());
    observador.observe(caixa.current);
    return () => {
      observador.disconnect();
      enquadrou.current = false;
      pronto.current = false;
      etiquetas.current = [];
      arrumarMedidas.current = () => {};
      mapa.current = null;
      m.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    aneis.current = aneisDe(talhoes);
    if (pronto.current) (mapa.current?.getSource("referencia") as GeoJSONSource | undefined)?.setData(talhoes);
  }, [talhoes]);
  useEffect(() => {
    if (!pronto.current) return;
    (mapa.current?.getSource("desenho") as GeoJSONSource | undefined)?.setData(geoDoDesenho(cantos));
    arrumarMedidas.current();
  }, [cantos, medidas]);
  useEffect(() => {
    if (pronto.current) (mapa.current?.getSource("regua") as GeoJSONSource | undefined)?.setData(geoDaRegua(regua));
  }, [regua]);
  useEffect(() => {
    if (pronto.current) (mapa.current?.getSource("marca") as GeoJSONSource | undefined)?.setData(geoDoPonto(marca));
  }, [marca]);
  // Seleção: muda só a pintura.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !pronto.current) return;
    const marcado: maplibregl.ExpressionSpecification = ["==", ["get", "i"], selecionado ?? -1];
    m.setPaintProperty("desenho-cantos", "circle-radius", ["case", marcado, 10, 7]);
    m.setPaintProperty("desenho-cantos", "circle-stroke-color", ["case", marcado, "#FFFFFF", CORES.borda]);
  }, [selecionado]);

  // A câmera vai à fazenda uma vez, quando se sabe onde ela fica; depois é da pessoa.
  const chave = limites ? limites.join(",") : null;
  useEffect(() => {
    const m = mapa.current;
    if (!m || !limites || enquadrou.current) return;
    enquadrou.current = true;
    const enquadrar = () => m.fitBounds([limites[0], limites[1], limites[2], limites[3]], { padding: 60, duration: 0, maxZoom: 16 });
    if (pronto.current) enquadrar();
    else m.once("load", enquadrar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);
  // Ir a uma coordenada: só quando chega um pedido novo.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !foco) return;
    // Quem pediu para ir a um lugar não quer ser levado de volta à fazenda quando os talhões chegarem.
    enquadrou.current = true;
    const ir = () => m.flyTo({ center: foco.centro, zoom: Math.max(m.getZoom(), foco.zoom), duration: 900 });
    if (pronto.current) ir();
    else m.once("load", ir);
  }, [foco]);

  return <div ref={caixa} className="mapa" role="application" aria-label={regua ? "Mapa: clique para medir a distância entre pontos" : "Mapa para desenhar o talhão: clique para pôr os cantos"} />;
});
