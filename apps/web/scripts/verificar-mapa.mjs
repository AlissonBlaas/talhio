// A biblioteca de mapas só pode ser importada dentro de app/mapa-motor (a mesma regra do app do celular).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const raiz = new URL("../app", import.meta.url).pathname;
const fora = [];
const andar = (pasta) => {
  for (const nome of readdirSync(pasta)) {
    const caminho = join(pasta, nome);
    if (statSync(caminho).isDirectory()) andar(caminho);
    else if (/\.(ts|tsx)$/.test(nome) && !caminho.includes("/mapa-motor/") && /from\s+["']maplibre-gl/.test(readFileSync(caminho, "utf8"))) fora.push(caminho);
  }
};
andar(raiz);
if (fora.length) {
  console.error("A biblioteca de mapas só pode ser importada em app/mapa-motor. Achei em:\n" + fora.join("\n"));
  process.exit(1);
}
console.log("Mapa isolado: ok (a biblioteca de mapas só aparece em app/mapa-motor).");
