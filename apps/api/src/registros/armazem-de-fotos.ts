import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

export const ARMAZEM_DE_FOTOS = Symbol('ARMAZEM_DE_FOTOS');

/**
 * Onde as fotos dos registros de campo ficam. NÃO é o banco (decisão do Alisson: o banco não pode inchar): no banco
 * fica só a chave da foto. A chave é sempre `<orgId>/<registroId>.jpg`, montada pelo service, nunca vinda de fora.
 */
export interface ArmazemDeFotos {
  /** Falso = este servidor não tem onde guardar: o aplicativo não oferece a foto. */
  readonly disponivel: boolean;
  guardar(chave: string, bytes: Uint8Array): Promise<void>;
  /** Nulo = não existe (apagada, ou o armazém foi trocado). */
  ler(chave: string): Promise<Uint8Array | null>;
  apagar(chave: string): Promise<void>;
}

/**
 * Bucket S3 (produção). Com `chave`, usa só ela (a chave do usuário `talhio-fotos`, que só enxerga este bucket; a EC2
 * da API não tem papel do IAM). Sem ela, as credenciais do ambiente, como em qualquer SDK da AWS.
 */
export class ArmazemS3 implements ArmazemDeFotos {
  readonly disponivel = true;
  private readonly s3: S3Client;
  constructor(
    private readonly bucket: string,
    regiao: string,
    chave?: { accessKeyId: string; secretAccessKey: string },
  ) {
    this.s3 = new S3Client({ region: regiao, ...(chave ? { credentials: chave } : {}) });
  }

  async guardar(chave: string, bytes: Uint8Array): Promise<void> {
    await this.s3.send(new PutObjectCommand({ Bucket: this.bucket, Key: chave, Body: bytes, ContentType: 'image/jpeg' }));
  }

  async ler(chave: string): Promise<Uint8Array | null> {
    try {
      const resposta = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: chave }));
      return resposta.Body ? await resposta.Body.transformToByteArray() : null;
    } catch (erro) {
      if ((erro as { name?: string }).name === 'NoSuchKey') return null;
      throw erro;
    }
  }

  async apagar(chave: string): Promise<void> {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: chave }));
  }
}

/** Pasta no disco: só para desenvolvimento (em produção o disco do contêiner some a cada publicação). */
export class ArmazemEmPasta implements ArmazemDeFotos {
  readonly disponivel = true;
  constructor(private readonly pasta: string) {}

  async guardar(chave: string, bytes: Uint8Array): Promise<void> {
    const caminho = join(this.pasta, chave);
    await mkdir(dirname(caminho), { recursive: true });
    await writeFile(caminho, bytes);
  }

  async ler(chave: string): Promise<Uint8Array | null> {
    return readFile(join(this.pasta, chave)).catch(() => null);
  }

  async apagar(chave: string): Promise<void> {
    await rm(join(this.pasta, chave), { force: true });
  }
}

/** Na memória: testes. */
export class ArmazemEmMemoria implements ArmazemDeFotos {
  readonly disponivel = true;
  readonly fotos = new Map<string, Uint8Array>();
  async guardar(chave: string, bytes: Uint8Array): Promise<void> {
    this.fotos.set(chave, bytes);
  }
  async ler(chave: string): Promise<Uint8Array | null> {
    return this.fotos.get(chave) ?? null;
  }
  async apagar(chave: string): Promise<void> {
    this.fotos.delete(chave);
  }
}

/** Produção sem bucket configurado: registro continua funcionando, só sem foto. */
export class SemArmazem implements ArmazemDeFotos {
  readonly disponivel = false;
  async guardar(): Promise<void> {
    throw new Error('Sem armazém de fotos');
  }
  async ler(): Promise<Uint8Array | null> {
    return null;
  }
  async apagar(): Promise<void> {}
}

/**
 * `FOTOS_BUCKET` (e `FOTOS_REGIAO`, padrão sa-east-1; `FOTOS_CHAVE_ID` + `FOTOS_CHAVE_SEGREDO`) = S3. Quem cria tudo isso é
 * `infra/ligar-fotos.sh`. Sem ele: em produção não há foto; fora de produção, a
 * pasta `.dados/fotos` da API (fora do Git, ao lado do banco embutido).
 */
export function criarArmazemDeFotos(env: NodeJS.ProcessEnv = process.env): ArmazemDeFotos {
  const bucket = env.FOTOS_BUCKET?.trim();
  const id = env.FOTOS_CHAVE_ID?.trim();
  const segredo = env.FOTOS_CHAVE_SEGREDO?.trim();
  if (bucket) return new ArmazemS3(bucket, env.FOTOS_REGIAO?.trim() || env.AWS_REGION?.trim() || 'sa-east-1', id && segredo ? { accessKeyId: id, secretAccessKey: segredo } : undefined);
  if (env.NODE_ENV === 'production') return new SemArmazem();
  return new ArmazemEmPasta(join(process.cwd(), '.dados', 'fotos'));
}
