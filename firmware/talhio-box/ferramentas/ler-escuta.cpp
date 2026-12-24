// Lê a escuta gravada pela Box (ou um candump) e diz o que o trator publica. Usa o mesmo código da Box.
//   g++ -std=c++17 -O2 -I../lib/box ler-escuta.cpp -o ler-escuta && ./ler-escuta 0001.log
#include <algorithm>
#include <cstdio>
#include <cstring>
#include <j1939.h>
#include <map>

struct Faixa {
  double menor = NAN, maior = NAN;
  void por(double v) {
    if (std::isnan(v)) return;
    menor = std::isnan(menor) ? v : std::min(menor, v);
    maior = std::isnan(maior) ? v : std::max(maior, v);
  }
};

int main(int argc, char** argv) {
  FILE* f = argc > 1 ? std::fopen(argv[1], "r") : nullptr;
  if (!f) return std::fprintf(stderr, "Uso: ler-escuta <arquivo.log>\n"), 1;
  box::Trator t;
  box::Somador soma;
  std::map<std::pair<uint32_t, uint8_t>, uint32_t> vistos;
  std::map<uint32_t, bool> conhecido;
  Faixa rpm, vazao, carga, temp, tanque, bateria, kmh, engate, trabalho, tdf, horas, diesel;
  char linha[256];
  double primeiro = NAN, ultimo = NAN;
  uint32_t passo = 0, curtos = 0;
  while (std::fgets(linha, sizeof linha, f)) {
    double seg;
    char id[16], dados[64] = "";
    if (std::sscanf(linha, " (%lf) %*s %15[0-9A-Fa-f]#%63[0-9A-Fa-f]", &seg, id, dados) < 2) continue;
    if (std::strlen(id) != 8) { curtos++; continue; }  // identificador curto não é J1939
    if (std::isnan(primeiro)) primeiro = seg;
    ultimo = seg;
    uint8_t d[8];
    uint8_t n = 0;
    for (unsigned b; n < 8 && std::sscanf(dados + 2 * n, "%2x", &b) == 1; n++) d[n] = b;
    const uint32_t quadro = std::strtoul(id, nullptr, 16), agora = uint32_t((seg - primeiro) * 1000);
    vistos[{box::pgnDe(quadro), box::origemDe(quadro)}]++;
    if (box::lerQuadro(t, quadro, d, n, agora)) conhecido[box::pgnDe(quadro)] = true;
    if (agora - passo >= 200) {
      passo = agora;
      soma.passo(t.rpm.ler(agora, 2000), t.litrosPorHora.ler(agora, 2000), agora);
      rpm.por(t.rpm.ler(agora)); vazao.por(t.litrosPorHora.ler(agora)); carga.por(t.cargaPct.ler(agora));
      temp.por(t.temperaturaC.ler(agora)); tanque.por(t.tanquePct.ler(agora)); bateria.por(t.bateriaV.ler(agora));
      kmh.por(t.kmh.ler(agora)); engate.por(t.engatePct.ler(agora)); trabalho.por(t.emTrabalho.ler(agora));
      tdf.por(t.tdfRpm.ler(agora)); horas.por(t.horimetroH.ler(agora)); diesel.por(t.dieselTotalL.ler(agora));
    }
  }
  std::fclose(f);
  if (std::isnan(primeiro)) return std::printf("Nenhum quadro J1939 no arquivo (identificadores curtos: %u).\n", curtos), 0;
  const double duracao = ultimo - primeiro;
  std::printf("%.0f s de escuta, %u quadros J1939\n\n", duracao, t.quadros);
  const auto mostrar = [](const char* nome, const Faixa& x, const char* unidade) {
    if (std::isnan(x.menor)) std::printf("  %-24s não veio\n", nome);
    else std::printf("  %-24s %.1f a %.1f %s\n", nome, x.menor, x.maior, unidade);
  };
  mostrar("Rotação", rpm, "rpm"); mostrar("Consumo", vazao, "L/h"); mostrar("Carga do motor", carga, "%");
  mostrar("Temperatura", temp, "°C"); mostrar("Tanque", tanque, "%"); mostrar("Bateria", bateria, "V");
  mostrar("Velocidade da roda", kmh, "km/h"); mostrar("Engate traseiro", engate, "%");
  mostrar("Em trabalho (0/1)", trabalho, ""); mostrar("Tomada de força", tdf, "rpm");
  mostrar("Horímetro", horas, "h"); mostrar("Diesel total", diesel, "L");
  const auto total = soma.fechar();
  if (!std::isnan(total.motorS)) std::printf("\nMotor ligado: %.1f min\n", total.motorS / 60);
  if (!std::isnan(total.litros)) std::printf("Diesel no período: %.2f L\n", total.litros);
  std::printf("\n  PGN    origem  quadros  por segundo\n");
  for (const auto& [chave, n] : vistos)
    std::printf("  %-6u %-7u %-8u %-8.1f%s\n", chave.first, chave.second, n, duracao > 0 ? n / duracao : 0, conhecido.count(chave.first) ? " lido pela Box" : "");
}
