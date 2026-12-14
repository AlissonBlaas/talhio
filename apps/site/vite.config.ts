import { reactRouter } from "@react-router/dev/vite";
import { defineConfig } from "vite";

/**
 * Vídeo de fundo da abertura: fica no S3 (fora do build do site, em /media/hero) e o site usa o link dele.
 * Trocar o vídeo = subir outro arquivo para o mesmo endereço (ou mudar o link abaixo) e gerar o site de novo.
 * Mesmo nome com .mp4 (H.264), .webm (usado primeiro) e .jpg (capa que aparece antes de carregar).
 */
// Caminho do mesmo site (www.talhio.com.br/media/hero/1-soja.*): funciona em HTTP e em HTTPS, sem "conteúdo misto".
const VIDEO_DO_FUNDO = "/media/hero/1-soja";
// DESLIGADO em 14/12/2026: o vídeo 1-soja mostra um pulverizador verde e amarelo, que parece máquina John Deere, e o
// contrato de API (cláusula 6.2) não deixa usar foto de máquina deles. Sem vídeo, a abertura fica com o fundo animado.
// Para voltar, suba um vídeo SEM máquina de marca e devolva a lista abaixo.
const videosDeFundo = (): { mp4: string; webm: string | null; capa: string | null }[] => [];
void VIDEO_DO_FUNDO;

export default defineConfig({
  plugins: [reactRouter()],
  define: { __VIDEOS_DE_FUNDO__: JSON.stringify(videosDeFundo()) },
  resolve: {
    tsconfigPaths: true,
  },
});
