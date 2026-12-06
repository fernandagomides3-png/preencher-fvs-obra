/**
 * Aplica as migrações e a carga inicial (obra piloto, serviços e critérios).
 * Uso: npm run db:setup   (usa DATABASE_URL/POSTGRES_URL, ou o banco local PGlite se ausente)
 * Idempotente: pode ser executado várias vezes sem duplicar dados.
 * Na Vercel roda automaticamente antes do build (script "vercel-build").
 */
import { count } from "drizzle-orm";
import { getDb, urlBanco } from "../src/db";
import * as s from "../src/db/schema";

async function main() {
  if (process.env.VERCEL && !urlBanco()) {
    console.error(
      "\n[db:setup] DATABASE_URL não está definida neste ambiente da Vercel.\n" +
        "Cadastre a URL do PostgreSQL em Project Settings → Environment Variables " +
        `(ambiente: ${process.env.VERCEL_ENV ?? "?"}) e faça um novo deploy.\n`,
    );
    process.exit(1);
  }
  process.env.AUTO_MIGRATE = "true";
  const db = await getDb();
  const [{ n: apts }] = await db.select({ n: count() }).from(s.apartamentos);
  const [{ n: servs }] = await db.select({ n: count() }).from(s.servicos);
  const [{ n: crits }] = await db.select({ n: count() }).from(s.criterios);
  console.log(`[db:setup] Banco pronto: ${apts} apartamentos, ${servs} serviços, ${crits} critérios.`);
  process.exit(0);
}

main().catch((e) => {
  console.error("[db:setup] Falha ao preparar o banco:", e);
  process.exit(1);
});
