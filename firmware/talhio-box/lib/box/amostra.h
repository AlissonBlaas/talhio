// A amostra que a Box guarda e manda: uma linha de JSON por vez, e o corpo do envio montado a partir das linhas.
#pragma once
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <string>

namespace box {

struct Amostra {
  uint32_t t = 0;    // segundos desde 1970 (UTC)
  uint32_t dur = 0;  // quantos segundos a amostra cobre
  double lat = NAN, lng = NAN, kmh = NAN;
  double rpm = NAN, motorS = NAN, litros = NAN, cargaPct = NAN, tempC = NAN, tanquePct = NAN, bateriaV = NAN;
  double engatePct = NAN, emTrabalho = NAN, tdfRpm = NAN, horimetroH = NAN, dieselTotalL = NAN;
};

/** Uma linha de JSON, sem quebra. Campo sem leitura não é escrito. */
inline std::string linhaDe(const Amostra& a) {
  char b[48];
  std::snprintf(b, sizeof b, "{\"t\":%lu,\"dur\":%lu", (unsigned long)a.t, (unsigned long)a.dur);
  std::string s = b;
  const auto por = [&](const char* nome, double v, int casas) {
    if (!std::isfinite(v)) return;
    std::snprintf(b, sizeof b, ",\"%s\":%.*f", nome, casas, v);
    s += b;
  };
  por("lat", a.lat, 6);
  por("lng", a.lng, 6);
  por("kmh", a.kmh, 1);
  por("rpm", a.rpm, 0);
  por("motorS", a.motorS, 1);
  por("litros", a.litros, 5);
  por("cargaPct", a.cargaPct, 0);
  por("tempC", a.tempC, 0);
  por("tanquePct", a.tanquePct, 1);
  por("bateriaV", a.bateriaV, 1);
  por("engatePct", a.engatePct, 1);
  if (std::isfinite(a.emTrabalho)) s += a.emTrabalho > 0 ? ",\"emTrabalho\":true" : ",\"emTrabalho\":false";
  por("tdfRpm", a.tdfRpm, 0);
  por("horimetroH", a.horimetroH, 2);
  por("dieselTotalL", a.dieselTotalL, 1);
  return s + "}";
}

/**
 * O corpo do envio a partir do arquivo da fila (uma amostra por linha). Linha cortada (a energia caiu enquanto o
 * cartão gravava) fica de fora, para uma linha ruim não prender as outras. Vazio = nada para mandar.
 */
inline std::string corpoDoEnvio(const std::string& arquivo, const char* versao) {
  std::string leituras;
  size_t i = 0;
  while (i < arquivo.size()) {
    const size_t fim = arquivo.find('\n', i);
    if (fim == std::string::npos) break;  // sem a quebra no fim, a linha não terminou de ser gravada
    std::string linha = arquivo.substr(i, fim - i);
    i = fim + 1;
    if (!linha.empty() && linha.back() == '\r') linha.pop_back();
    if (linha.size() < 2 || linha.front() != '{' || linha.back() != '}' || linha.find('{', 1) != std::string::npos) continue;
    if (!leituras.empty()) leituras += ',';
    leituras += linha;
  }
  return leituras.empty() ? "" : std::string("{\"versao\":\"") + versao + "\",\"leituras\":[" + leituras + "]}";
}

/** O que fazer com o arquivo depois da resposta do servidor. */
enum class Destino { Apagar, Guardar, Separar };
inline Destino destinoPelaResposta(int http) {
  if (http >= 200 && http < 300) return Destino::Apagar;
  // Só separa o que o servidor disse que NUNCA vai aceitar. Chave errada, sem sinal e servidor fora: tenta de novo.
  return http == 400 || http == 413 ? Destino::Separar : Destino::Guardar;
}

/** Segundos desde 1970 de uma data UTC, sem depender do relógio nem do fuso da placa. */
inline uint32_t epoca(int ano, int mes, int dia, int h, int m, int s) {
  ano -= mes <= 2;
  const int era = ano / 400;
  const int anoDaEra = ano - era * 400;
  const int diaDoAno = (153 * (mes + (mes > 2 ? -3 : 9)) + 2) / 5 + dia - 1;
  const int diaDaEra = anoDaEra * 365 + anoDaEra / 4 - anoDaEra / 100 + diaDoAno;
  return uint32_t(int64_t(era * 146097 + diaDaEra - 719468) * 86400 + h * 3600 + m * 60 + s);
}

}  // namespace box
