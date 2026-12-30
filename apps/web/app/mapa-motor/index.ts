// Único lugar do app web que importa a biblioteca de mapas. De fora, importe só daqui.
export { CREDITO_DA_FOTO, MapaBase, type AreaFeitaGeo, type Foco, type Limites, type MaquinasGeo, type ParadasGeo, type RastrosGeo, type RegistrosGeo, type RelevoNoMapa, type Rotulo, type TalhoesGeo } from "./MapaBase";
export { CORES_DA_AGUA, CORES_DA_COMPARACAO } from "./relevo";
export { lerFotoDeSatelite } from "./fotoDeSatelite";
export { MapaDeDesenho, type Canto } from "./MapaDeDesenho";
