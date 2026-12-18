# Resposta a incidentes de segurança

Plano curto para quando algo sair do controle: vazamento, acesso indevido, chave exposta, servidor invadido ou
perda de dados. Vale para a API (`api.talhio.com.br`), o banco, o painel, o site, as contas da AWS e da John Deere e o
WhatsApp da fazenda. Escrito em 14/12/2026 para o contrato de licença de API da John Deere (cláusula 9).

Responsável: Alisson (dono do Talhio). Contato do Talhio: suporte@talhio.com.br.

## O que conta como incidente

- Alguém de fora leu, mudou ou apagou dados de uma fazenda, ou uma fazenda viu dados de outra.
- Vazou um segredo: `~/talhio-api.env` ou o segredo `talhio/api-env`, chave da AWS, `JWT_SECRET`,
  `DEERE_CLIENT_SECRET`, `DEERE_CRIPTO_CHAVE`, `WHATSAPP_CRIPTO_CHAVE`, `ANTHROPIC_API_KEY`, a chave SSH
  `talhio-key.pem` ou uma cópia do banco.
- Os tokens de acesso John Deere de alguma fazenda podem ter sido usados por quem não devia.
- O servidor, o banco ou um bucket do S3 ficou acessível de fora sem querer.
- Perda de dados que as cópias de segurança não cobrem.

Na dúvida, trate como incidente e siga os passos. Fechar um alarme falso custa pouco.

## Os passos

### 1. Conter (na primeira hora)

- Anote a hora em que soube e o que viu. Tudo o que for feito daqui em diante vai num registro com data e hora
  (um arquivo de texto basta).
- Corte o acesso que está sendo usado:
  - chave da AWS vazada: desativar a chave no IAM (`aws iam update-access-key --status Inactive`);
  - chave SSH: tirar a chave pública de `~/.ssh/authorized_keys` na EC2 e fechar a porta 22 no security group;
  - `JWT_SECRET`: trocar no segredo e rodar `./infra/aplicar-segredos.sh` (todos saem do app e entram de novo);
  - conta de uma pessoa: remover em Pessoas da fazenda (corta os tokens na hora);
  - servidor comprometido: parar o container `talhio-api` (`docker stop talhio-api`). O app fica fora do ar, mas
    o dado para de sair.
- Não apague nada que sirva de prova (logs, arquivos estranhos, a imagem do container). Copie antes:
  `docker logs talhio-api > ~/incidente-<data>-api.log`, o mesmo para `talhio-caddy`, e um `pg_dump`.

### 2. Avisar a John Deere (em até 24 horas)

Se o incidente pode ter tocado dados vindos da John Deere ou o acesso às contas John Deere das fazendas (tokens,
`DEERE_CLIENT_SECRET`, `DEERE_CRIPTO_CHAVE`, o banco inteiro ou o servidor), mande um e-mail para
**apidevsupport@johndeere.com** em até 24 horas depois de saber, mesmo sem ter todas as respostas. Cite o
chamado de produção 4734914 e o nome do aplicativo. Modelo:

> Assunto: Talhio, incidente de segurança, [data]
>
> Em [data e hora] identificamos [o que aconteceu]. Dados possivelmente afetados: [quais, de quantas organizações].
> Já fizemos: [contenção]. Próximos passos: [o que falta]. Contato: suporte@talhio.com.br.

Mande uma atualização quando a investigação terminar.

### 3. Trocar o que pode ter vazado

- Revogar o acesso John Deere: trocar o `DEERE_CLIENT_SECRET` no portal developer.deere.com (pedir ajuda ao
  apidevsupport se preciso) e, se os tokens das fazendas podem ter vazado, desconectar cada fazenda e pedir que
  conecte de novo.
- Trocar as chaves que estavam no mesmo lugar do que vazou (`talhio/api-env` inteiro, se o servidor foi invadido).
  Trocar `DEERE_CRIPTO_CHAVE` ou `WHATSAPP_CRIPTO_CHAVE` exige reconectar John Deere e WhatsApp, porque o que está
  cifrado com a chave antiga deixa de abrir.
- WhatsApp: desconectar o aparelho no próprio WhatsApp da fazenda (Aparelhos conectados) e conectar de novo.
- Servidor invadido: subir uma EC2 nova a partir do código e da última cópia boa do banco, em vez de limpar a antiga.

### 4. Avisar as fazendas e a ANPD

- Avisar o dono de cada fazenda afetada: o que aconteceu, que dados, o que já foi feito e o que ele precisa fazer.
- Se o incidente puder trazer risco ou dano relevante às pessoas, comunicar a ANPD e as pessoas afetadas em até
  3 dias úteis (LGPD, art. 48, e Resolução CD/ANPD nº 15/2024), pelo site da ANPD.

### 5. Fechar

- Escrever em `docs/incidentes/AAAA-MM-DD.md`: o que aconteceu, a linha do tempo, que dados, quem foi avisado e
  quando, a causa e o que muda para não repetir.
- Corrigir a causa no código ou na infraestrutura e registrar no `CLAUDE.md`.

## Onde olhar

- Log da API: `docker logs talhio-api` na EC2 (linhas `[Pedido]`, `[Deere]`, `[Assistente]`). Os logs giram em 3
  arquivos de 20 MB e somem quando o container é trocado na publicação: copie antes de publicar de novo.
- Histórico de ações na conta AWS: CloudTrail, "Event history" (90 dias).
- Cópias do banco: `/srv/talhio-backups` na EC2 (7 dias) e `s3://talhio-backups-167610984472/diario/` (30 dias).
- Contas que acessam o Talhio: tabela `usuarios`; sessões abertas: tabela `sessoes`.

## Contatos

| Quem | Como |
| --- | --- |
| John Deere (suporte de API) | apidevsupport@johndeere.com, chamado 4734914 |
| ANPD | www.gov.br/anpd |
| AWS | console da AWS, Support Center |
| Fazendas | o dono de cada fazenda (tabela `usuarios`, `dono = true`) |
