-- O mapa passou a desenhar por onde a máquina andou também em talhão sem linha AB e sem largura de implemento
-- (26/11). Os dias já fechados não têm esse desenho: ficam marcados para a busca do passado reler (o mesmo sinal de
-- `incompletos`: `por_turno` nulo). Nada é apagado; cada dia vale como estava até a releitura dele chegar. Só os
-- últimos 45 dias, que é o que a John Deere ainda devolve.
UPDATE "uso_diario" SET "por_turno" = NULL WHERE "pontos" > 0 AND "dia" >= to_char(now() - interval '46 days', 'YYYY-MM-DD');
