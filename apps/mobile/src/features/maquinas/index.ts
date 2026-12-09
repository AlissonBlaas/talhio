// Única porta de entrada da feature. Quem está fora importa daqui, nunca de arquivos internos.
export { MaquinasScreen } from './screens/MaquinasScreen';
export { MaquinaScreen } from './screens/MaquinaScreen';
export { CaminhoDaMaquinaScreen } from './screens/CaminhoDaMaquinaScreen';
export { StatusPill } from './components/StatusPill';
// Usado no onboarding: os implementos da fazenda com a largura de cada um, numa lista só.
export { PassoImplementos } from './components/PassoImplementos';
export { useImplementos } from './hooks/useImplementos';
export { usePontosDasMaquinas, type PontosDasMaquinas } from './hooks/usePontosDasMaquinas';
export { useParadasDaMaquina, useParadasDasMaquinas, useRastrosDasMaquinas, type ParadasDasMaquinas, type RastrosDasMaquinas } from './hooks/useRastrosDasMaquinas';
export { useMaquinas } from './hooks/useMaquinas';
export { maquinasKeys } from './maquinas.keys';
export { useMaquinasAoVivo } from './hooks/useMaquinasAoVivo';
export { ImplementoDaMaquina } from './components/ImplementoDaMaquina';
