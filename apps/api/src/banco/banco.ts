import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { migrate as migrarPg } from 'drizzle-orm/node-postgres/migrator';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migrarPglite } from 'drizzle-orm/pglite/migrator';
import pg from 'pg';
import * as schema from './schema.js';

/** Conexão com o banco, igual para Postgres de verdade e para o embutido. */
export type Banco = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface BancoAberto {
  db: Banco;
  fechar: () => Promise<void>;
  /** Uma consulta mínima (`select 1`): falha se o banco não responde. Para a conferência de prontidão. */
  responde: () => Promise<void>;
}

export interface OndeFicaOBanco {
  /** Postgres de verdade (produção). Tem prioridade. */
  url: string | null;
  /** Pasta do banco embutido (desenvolvimento). Nulo = só em memória (testes). */
  pasta: string | null;
}

const MIGRACOES = resolve('drizzle');

/**
 * Abre o banco e aplica as migrações pendentes.
 * - Com `DATABASE_URL`: Postgres de verdade.
 * - Sem ela: Postgres embutido (PGlite), gravado numa pasta local. Não precisa instalar nada.
 */
export async function abrirBanco(onde: OndeFicaOBanco): Promise<BancoAberto> {
  if (onde.url) {
    // Com prazo para conseguir uma conexão: sem ele (o padrão do `pg`), com o banco fora do ar ou todas as conexões
    // ocupadas, cada pedido ficava pendurado para sempre em vez de falhar. Conexão parada há 30 s é devolvida.
    const pool = new pg.Pool({ connectionString: onde.url, max: 10, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 30_000 });
    // Conexão PARADA que cai (banco reiniciou, rede) emite 'error' no pool; sem ouvinte, isso derruba o processo.
    pool.on('error', (erro) => console.error(`[Banco] conexão parada caiu: ${erro.message}`));
    const db = drizzlePg(pool, { schema });
    await migrarPg(db, { migrationsFolder: MIGRACOES });
    return { db, fechar: () => pool.end(), responde: async () => void (await pool.query('select 1')) };
  }
  if (onde.pasta) mkdirSync(onde.pasta, { recursive: true });
  const cliente = new PGlite(onde.pasta ?? undefined);
  const db = drizzlePglite(cliente, { schema });
  await migrarPglite(db, { migrationsFolder: MIGRACOES });
  return { db, fechar: () => cliente.close(), responde: async () => void (await cliente.query('select 1')) };
}
