// Talhio Box v0.1. Placa LilyGO T-A7670SA R2 com GPS (ESP32 + 4G + GPS + cartão).
//
// Quatro trabalhos em paralelo, para o envio pelo 4G (que pode levar um minuto) nunca parar a leitura do trator:
//   tarefaTrator  lê o CAN (ou o alternador) e soma motor ligado e litros
//   tarefaEscuta  grava a rede inteira no cartão, só quando pedida no box.cfg
//   tarefaAmostra a cada 10 s grava uma amostra na fila do cartão
//   loop          cuida do 4G e do GPS, que dividem o mesmo modem, e envia a fila
//
// A BOX NUNCA TRANSMITE NA REDE DO TRATOR. O chip fica em modo de escuta e, como ele pode transmitir num erro mesmo
// assim (erro documentado pela Espressif), o pino PINO_CAN_TX NÃO é ligado a nada: o TX do módulo CAN vai em 3,3 V.
#include <Arduino.h>
#include <SD.h>
#include <SPI.h>
#include <TinyGsmClient.h>
#include <driver/twai.h>
#include <vector>

#include <amostra.h>
#include <config.h>
#include <j1939.h>

#ifndef TINY_GSM_FORK_LIBRARY
#error "Use a TinyGSM da LilyGO (lewisxhe/TinyGSM): a oficial não tem o HTTPS do A7670"
#endif

static const char* VERSAO = "0.1.0";

// Pinos da placa (utilities.h da LilyGO para LILYGO_T_A7670).
constexpr int MODEM_TX = 26, MODEM_RX = 27, MODEM_DTR = 25, MODEM_LIGA = 4, MODEM_ENERGIA = 12, MODEM_RESET = 5;
constexpr int SD_MISO = 2, SD_MOSI = 15, SD_SCK = 14, SD_CS = 13;
// Pinos livres que usamos. O 34 só recebe.
constexpr int PINO_CAN_RX = 21;
constexpr int PINO_CAN_TX = 22;  // o driver exige um pino; deixar SOLTO
constexpr int PINO_ALTERNADOR = 34;

constexpr uint32_t AMOSTRA_MS = 10000;
constexpr int LINHAS_POR_ARQUIVO = 30;  // 5 minutos por envio
constexpr uint32_t DORMIR_DEPOIS_MS = 10 * 60 * 1000;
constexpr uint64_t SONO_US = 120ULL * 1000 * 1000;

HardwareSerial& SerialAT = Serial1;
TinyGsm modem(SerialAT);

box::Config config;
box::Trator trator;
box::Somador somador;
SemaphoreHandle_t travaTrator, travaSd;
QueueHandle_t filaEscuta = nullptr;

volatile uint32_t pulsos = 0;
volatile uint32_t ultimaAtividade = 0;  // último sinal de vida do trator
volatile uint32_t perdidosNaEscuta = 0;
double rpmAntigo = NAN;
bool motorAntigo = false;

struct Posicao {
  double lat = NAN, lng = NAN, kmh = NAN;
  uint32_t em = 0;
} posicao;
volatile uint32_t epocaDoInicio = 0;  // época em que millis() era zero; 0 = ainda sem hora

uint32_t arquivoAtual = 1, arquivoMaisAntigo = 1;
int linhasNoAtual = 0;

struct Trava {
  SemaphoreHandle_t s;
  explicit Trava(SemaphoreHandle_t s) : s(s) { xSemaphoreTake(s, portMAX_DELAY); }
  ~Trava() { xSemaphoreGive(s); }
};

struct QuadroBruto {
  uint32_t ms, id;
  uint8_t tamanho, dados[8];
  bool longo;
};

void IRAM_ATTR aoPulso() { pulsos = pulsos + 1; }

// ---------------------------------------------------------------- trator

bool abrirCan(bool meioMega) {
  twai_general_config_t geral = TWAI_GENERAL_CONFIG_DEFAULT((gpio_num_t)PINO_CAN_TX, (gpio_num_t)PINO_CAN_RX, TWAI_MODE_LISTEN_ONLY);
  geral.rx_queue_len = 256;
  geral.tx_queue_len = 0;
  twai_timing_config_t rapido = TWAI_TIMING_CONFIG_500KBITS(), normal = TWAI_TIMING_CONFIG_250KBITS();
  twai_filter_config_t tudo = TWAI_FILTER_CONFIG_ACCEPT_ALL();
  if (twai_driver_install(&geral, meioMega ? &rapido : &normal, &tudo) != ESP_OK) return false;
  return twai_start() == ESP_OK;
}

void fecharCan() {
  twai_stop();
  twai_driver_uninstall();
}

void somar(double rpm, double litrosPorHora) {
  somador.passo(rpm, litrosPorHora, millis());
}

void tarefaTrator(void*) {
  uint32_t ultimoPasso = millis();
  if (config.antigo) {
    for (;;) {
      vTaskDelay(pdMS_TO_TICKS(500));
      const uint32_t agora = millis();
      noInterrupts();
      const uint32_t n = pulsos;
      pulsos = 0;
      interrupts();
      Trava t(travaTrator);
      motorAntigo = n > 5;  // ruído solto não é motor ligado
      rpmAntigo = box::rpmDosPulsos(n, agora - ultimoPasso, config.pulsosPorVolta);
      ultimoPasso = agora;
      if (motorAntigo) ultimaAtividade = agora;
      somar(motorAntigo ? 1000 : 0, NAN);  // só conta o tempo; diesel não existe aqui
    }
  }

  bool meioMega = false;
  uint32_t aberto = millis();
  bool ouviu = false;
  abrirCan(meioMega);
  for (;;) {
    twai_message_t m;
    if (twai_receive(&m, pdMS_TO_TICKS(50)) == ESP_OK) {
      const uint32_t agora = millis();
      ouviu = true;
      ultimaAtividade = agora;
      if (filaEscuta) {
        QuadroBruto q{agora, m.identifier, m.data_length_code, {}, bool(m.extd)};
        memcpy(q.dados, m.data, 8);
        if (xQueueSend(filaEscuta, &q, 0) != pdTRUE) perdidosNaEscuta = perdidosNaEscuta + 1;
      }
      if (m.extd && !m.rtr) {
        Trava t(travaTrator);
        box::lerQuadro(trator, m.identifier, m.data, m.data_length_code, agora);
      }
    }
    const uint32_t agora = millis();
    if (agora - ultimoPasso >= 200) {
      ultimoPasso = agora;
      Trava t(travaTrator);
      somar(trator.rpm.ler(agora, 2000), trator.litrosPorHora.ler(agora, 2000));
    }
    // Nada nos 5 s depois de abrir: a rede está parada ou a velocidade é a outra. Alterna até ouvir.
    if (!ouviu && agora - aberto > 5000) {
      fecharCan();
      meioMega = !meioMega;
      abrirCan(meioMega);
      aberto = agora;
    }
  }
}

// ---------------------------------------------------------------- cartão

String nomeDoArquivo(uint32_t n) {
  char b[32];
  snprintf(b, sizeof b, "/fila/%08lu.jsonl", (unsigned long)n);
  return b;
}

/** Acha o começo e o fim da fila que ficou no cartão. Sempre abre um arquivo novo: o último pode estar cortado. */
void abrirFila() {
  SD.mkdir("/fila");
  SD.mkdir("/recusado");
  SD.mkdir("/escuta");
  uint32_t menor = UINT32_MAX, maior = 0;
  File dir = SD.open("/fila");
  for (File f = dir.openNextFile(); f; f = dir.openNextFile()) {
    const uint32_t n = strtoul(f.name(), nullptr, 10);
    if (n) {
      menor = min(menor, n);
      maior = max(maior, n);
    }
  }
  arquivoAtual = maior + 1;
  arquivoMaisAntigo = maior ? menor : arquivoAtual;
}

void gravar(const box::Amostra& a) {
  Trava t(travaSd);
  File f = SD.open(nomeDoArquivo(arquivoAtual), FILE_APPEND);
  if (!f) {
    Serial.println("[cartão] não consegui gravar");
    return;
  }
  f.println(box::linhaDe(a).c_str());
  f.close();
  if (++linhasNoAtual >= LINHAS_POR_ARQUIVO) {
    arquivoAtual++;
    linhasNoAtual = 0;
  }
}

/** Grava a rede do trator no formato do candump, que o programa ferramentas/ler-escuta e outros leitores abrem. */
void tarefaEscuta(void*) {
  char nome[32];
  int n = 1;
  {
    Trava t(travaSd);
    do snprintf(nome, sizeof nome, "/escuta/%04d.log", n++);
    while (SD.exists(nome));
  }
  Serial.printf("[escuta] gravando %s por %lu min\n", nome, (unsigned long)config.escutaMin);
  const uint32_t fim = millis() + config.escutaMin * 60000;
  String bloco;
  bloco.reserve(9000);
  while (int32_t(fim - millis()) > 0) {
    QuadroBruto q;
    const bool veio = xQueueReceive(filaEscuta, &q, pdMS_TO_TICKS(500)) == pdTRUE;
    if (veio) {
      char b[64];
      int p = snprintf(b, sizeof b, q.longo ? "(%lu.%03lu) can0 %08lX#" : "(%lu.%03lu) can0 %03lX#", (unsigned long)(q.ms / 1000), (unsigned long)(q.ms % 1000), (unsigned long)q.id);
      for (int i = 0; i < q.tamanho && i < 8; i++) p += snprintf(b + p, sizeof b - p, "%02X", q.dados[i]);
      bloco += b;
      bloco += '\n';
    }
    if (bloco.length() > 8000 || (!veio && bloco.length())) {
      Trava t(travaSd);
      File f = SD.open(nome, FILE_APPEND);
      if (f) {
        f.print(bloco);
        f.close();
      }
      bloco = "";
    }
  }
  QueueHandle_t fila = filaEscuta;
  filaEscuta = nullptr;
  vTaskDelay(pdMS_TO_TICKS(200));  // quem estava no meio de pôr um quadro termina
  vQueueDelete(fila);
  Serial.printf("[escuta] pronta. Quadros perdidos: %lu\n", (unsigned long)perdidosNaEscuta);
  vTaskDelete(nullptr);
}

// ---------------------------------------------------------------- amostra

void tarefaAmostra(void*) {
  std::vector<box::Amostra> semHora;  // guardadas com t = segundos desde que ligou, até o GPS dar a hora
  TickType_t vez = xTaskGetTickCount();
  for (;;) {
    vTaskDelayUntil(&vez, pdMS_TO_TICKS(AMOSTRA_MS));
    const uint32_t agora = millis();
    box::Amostra a;
    a.dur = AMOSTRA_MS / 1000;
    {
      Trava t(travaTrator);
      const auto total = somador.fechar();
      a.motorS = total.motorS;
      if (config.antigo) {
        a.rpm = motorAntigo ? rpmAntigo : 0;
      } else {
        a.litros = total.litros;
        a.rpm = trator.rpm.ler(agora);
        a.cargaPct = trator.cargaPct.ler(agora);
        a.tempC = trator.temperaturaC.ler(agora);
        a.tanquePct = trator.tanquePct.ler(agora);
        a.bateriaV = trator.bateriaV.ler(agora);
        a.engatePct = trator.engatePct.ler(agora);
        a.emTrabalho = trator.emTrabalho.ler(agora);
        a.tdfRpm = trator.tdfRpm.ler(agora);
        a.horimetroH = trator.horimetroH.ler(agora, AMOSTRA_MS);
        a.dieselTotalL = trator.dieselTotalL.ler(agora, AMOSTRA_MS);
      }
      if (agora - posicao.em < 8000) {
        a.lat = posicao.lat;
        a.lng = posicao.lng;
        a.kmh = posicao.kmh;
      }
    }
    const uint32_t inicio = epocaDoInicio;
    if (!inicio) {
      a.t = agora / 1000;
      if (semHora.size() >= 360) semHora.erase(semHora.begin());
      semHora.push_back(a);
      continue;
    }
    for (auto& velha : semHora) {
      velha.t += inicio;
      gravar(velha);
    }
    semHora.clear();
    a.t = inicio + agora / 1000;
    gravar(a);
    Serial.println(box::linhaDe(a).c_str());
  }
}

// ---------------------------------------------------------------- modem

void apertarLiga() {
  digitalWrite(MODEM_LIGA, LOW);
  delay(100);
  digitalWrite(MODEM_LIGA, HIGH);
  delay(100);
  digitalWrite(MODEM_LIGA, LOW);
}

void ligarModem() {
  pinMode(MODEM_ENERGIA, OUTPUT);
  digitalWrite(MODEM_ENERGIA, HIGH);
  pinMode(MODEM_RESET, OUTPUT);
  digitalWrite(MODEM_RESET, LOW);
  delay(100);
  digitalWrite(MODEM_RESET, HIGH);
  delay(2600);
  digitalWrite(MODEM_RESET, LOW);
  pinMode(MODEM_DTR, OUTPUT);
  digitalWrite(MODEM_DTR, LOW);
  pinMode(MODEM_LIGA, OUTPUT);
  apertarLiga();
  SerialAT.begin(115200, SERIAL_8N1, MODEM_RX, MODEM_TX);
  delay(3000);
  for (int i = 1; !modem.testAT(1000); i++)
    if (i % 30 == 0) apertarLiga();
  const String nome = modem.getModemName();
  Serial.printf("[modem] %s\n", nome.c_str());
  if (nome.startsWith("A7670SA-LAS")) Serial.println("[modem] ATENÇÃO: esta placa é a versão SEM GPS");
  for (int i = 0; i < 10 && !modem.enableGPS(); i++) delay(1000);
}

void lerGps() {
  uint8_t fixo = 0;
  float lat = 0, lng = 0, nos = 0, altitude = 0, precisao = 0;
  int vistos = 0, usados = 0, ano = 0, mes = 0, dia = 0, h = 0, m = 0, s = 0;
  if (!modem.getGPS(&fixo, &lat, &lng, &nos, &altitude, &vistos, &usados, &precisao, &ano, &mes, &dia, &h, &m, &s)) return;
  if (fixo < 2 || (lat == 0 && lng == 0) || ano < 2026) return;
  const uint32_t agora = millis();
  epocaDoInicio = box::epoca(ano, mes, dia, h, m, s) - agora / 1000;
  Trava t(travaTrator);
  posicao = {lat, lng, nos * 1.852, agora};
}

bool conectado = false;
bool conectar() {
  if (!modem.isNetworkConnected()) return conectado = false;
  if (!conectado) conectado = modem.setNetworkActive(config.apn.c_str());
  return conectado;
}

/** Manda o arquivo mais antigo da fila. Devolve se dá para seguir para o próximo. */
bool enviarUm() {
  const uint32_t n = arquivoMaisAntigo;
  if (n >= arquivoAtual) return false;
  const String nome = nomeDoArquivo(n);
  std::string conteudo;
  {
    Trava t(travaSd);
    File f = SD.open(nome);
    if (f) {
      conteudo.resize(f.size());
      f.read((uint8_t*)conteudo.data(), conteudo.size());
      f.close();
    }
  }
  const std::string corpo = box::corpoDoEnvio(conteudo, VERSAO);
  box::Destino destino = box::Destino::Apagar;  // nada que preste no arquivo
  if (!corpo.empty()) {
    if (!conectar()) return false;
    modem.https_begin();
    int http = -1;
    if (modem.https_set_url(config.url.c_str())) {
      modem.https_set_content_type("application/json");
      modem.https_add_header("x-box-chave", config.chave.c_str());
      http = modem.https_post(corpo.c_str(), corpo.size());
    }
    modem.https_end();
    Serial.printf("[envio] arquivo %lu, %u bytes: HTTP %d\n", (unsigned long)n, (unsigned)corpo.size(), http);
    destino = box::destinoPelaResposta(http);
    if (http < 0) conectado = false;
  }
  if (destino == box::Destino::Guardar) return false;
  Trava t(travaSd);
  if (destino == box::Destino::Separar) SD.rename(nome, "/recusado" + nome.substring(5));
  else SD.remove(nome);
  arquivoMaisAntigo = n + 1;
  return true;
}

// ---------------------------------------------------------------- sono

[[noreturn]] void dormir() {
  Serial.println("[sono] trator parado, dormindo");
  Serial.flush();
  esp_sleep_enable_timer_wakeup(SONO_US);
  esp_deep_sleep_start();
}

/** Acordou pelo relógio: o trator deu sinal em 3 s? Decide antes de ligar o modem, que é o que mais gasta. */
bool tratorAcordado() {
  if (config.antigo) {
    pulsos = 0;
    delay(3000);
    return pulsos > 30;
  }
  for (const bool meioMega : {false, true}) {
    abrirCan(meioMega);
    twai_message_t m;
    const bool ouviu = twai_receive(&m, pdMS_TO_TICKS(1500)) == ESP_OK;
    fecharCan();
    if (ouviu) return true;
  }
  return false;
}

// ----------------------------------------------------------------

void setup() {
  Serial.begin(115200);
  Serial.printf("Talhio Box %s\n", VERSAO);
  travaTrator = xSemaphoreCreateMutex();
  travaSd = xSemaphoreCreateMutex();

  SPI.begin(SD_SCK, SD_MISO, SD_MOSI, SD_CS);
  while (!SD.begin(SD_CS)) {
    Serial.println("[cartão] coloque o cartão de memória com o box.cfg");
    delay(3000);
  }
  if (File f = SD.open("/box.cfg")) config = box::lerConfig(f.readString().c_str());
  if (!config.valida()) Serial.println("[config] box.cfg sem chave: vou gravar no cartão, mas não enviar");

  if (config.antigo) {
    pinMode(PINO_ALTERNADOR, INPUT);
    attachInterrupt(digitalPinToInterrupt(PINO_ALTERNADOR), aoPulso, RISING);
  }
  if (esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_TIMER && !tratorAcordado()) dormir();

  abrirFila();
  ultimaAtividade = millis();
  if (config.escutaMin && !config.antigo && esp_sleep_get_wakeup_cause() != ESP_SLEEP_WAKEUP_TIMER) {
    filaEscuta = xQueueCreate(2000, sizeof(QuadroBruto));
    if (filaEscuta) xTaskCreatePinnedToCore(tarefaEscuta, "escuta", 6144, nullptr, 2, nullptr, 1);
  }
  xTaskCreatePinnedToCore(tarefaTrator, "trator", 4096, nullptr, 10, nullptr, 0);
  xTaskCreatePinnedToCore(tarefaAmostra, "amostra", 8192, nullptr, 5, nullptr, 1);
  ligarModem();
}

void loop() {
  static uint32_t ultimoGps = 0, ultimoEnvio = 0;
  const uint32_t agora = millis();
  if (agora - ultimoGps >= 2000) {
    ultimoGps = agora;
    lerGps();
  }
  // Com a fila andando, um arquivo atrás do outro (com um GPS no meio); sem sinal, uma tentativa por minuto.
  static bool seguir = false;
  if (config.valida() && (seguir || agora - ultimoEnvio >= 60000)) {
    ultimoEnvio = agora;
    seguir = enviarUm();
  }
  if (!filaEscuta && millis() - ultimaAtividade > DORMIR_DEPOIS_MS) {
    // O arquivo aberto fica no cartão e sai quando o trator ligar de novo.
    modem.poweroff();
    delay(3000);
    digitalWrite(MODEM_ENERGIA, LOW);
    dormir();
  }
  delay(20);
}
