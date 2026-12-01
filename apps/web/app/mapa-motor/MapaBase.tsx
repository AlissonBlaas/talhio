import type { FeatureCollection, Point, Polygon } from "geojson";
import maplibregl, { type GeoJSONSource, type StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { memo, useEffect, useRef } from "react";

/**
 * O mapa do Talhio na web. É o ÚNICO lugar do app web que conhece a biblioteca de mapas (`scripts/verificar-mapa.mjs`
 * confere). Não sabe nada de fazenda: recebe GeoJSON, a área a enquadrar e avisa o que foi tocado.
 *
 * Regras, as mesmas do aplicativo: os dados entram como fontes GeoJSON (nada de um elemento por talhão ou máquina),
 * a seleção é expressão de pintura pelo id e a câmera só anda quando a área a enquadrar muda.
 */
export type Limites = [oeste: number, sul: number, leste: number, norte: number];
export type TalhoesGeo = FeatureCollection<Polygon, { id: string; nome: string }>;
export type MaquinasGeo = FeatureCollection<Point, { id: string; nome: string; status: string }>;

/**
 * Foto de satélite. Os tiles da Esri servem para desenvolvimento e teste; para uso comercial, troque por um
 * fornecedor contratado em VITE_SATELITE_TILES (endereço com {z}/{x}/{y}).
 */
const TILES = (import.meta.env.VITE_SATELITE_TILES as string | undefined) ?? "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
export const ESTILO_SATELITE: StyleSpecification = {
  version: 8,
  sources: { satelite: { type: "raster", tiles: [TILES], tileSize: 256, maxzoom: 17, attribution: "Imagem: Esri, Maxar, Earthstar Geographics" } },
  layers: [{ id: "satelite", type: "raster", source: "satelite" }],
};
const VAZIO: FeatureCollection = { type: "FeatureCollection", features: [] };
const CORES = { contorno: "#F1F2EC", selecionado: "#E7B31F", trabalhando: "#3F7A2C", parada: "#E7B31F", semSinal: "#8C958F" };

type Props = {
  talhoes: TalhoesGeo;
  maquinas: MaquinasGeo;
  /** A área que a câmera enquadra. Mudou, a câmera vai até ela. */
  limites: Limites | null;
  talhaoSelecionadoId: string | null;
  aoTocarTalhao: (id: string | null) => void;
  aoTocarMaquina: (id: string) => void;
};

export const MapaBase = memo(function MapaBase({ talhoes, maquinas, limites, talhaoSelecionadoId, aoTocarTalhao, aoTocarMaquina }: Props) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<maplibregl.Map | null>(null);
  const pronto = useRef(false);
  // Os manipuladores podem ser recriados à vontade: o mapa sempre chama o mais novo.
  const tocar = useRef({ aoTocarTalhao, aoTocarMaquina });
  tocar.current = { aoTocarTalhao, aoTocarMaquina };
  const dados = useRef({ talhoes, maquinas, talhaoSelecionadoId });
  dados.current = { talhoes, maquinas, talhaoSelecionadoId };

  useEffect(() => {
    if (!caixa.current) return;
    const m = new maplibregl.Map({ container: caixa.current, style: ESTILO_SATELITE, center: [-52.3, -31.7], zoom: 9, maxZoom: 20, attributionControl: { compact: true } });
    mapa.current = m;
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    m.on("load", () => {
      m.addSource("talhoes", { type: "geojson", data: dados.current.talhoes });
      m.addSource("maquinas", { type: "geojson", data: dados.current.maquinas });
      const ativo: maplibregl.ExpressionSpecification = ["==", ["get", "id"], dados.current.talhaoSelecionadoId ?? ""];
      m.addLayer({ id: "talhoes-fundo", type: "fill", source: "talhoes", paint: { "fill-color": ["case", ativo, CORES.selecionado, CORES.contorno], "fill-opacity": ["case", ativo, 0.3, 0.06] } });
      m.addLayer({ id: "talhoes-contorno", type: "line", source: "talhoes", layout: { "line-join": "round" }, paint: { "line-color": ["case", ativo, CORES.selecionado, CORES.contorno], "line-width": ["interpolate", ["linear"], ["zoom"], 11, ["case", ativo, 3, 0.8], 14, ["case", ativo, 4, 2]] } });
      m.addLayer({
        id: "maquinas",
        type: "circle",
        source: "maquinas",
        paint: {
          "circle-radius": ["match", ["get", "status"], "trabalhando", 9, "parada", 7, 5],
          "circle-color": ["match", ["get", "status"], "trabalhando", CORES.trabalhando, "parada", CORES.parada, CORES.semSinal],
          "circle-stroke-color": "#FFFFFF",
          "circle-stroke-width": 2,
        },
      });
      m.on("click", (evento) => {
        const [maquina] = m.queryRenderedFeatures(evento.point, { layers: ["maquinas"] });
        if (maquina) return tocar.current.aoTocarMaquina(String(maquina.properties.id));
        const [talhao] = m.queryRenderedFeatures(evento.point, { layers: ["talhoes-fundo"] });
        tocar.current.aoTocarTalhao(talhao ? String(talhao.properties.id) : null);
      });
      for (const camada of ["talhoes-fundo", "maquinas"]) {
        m.on("mouseenter", camada, () => (m.getCanvas().style.cursor = "pointer"));
        m.on("mouseleave", camada, () => (m.getCanvas().style.cursor = ""));
      }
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
  useEffect(() => {
    if (pronto.current) (mapa.current?.getSource("talhoes") as GeoJSONSource | undefined)?.setData(talhoes ?? VAZIO);
  }, [talhoes]);
  useEffect(() => {
    if (pronto.current) (mapa.current?.getSource("maquinas") as GeoJSONSource | undefined)?.setData(maquinas ?? VAZIO);
  }, [maquinas]);

  // Seleção: muda só a pintura.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !pronto.current) return;
    const ativo: maplibregl.ExpressionSpecification = ["==", ["get", "id"], talhaoSelecionadoId ?? ""];
    m.setPaintProperty("talhoes-fundo", "fill-color", ["case", ativo, CORES.selecionado, CORES.contorno]);
    m.setPaintProperty("talhoes-fundo", "fill-opacity", ["case", ativo, 0.3, 0.06]);
    m.setPaintProperty("talhoes-contorno", "line-color", ["case", ativo, CORES.selecionado, CORES.contorno]);
    m.setPaintProperty("talhoes-contorno", "line-width", ["interpolate", ["linear"], ["zoom"], 11, ["case", ativo, 3, 0.8], 14, ["case", ativo, 4, 2]]);
  }, [talhaoSelecionadoId]);

  // A câmera só anda quando a área a enquadrar muda de verdade.
  const chave = limites ? limites.join(",") : null;
  useEffect(() => {
    const m = mapa.current;
    if (!m || !limites) return;
    const enquadrar = () => m.fitBounds([limites[0], limites[1], limites[2], limites[3]], { padding: 60, duration: pronto.current ? 600 : 0, maxZoom: 16 });
    if (pronto.current) enquadrar();
    else m.once("load", enquadrar);
    // `limites` entra pela chave: o mesmo retângulo num objeto novo não move a câmera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  return <div ref={caixa} className="mapa" role="application" aria-label="Mapa da fazenda" />;
});
