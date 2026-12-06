import path from "node:path";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "./schema";
import { seedDatabase } from "./seed";

export type DB = NodePgDatabase<typeof schema>;

type State = { promise?: Promise<DB> };
const g = globalThis as unknown as { __fvsbotDb?: State };
const state: State = (g.__fvsbotDb ??= {});

const MIGRATIONS = path.join(process.cwd(), "drizzle");

/** Chave fixa do bloqueio (pg_advisory_lock) que serializa migrações concorrentes. */
const LOCK_MIGRACAO = 4_827_301;

/** URL do PostgreSQL. POSTGRES_URL é a variável criada pelas integrações de banco da Vercel. */
export function urlBanco(): string | undefined {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || undefined;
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
      connectionString: url,
      max: Number(process.env.DATABASE_POOL_MAX) || 5,
      idleTimeoutMillis: 5_000,
      connectionTimeoutMillis: 10_000,
      // Padrão: TLS com verificação do certificado. "no-verify" só para provedores com
      // certificado próprio não reconhecido; "false" só para Postgres local sem TLS.
      ssl:
        process.env.DATABASE_SSL === "false"
          ? undefined
          : process.env.DATABASE_SSL === "no-verify"
            ? { rejectUnauthorized: false }
            : { rejectUnauthorized: true },
    });
    if (process.env.VERCEL) {
      // Fluid compute: fecha conexões ociosas antes de a instância ser suspensa.
      const { attachDatabasePool } = await import("@vercel/functions");
      attachDatabasePool(pool);
    }
    const db = drizzle({ client: pool, schema });
    if (autoMigrate) {
      const { migrate } = await import("drizzle-orm/node-postgres/migrator");
      // Instâncias iniciando ao mesmo tempo esperam umas às outras em vez de migrar em paralelo.
      const trava = await pool.connect();
      try {
        await trava.query("SELECT pg_advisory_lock($1)", [LOCK_MIGRACAO]);
        await migrate(db, { migrationsFolder: MIGRATIONS });
        await seedDatabase(db);
      } finally {
        await trava.query("SELECT pg_advisory_unlock($1)", [LOCK_MIGRACAO]).catch(() => {});
        trava.release();
      }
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
