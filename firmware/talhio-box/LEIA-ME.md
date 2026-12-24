# Talhio Box

Aparelho nosso, ligado direto na tomada de 9 pinos do trator, com GPS, 4G e cartão de memória próprios. Lê o trator,
guarda no cartão e manda para o Talhio. Não usa o monitor nem a conta da John Deere.

**A Box só escuta.** Ela nunca transmite na rede do trator: o chip fica em modo de escuta e o fio de transmissão não
existe (ver "Ligação"). Não ligue esse fio.

Estado (24/12/2026): versão 0.1.0, para 1 unidade de teste. As contas e o envio foram testados no computador com dados
simulados. **Nada foi testado numa placa nem num trator.**

## Peças

- LilyGO **T-A7670SA R2 com GPS** (a versão "SA-LAS" sem GPS não serve). Traz ESP32, 4G e cartão.
- Módulo CAN **SN65HVD230** (3,3 V). Se tiver resistor de 120 Ω, retire: a rede do trator já tem os dela.
- Conector de 9 pinos J1939 (Deutsch HD10-9) macho para cabo, com terminais.
- Conversor 9–36 V para 5 V, 3 A; fusível de 2 A; diodo TVS SMBJ33A na entrada.
- Cartão micro SD de até 32 GB (FAT32) e chip de dados.
- Só para trator antigo: optoacoplador PC817, resistor de 4,7 kΩ (1/2 W), resistor de 10 kΩ e diodo 1N4148.

## Ligação

| Tomada de 9 pinos | Vai para |
|---|---|
| A (negativo) | GND do conversor, da placa e do módulo CAN |
| B (positivo da bateria) | fusível de 2 A, TVS e entrada do conversor |
| C (CAN alto) | CANH do módulo |
| D (CAN baixo) | CANL do módulo |

| Módulo CAN | Placa |
|---|---|
| 3V3 e GND | 3V3 e GND |
| RX (às vezes "CRX") | GPIO 21 |
| **TX (às vezes "CTX")** | **3V3. Nunca num pino da placa.** O GPIO 22 fica solto. |

Confira os pinos com o multímetro antes de ligar a placa: A e B dão 12 V, e C e D ficam perto de 2,5 V contra o A com
a chave ligada. Muitos tratores levam uma segunda rede nos pinos H e J (a do implemento): se a escuta em C e D não
mostrar o levante, troque C e D por H e J e escute de novo.

**Trator antigo, sem tomada:** 12 V de um fusível que só tem energia com a chave ligada, e o fio **W** do alternador
assim: W, resistor de 4,7 kΩ, entrada do PC817, negativo do trator, com o 1N4148 invertido em paralelo na entrada. Do
outro lado, o coletor vai no GPIO 34 com o resistor de 10 kΩ para o 3V3, e o emissor no GND.

## Preparar

1. `./testar.sh` testa as contas no computador e monta o leitor da escuta.
2. Instale o PlatformIO (`pip install platformio`) e, nesta pasta, `pio run -t upload` com a placa na USB. `pio device
   monitor` mostra o que ela está fazendo.
3. Cadastre a Box no Talhio, como administrador. A chave aparece **uma vez só**:

   ```bash
   curl -X POST https://api.talhio.com.br/v1/box -H "authorization: Bearer $TOKEN" \
     -H 'content-type: application/json' -d '{"nome":"Box de teste","maquinaId":null}'
   ```

4. Copie `box.cfg.exemplo` para o cartão com o nome `box.cfg` e preencha a chave e o APN do chip. Esse arquivo é
   segredo: não vai para o Git.

## Primeira ida ao trator

Com `escuta_min=30`, a Box grava tudo que passa na rede em `/escuta/0001.log` enquanto já trabalha. Nesses 30 minutos:

1. Chave ligada com o motor desligado por 1 minuto.
2. Motor em marcha lenta por 5 minutos e em rotação de trabalho por 5. Anote a rotação e o L/h do painel.
3. Levante e abaixe o implemento 5 vezes, anotando a hora. Ligue e desligue a tomada de força.
4. Ande um talhão.

No computador, `./saida/ler-escuta 0001.log` mostra as mensagens que existem naquele trator e os valores lidos. Compare
com o anotado. Só depois disso os números valem. Passe `escuta_min` para 0.

## O que sai de cada trator

- **Com tomada de 9 pinos:** posição, velocidade, rotação, motor ligado, litros, carga, temperatura, tanque e bateria,
  quando o trator informa. Levante e tomada de força dependem da rede do implemento, e a posição deles na mensagem
  **não foi confirmada**: é para isso que servem os passos 3 e 4.
- **Horímetro e diesel total:** muitos motores só respondem isso a quem pergunta, e a Box não pergunta. Podem não vir.
- **Trator antigo:** posição, velocidade e motor ligado. A rotação só depois de calibrar. **Sem diesel.**

O que o trator não informa fica vazio, nunca zero nem estimado.

### Calibrar o alternador

Com `pulsos_por_volta=0`, a Box conta motor ligado e não a rotação. Para ter a rotação, ponha
`pulsos_por_volta=10`, deixe o motor numa rotação conhecida (o painel ou um tacômetro) e faça:
`valor certo = 10 x rotação que a Box mostrou / rotação de verdade`.

## Como ela se comporta

- Uma amostra a cada 10 s, em arquivos de 5 minutos em `/fila`. Sem sinal, a fila espera no cartão. O arquivo só sai
  depois que a API confirma; reenviar não duplica.
- Arquivo que a API recusa por formato vai para `/recusado`, para não travar a fila.
- 10 minutos sem sinal do trator: dorme, e acorda a cada 2 minutos por alguns segundos para ver se ele ligou.
- Limite conhecido: o HTTPS do próprio modem cifra, mas **não confere o certificado do servidor**. Serve para o teste;
  antes de vender, precisa conferir.
