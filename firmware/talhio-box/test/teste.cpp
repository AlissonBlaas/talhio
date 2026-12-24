// Testes do que não depende da placa: ./testar.sh
#include <amostra.h>
#include <config.h>
#include <cstdio>
#include <j1939.h>

static int falhas = 0;
#define CONFERE(c) \
  do { \
    if (!(c)) falhas++, std::printf("FALHOU linha %d: %s\n", __LINE__, #c); \
  } while (0)
static bool perto(double a, double b, double e = 1e-6) { return std::fabs(a - b) <= e; }

int main() {
  using namespace box;
  // Identificadores: 0CF00400 = rotação (61444) do motor; 18EA00F9 tem destino, que não entra no PGN.
  CONFERE(pgnDe(0x0CF00400) == 61444 && origemDe(0x0CF00400) == 0);
  CONFERE(pgnDe(0x18FEF200) == 65266);
  CONFERE(pgnDe(0x18EA00F9) == 59904);

  Trator t;
  const uint8_t rotacao[8] = {0xFF, 0xFF, 0xFF, 0x80, 0x3E, 0xFF, 0xFF, 0xFF};  // 0x3E80 = 16000 x 0,125
  CONFERE(lerQuadro(t, 0x0CF00400, rotacao, 8, 1000) && perto(t.rpm.ler(1000), 2000));
  CONFERE(std::isnan(t.rpm.ler(10000)));  // valor velho deixa de valer
  const uint8_t vazao[8] = {0xE0, 0x01, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};  // 480 x 0,05 = 24 L/h
  CONFERE(lerQuadro(t, 0x18FEF200, vazao, 8, 1000) && perto(t.litrosPorHora.ler(1000), 24, 1e-4));
  const uint8_t nada[8] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};
  for (uint32_t id : {0x18FEF200u, 0x18FEEE00u, 0x18FEFC00u, 0x18FEE500u, 0x18FEE900u, 0x18FE4500u}) lerQuadro(t, id, nada, 8, 1000);
  CONFERE(std::isnan(t.litrosPorHora.ler(1000)) && std::isnan(t.temperaturaC.ler(1000)) && std::isnan(t.tanquePct.ler(1000)));
  CONFERE(std::isnan(t.horimetroH.ler(1000)) && std::isnan(t.dieselTotalL.ler(1000)) && std::isnan(t.emTrabalho.ler(1000)));
  const uint8_t horas[8] = {0x40, 0x0D, 0x03, 0x00, 0xFF, 0xFF, 0xFF, 0xFF};  // 200000 x 0,05 = 10000 h
  lerQuadro(t, 0x18FEE500, horas, 8, 1000);
  CONFERE(perto(t.horimetroH.ler(1000), 10000));
  CONFERE(!lerQuadro(t, 0x18FEF200, vazao, 3, 1000));  // quadro curto não é lido

  // Uma hora a 24 L/h = 24 L; motor desligado não gasta nem conta hora.
  Somador s;
  for (uint32_t ms = 0; ms <= 3600000; ms += 200) s.passo(1800, 24, ms);
  auto total = s.fechar();
  CONFERE(perto(total.motorS, 3600) && perto(total.litros, 24, 1e-6));
  for (uint32_t ms = 3600200; ms <= 3610000; ms += 200) s.passo(0, 0, ms);
  total = s.fechar();
  CONFERE(total.motorS == 0 && total.litros == 0);
  // Faltou vazão no meio, com o motor ligado: sem litros, nunca um total pela metade.
  s.passo(1800, 24, 3610200);
  s.passo(1800, NAN, 3610400);
  s.passo(1800, 24, 3610600);
  total = s.fechar();
  CONFERE(std::isnan(total.litros) && perto(total.motorS, 0.6, 1e-6));
  // Sem nenhuma leitura do motor: "sem leitura", não zero.
  s.passo(NAN, NAN, 3610800);
  total = s.fechar();
  CONFERE(std::isnan(total.motorS) && std::isnan(total.litros));

  CONFERE(perto(rpmDosPulsos(1000, 1000, 40), 1500) && std::isnan(rpmDosPulsos(1000, 1000, 0)));

  CONFERE(epoca(1970, 1, 1, 0, 0, 0) == 0 && epoca(2026, 12, 24, 14, 43, 53) == 1798123433u && epoca(2028, 2, 29, 0, 0, 0) == 1835395200u);

  Amostra a;
  a.t = 1798123433;
  a.dur = 10;
  a.lat = -28.123456;
  a.lng = -53.5;
  a.rpm = 1800.4;
  a.emTrabalho = 1;
  CONFERE(linhaDe(a) == "{\"t\":1798123433,\"dur\":10,\"lat\":-28.123456,\"lng\":-53.500000,\"rpm\":1800,\"emTrabalho\":true}");

  CONFERE(corpoDoEnvio("{\"t\":1}\r\n{\"t\":2}\n{\"t\":3", "0.1.0") == "{\"versao\":\"0.1.0\",\"leituras\":[{\"t\":1},{\"t\":2}]}");
  CONFERE(corpoDoEnvio("{\"t\":1,\"la{\"t\":2}\n", "x").empty());  // duas linhas coladas por queda de energia
  CONFERE(corpoDoEnvio("", "x").empty());
  CONFERE(destinoPelaResposta(200) == Destino::Apagar && destinoPelaResposta(400) == Destino::Separar);
  for (int http : {-1, 401, 404, 429, 500, 503, 706}) CONFERE(destinoPelaResposta(http) == Destino::Guardar);

  const Config c = lerConfig("# comentário\r\nchave = abcdefghijklmnopqrstuvwxyz \r\ntrator=antigo\npulsos_por_volta=38.5\nescuta_min=30");
  CONFERE(c.valida() && c.chave == "abcdefghijklmnopqrstuvwxyz" && c.antigo && perto(c.pulsosPorVolta, 38.5) && c.escutaMin == 30);
  CONFERE(c.url == "https://api.talhio.com.br/v1/box/leituras" && !lerConfig("").valida());

  std::printf(falhas ? "%d falha(s)\n" : "Tudo certo\n", falhas);
  return falhas != 0;
}
