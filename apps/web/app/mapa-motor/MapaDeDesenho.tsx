import type { Feature, FeatureCollection } from "geojson";
import maplibregl, { type GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { memo, useEffect, useRef } from "react";

import { ESTILO_SATELITE, type Limites, type TalhoesGeo } from "./MapaBase";

export type Canto = [lng: number, lat: number];

type Props = {
  /** Os talhões que já existem, só de referência (contorno claro, sem toque). */
  talhoes: TalhoesGeo;
  /** Onde a câmera começa. Depois disso quem manda na câmera é a pessoa. */
  limites: Limites | null;
  cantos: Canto[];
  selecionado: number | null;
  /** Mudança pronta: canto novo, canto inserido no meio de um lado, ou canto solto depois de arrastado. */
  aoMudar: (cantos: Canto[], selecionado: number | null) => void;
  /** Enquanto o canto é arrastado (não entra no desfazer). */
  aoArrastar: (cantos: Canto[]) => void;
  aoSelecionar: (indice: number | null) => void;
};

const CORES = { desenho: "#F4C430", fundo: "rgba(244,196,48,0.22)", meio: "#FFFFFF", referencia: "#F1F2EC", borda: "#15321F" };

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

/**
 * Mapa para desenhar o contorno de um talhão com o mouse: clicar no mapa põe um canto, arrastar um canto ajusta,
 * clicar no ponto branco do meio de um lado cria um canto ali (é assim que se acompanha uma curva). Não sabe o que é
 * talhão nem salva nada: recebe os cantos e avisa cada mudança.
 */
export const MapaDeDesenho = memo(function MapaDeDesenho({ talhoes, limites, cantos, selecionado, aoMudar, aoArrastar, aoSelecionar }: Props) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<maplibregl.Map | null>(null);
  const pronto = useRef(false);
  const enquadrou = useRef(false);
  const atual = useRef({ talhoes, cantos, selecionado, aoMudar, aoArrastar, aoSelecionar });
  atual.current = { talhoes, cantos, selecionado, aoMudar, aoArrastar, aoSelecionar };

  useEffect(() => {
    if (!caixa.current) return;
    const m = new maplibregl.Map({ container: caixa.current, style: ESTILO_SATELITE, center: [-52.3, -31.7], zoom: 9, maxZoom: 21, attributionControl: { compact: true }, doubleClickZoom: false });
    mapa.current = m;
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    m.getCanvas().style.cursor = "crosshair";
    /** Canto sendo arrastado: o índice, se já andou e como os cantos estão agora. */
    let arrasto: { i: number; andou: boolean; cantos: Canto[] } | null = null;
    /** Quando um canto foi solto: o clique que o navegador manda junto com esse soltar não é um canto novo. */
    let soltouEm = -1000;
    const marcado = (): maplibregl.ExpressionSpecification => ["==", ["get", "i"], atual.current.selecionado ?? -1];

    m.on("load", () => {
      m.addSource("referencia", { type: "geojson", data: atual.current.talhoes });
      m.addSource("desenho", { type: "geojson", data: geoDoDesenho(atual.current.cantos) });
      m.addLayer({ id: "referencia", type: "line", source: "referencia", paint: { "line-color": CORES.referencia, "line-width": 1.2, "line-opacity": 0.7 } });
      m.addLayer({ id: "desenho-chao", type: "fill", source: "desenho", filter: ["==", ["get", "tipo"], "chao"], paint: { "fill-color": CORES.fundo } });
      m.addLayer({ id: "desenho-linha", type: "line", source: "desenho", filter: ["==", ["get", "tipo"], "linha"], layout: { "line-join": "round" }, paint: { "line-color": CORES.desenho, "line-width": 3 } });
      m.addLayer({ id: "desenho-meios", type: "circle", source: "desenho", filter: ["==", ["get", "tipo"], "meio"], paint: { "circle-radius": 5, "circle-color": CORES.meio, "circle-stroke-color": CORES.borda, "circle-stroke-width": 1.5 } });
      m.addLayer({ id: "desenho-cantos", type: "circle", source: "desenho", filter: ["==", ["get", "tipo"], "canto"], paint: { "circle-radius": ["case", marcado(), 10, 7], "circle-color": CORES.desenho, "circle-stroke-color": ["case", marcado(), "#FFFFFF", CORES.borda], "circle-stroke-width": 2 } });

      for (const camada of ["desenho-cantos", "desenho-meios"]) {
        m.on("mouseenter", camada, () => (m.getCanvas().style.cursor = camada === "desenho-cantos" ? "grab" : "copy"));
        m.on("mouseleave", camada, () => (m.getCanvas().style.cursor = arrasto ? "grabbing" : "crosshair"));
      }
      m.on("mousedown", "desenho-cantos", (evento) => {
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
        arrasto.cantos = arrasto.cantos.map((canto, i) => (i === arrasto!.i ? [evento.lngLat.lng, evento.lngLat.lat] : canto));
        atual.current.aoArrastar(arrasto.cantos);
      });
      m.on("mouseup", () => {
        if (!arrasto) return;
        const { i, andou, cantos: novos } = arrasto;
        arrasto = null;
        soltouEm = performance.now();
        m.getCanvas().style.cursor = "grab";
        if (andou) atual.current.aoMudar(novos, i);
        else atual.current.aoSelecionar(i);
      });
      m.on("click", (evento) => {
        if (performance.now() - soltouEm < 80) return;
        const { cantos: agora, aoMudar: mudar } = atual.current;
        const [meio] = m.queryRenderedFeatures(evento.point, { layers: ["desenho-meios"] });
        if (meio) {
          const depoisDe = Number(meio.properties.i);
          const [de, ate] = [agora[depoisDe], agora[(depoisDe + 1) % agora.length]];
          if (!de || !ate) return;
          return mudar([...agora.slice(0, depoisDe + 1), [(de[0] + ate[0]) / 2, (de[1] + ate[1]) / 2], ...agora.slice(depoisDe + 1)], depoisDe + 1);
        }
        mudar([...agora, [evento.lngLat.lng, evento.lngLat.lat]], agora.length);
      });
      pronto.current = true;
    });
    const observador = new ResizeObserver(() => m.resize());
    observador.observe(caixa.current);
    return () => {
      observador.disconnect();
      enquadrou.current = false;
      pronto.current = false;
      mapa.current = null;
      m.remove();
    };
  }, []);

  useEffect(() => {
    if (pronto.current) (mapa.current?.getSource("referencia") as GeoJSONSource | undefined)?.setData(talhoes);
  }, [talhoes]);
  useEffect(() => {
    if (pronto.current) (mapa.current?.getSource("desenho") as GeoJSONSource | undefined)?.setData(geoDoDesenho(cantos));
  }, [cantos]);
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

  return <div ref={caixa} className="mapa" role="application" aria-label="Mapa para desenhar o talhão: clique para pôr os cantos" />;
});
