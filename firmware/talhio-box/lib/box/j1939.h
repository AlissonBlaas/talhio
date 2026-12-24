// Leitura da rede do trator (J1939 e ISOBUS), sem nada da placa: o mesmo código roda na Box e no computador.
// Regra do projeto: dado que o trator não informou é NAN ("sem leitura"), nunca zero e nunca estimativa.
#pragma once
#include <cmath>
#include <cstdint>

namespace box {

/** O PGN de um identificador de 29 bits. Abaixo de 0xF000 o byte PS é o destino, e não faz parte do PGN. */
inline uint32_t pgnDe(uint32_t id) {
  const uint32_t pgn = (id >> 8) & 0x3FFFF;
  return ((pgn >> 8) & 0xFF) < 0xF0 ? (pgn & 0x3FF00) : pgn;
}
inline uint8_t origemDe(uint32_t id) { return id & 0xFF; }

// No J1939 o topo da faixa de cada campo quer dizer "erro" ou "não disponível" (0xFB..0xFF, 0xFB00..0xFFFF...).
inline float campo8(uint8_t v, float escala, float soma = 0) { return v > 0xFA ? NAN : v * escala + soma; }
inline float campo16(const uint8_t* d, float escala, float soma = 0) {
  const uint16_t v = d[0] | (uint16_t(d[1]) << 8);
  return v > 0xFAFF ? NAN : v * escala + soma;
}
inline double campo32(const uint8_t* d, double escala) {
  const uint32_t v = d[0] | (uint32_t(d[1]) << 8) | (uint32_t(d[2]) << 16) | (uint32_t(d[3]) << 24);
  return v > 0xFAFFFFFFu ? NAN : v * escala;
}

/** Um valor e quando ele chegou. Valor velho não é valor: depois de `validadeMs` volta a ser "sem leitura". */
struct Leitura {
  double valor = NAN;
  uint32_t em = 0;
  void por(double v, uint32_t agora) {
    valor = v;
    em = agora;
  }
  double ler(uint32_t agora, uint32_t validadeMs = 5000) const { return agora - em > validadeMs ? NAN : valor; }
};

/** O último estado conhecido do trator. */
struct Trator {
  Leitura rpm, litrosPorHora, cargaPct, temperaturaC, tanquePct, bateriaV, kmh;
  Leitura engatePct, emTrabalho, tdfRpm;
  /** Totais do motor. No J1939 costumam vir só a pedido, e a Box não pede nada: podem nunca chegar. */
  Leitura horimetroH, dieselTotalL;
  uint32_t quadros = 0;
};

/** Põe um quadro no estado do trator. Devolve se a Box conhece esse PGN. */
inline bool lerQuadro(Trator& t, uint32_t id, const uint8_t* d, uint8_t tamanho, uint32_t agora) {
  t.quadros++;
  if (tamanho < 8) return false;
  switch (pgnDe(id)) {
    case 61444:  // EEC1
      t.rpm.por(campo16(d + 3, 0.125f), agora);
      return true;
    case 61443:  // EEC2
      t.cargaPct.por(campo8(d[2], 1), agora);
      return true;
    case 65266:  // LFE
      t.litrosPorHora.por(campo16(d, 0.05f), agora);
      return true;
    case 65262:  // ET1
      t.temperaturaC.por(campo8(d[0], 1, -40), agora);
      return true;
    case 65276:  // DD
      t.tanquePct.por(campo8(d[1], 0.4f), agora);
      return true;
    case 65271:  // VEP1
      t.bateriaV.por(campo16(d + 4, 0.05f), agora);
      return true;
    case 65265:  // CCVS
      t.kmh.por(campo16(d + 1, 1 / 256.0f), agora);
      return true;
    case 65253:  // HOURS
      t.horimetroH.por(campo32(d, 0.05), agora);
      return true;
    case 65257:  // LFC
      t.dieselTotalL.por(campo32(d + 4, 0.5), agora);
      return true;
    // Rede do implemento. As posições dos dois abaixo ainda NÃO foram conferidas num trator (levantar e baixar o
    // implemento durante a escuta): até lá, servem para olhar, não para contar hectare.
    case 65093: {  // engate traseiro
      t.engatePct.por(campo8(d[0], 0.4f), agora);
      const uint8_t b = (d[1] >> 6) & 3;
      t.emTrabalho.por(b < 2 ? b : NAN, agora);
      return true;
    }
    case 65091:  // tomada de força traseira
      t.tdfRpm.por(campo16(d, 0.125f), agora);
      return true;
    default:
      return false;
  }
}

/**
 * Soma o que aconteceu entre duas amostras: tempo de motor ligado e litros (vazão x tempo). Chamar a cada poucas
 * centenas de ms. Buraco na leitura não é preenchido: se faltou vazão com o motor ligado, os litros da amostra
 * inteira ficam NAN, porque um total pela metade pareceria consumo baixo.
 */
class Somador {
 public:
  static constexpr float RPM_LIGADO = 300;

  void passo(double rpm, double litrosPorHora, uint32_t agora) {
    if (iniciado_) {
      const uint32_t dt = agora - antes_;
      if (dt <= 2000 && !std::isnan(rpm) && rpm >= RPM_LIGADO) {
        motorMs_ += dt;
        if (std::isnan(litrosPorHora)) faltou_ = true;
        else litros_ += litrosPorHora * dt / 3600000.0;
      }
    }
    iniciado_ = true;
    antes_ = agora;
    if (!std::isnan(rpm)) viuMotor_ = true;
  }

  struct Total {
    double motorS, litros;
  };
  /** O total desde a última chamada, e recomeça. */
  Total fechar() {
    const Total total{viuMotor_ ? motorMs_ / 1000.0 : NAN, !viuMotor_ || faltou_ ? NAN : litros_};
    motorMs_ = 0;
    litros_ = 0;
    faltou_ = viuMotor_ = false;
    return total;
  }

 private:
  uint32_t antes_ = 0, motorMs_ = 0;
  double litros_ = 0;
  bool iniciado_ = false, faltou_ = false, viuMotor_ = false;
};

/** Rotação do trator antigo: pulsos do terminal W do alternador. `pulsosPorVolta` vem da calibração. */
inline double rpmDosPulsos(uint32_t pulsos, uint32_t ms, double pulsosPorVolta) {
  if (ms == 0 || !(pulsosPorVolta > 0)) return NAN;
  return pulsos * 60000.0 / ms / pulsosPorVolta;
}

}  // namespace box
