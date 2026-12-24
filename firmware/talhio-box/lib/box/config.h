// O arquivo box.cfg do cartão de memória: `nome=valor` por linha, `#` começa comentário.
#pragma once
#include <cstdlib>
#include <string>

namespace box {

struct Config {
  std::string chave;  // a chave da Box, mostrada uma vez ao cadastrar
  std::string url = "https://api.talhio.com.br/v1/box/leituras";
  std::string apn;
  bool antigo = false;          // true = trator sem eletrônica: alternador e chave no lugar do CAN
  double pulsosPorVolta = 0;    // calibração do alternador; 0 = sem rotação
  uint32_t escutaMin = 0;       // minutos gravando a rede inteira do trator no cartão ao ligar
  bool valida() const { return chave.size() >= 20; }
};

inline std::string aparar(const std::string& s) {
  const char* br = " \t\r\n";
  const size_t a = s.find_first_not_of(br);
  return a == std::string::npos ? "" : s.substr(a, s.find_last_not_of(br) - a + 1);
}

inline Config lerConfig(const std::string& texto) {
  Config c;
  size_t i = 0;
  while (i < texto.size()) {
    size_t fim = texto.find('\n', i);
    if (fim == std::string::npos) fim = texto.size();
    const std::string linha = aparar(texto.substr(i, fim - i));
    i = fim + 1;
    const size_t igual = linha.find('=');
    if (linha.empty() || linha[0] == '#' || igual == std::string::npos) continue;
    const std::string nome = aparar(linha.substr(0, igual)), valor = aparar(linha.substr(igual + 1));
    if (nome == "chave") c.chave = valor;
    else if (nome == "url") c.url = valor;
    else if (nome == "apn") c.apn = valor;
    else if (nome == "trator") c.antigo = valor == "antigo";
    else if (nome == "pulsos_por_volta") c.pulsosPorVolta = std::atof(valor.c_str());
    else if (nome == "escuta_min") c.escutaMin = std::strtoul(valor.c_str(), nullptr, 10);
  }
  return c;
}

}  // namespace box
