import path from "node:path";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "./schema";
import { seedDatabase } from "./seed";

export type DB = NodePgDatabase<typeof schema>;

type State = { promise?: Promise<DB> };
const g = globalThis as unknown as { __fvsbotDb?: State };
const state: State = (g.__fvsbotDb ??= {});

const MIGRATIONS = path.join(process.cwd(), "drizzle");

/** URL do PostgreSQL. POSTGRES_URL é a variável criada pelas integrações de banco da Vercel. */
export function urlBanco(): string | undefined {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || undefined;
}

/**
 * URL sem pooling, preferida para migrações (criadas pelas integrações Neon/Supabase da Vercel).
 * Poolers em modo transação (PgBouncer) não são indicados para alterar o esquema.
 */
export function urlBancoDireta(): string | undefined {
  return process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || urlBanco();
}

/** Mostra só host e banco da URL (nunca usuário/senha), para mensagens de diagnóstico. */
export function descreverUrl(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname}${u.port ? ":" + u.port : ""}${u.pathname}`;
  } catch {
    return "(URL inválida)";
  }
}

/**
 * Configuração TLS. Os parâmetros sslmode/ssl da URL são removidos porque, no driver "pg", eles
 * substituem a configuração abaixo (e sslmode=require passa a exigir certificado verificável).
 * DATABASE_SSL: vazio/"true" = verifica o certificado (padrão); "no-verify" = TLS sem verificação;
 * "false" = sem TLS (só Postgres local). Exceção: Supabase usa certificado de CA própria, não
 * reconhecida pelo Node — com DATABASE_SSL vazio, usa TLS sem verificação para esses hosts.
 */
export function configConexao(url: string): { connectionString: string; ssl: undefined | { rejectUnauthorized: boolean } } {
  let connectionString = url;
  let host = "";
  try {
    const u = new URL(url);
    host = u.hostname;
    u.searchParams.delete("sslmode");
    u.searchParams.delete("ssl");
    connectionString = u.toString();
  } catch {
    /* URL em formato não padrão: usa como veio */
  }
  const modo = (process.env.DATABASE_SSL ?? "").trim().toLowerCase();
  if (modo === "false") return { connectionString, ssl: undefined };
  if (modo === "no-verify") return { connectionString, ssl: { rejectUnauthorized: false } };
  if (modo === "" && /\.supabase\.(co|com)$/.test(host)) return { connectionString, ssl: { rejectUnauthorized: false } };
  return { connectionString, ssl: { rejectUnauthorized: true } };
}

/**
 * Migração automática na primeira conexão. Na Vercel o padrão é NÃO migrar em tempo de execução,
 * porque o build ("vercel-build") já aplica as migrações; AUTO_MIGRATE=true força o contrário.
 */
function migrarAoConectar(): boolean {
  if (process.env.AUTO_MIGRATE === "true") return true;
  if (process.env.AUTO_MIGRATE === "false") return false;
  return !process.env.VERCEL;
}

/**
 * Conexão única com o banco.
 * - DATABASE_URL (ou POSTGRES_URL) definida -> PostgreSQL externo (produção).
 * - ausente -> PGlite (Postgres embutido) persistido em PGLITE_DIR (somente desenvolvimento local).
 *   Na Vercel isso é recusado: o disco das funções é temporário e os dados se perderiam.
 */
export function getDb(): Promise<DB> {
  state.promise ??= connect().catch((err) => {
    state.promise = undefined;
    throw err;
  });
  return state.promise;
}

async function connect(): Promise<DB> {
  const autoMigrate = migrarAoConectar();
  const url = urlBanco();
  if (url) {
    const { Pool } = await import("pg");
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const pool = new Pool({
      ...configConexao(url),
      max: Number(process.env.DATABASE_POOL_MAX) || 5,
      idleTimeoutMillis: 5_000,
      connectionTimeoutMillis: 15_000,
    });
    if (process.env.VERCEL) {
      // Fluid compute: fecha conexões ociosas antes de a instância ser suspensa.
      const { attachDatabasePool } = await import("@vercel/functions");
      attachDatabasePool(pool);
    }
    const db = drizzle({ client: pool, schema });
    if (autoMigrate) {
      const { migrate } = await import("drizzle-orm/node-postgres/migrator");
      // Cada migração roda em transação e a carga inicial é idempotente (restrições únicas).
      await migrate(db, { migrationsFolder: MIGRATIONS });
      await seedDatabase(db);
    }
    return db;
  }
  if (process.env.VERCEL) {
    throw new Error(
      "Banco de dados não configurado: defina DATABASE_URL (PostgreSQL externo) nas variáveis de ambiente da Vercel.",
    );
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const dir = process.env.PGLITE_DIR || path.join(process.cwd(), ".data", "pglite");
  const client = new PGlite(dir);
  const db = drizzle({ client, schema }) as unknown as DB;
  if (autoMigrate) {
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    await migrate(db as never, { migrationsFolder: MIGRATIONS });
    await seedDatabase(db);
  }
  return db;
}
