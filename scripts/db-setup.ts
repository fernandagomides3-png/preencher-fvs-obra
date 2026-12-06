/**
 * Aplica as migrações e a carga inicial (obra piloto, serviços e critérios).
 * Uso: npm run db:setup   (usa DATABASE_URL/POSTGRES_URL, ou o banco local PGlite se ausente)
 * Idempotente: pode ser executado várias vezes sem duplicar dados.
 * Na Vercel roda automaticamente antes do build (script "vercel-build").
 */
import { count } from "drizzle-orm";
import { descreverUrl, getDb, urlBanco, urlBancoDireta } from "../src/db";
import * as s from "../src/db/schema";

const P = "[db:setup]";

/** Traduz os erros de conexão mais comuns em instruções objetivas. */
function diagnostico(err: unknown): string {
  // O Drizzle embrulha o erro do driver (DrizzleQueryError): usa o mais interno.
  let e = err as { code?: string; message?: string; cause?: unknown };
  while (e && !e.code && e.cause) e = e.cause as typeof e;
  const code = e?.code ?? "";
  const msg = e?.message ?? String(err);
  if (/does not support SSL/i.test(msg))
    return "O servidor do banco não aceita TLS. Se for um Postgres local, defina DATABASE_SSL=false.";
  if (["ENOTFOUND", "EAI_AGAIN"].includes(code))
    return "Endereço do banco não encontrado. Confira se a DATABASE_URL foi copiada inteira e sem espaços.";
  if (["ECONNREFUSED", "ETIMEDOUT", "ECONNRESET"].includes(code) || /timeout/i.test(msg))
    return "Não foi possível conectar ao banco. Verifique se ele está ativo e aceita conexões externas.";
  if (code === "28P01" || code === "28000")
    return "Usuário ou senha do banco recusados. Copie novamente a URL de conexão no painel do provedor.";
  if (code === "3D000") return "O banco de dados indicado na URL não existe.";
  if (code === "42501") return "O usuário do banco não tem permissão para criar tabelas.";
  if (/certificate|self[- ]signed|UNABLE_TO_VERIFY/i.test(code + " " + msg))
    return "Certificado TLS do banco não reconhecido. Defina DATABASE_SSL=no-verify nas variáveis de ambiente e faça redeploy.";
  if (/password must be a string|SASL/i.test(msg))
    return "A URL do banco está sem senha ou em formato inválido. Copie novamente a URL completa.";
  return "Falha inesperada ao preparar o banco (detalhes acima).";
}

async function main() {
  if (process.env.VERCEL && !urlBanco()) {
    console.warn(
      `\n${P} AVISO: nenhum banco configurado neste ambiente da Vercel (${process.env.VERCEL_ENV ?? "?"}).\n` +
        `${P} O site será publicado, mas só funcionará depois que você criar o banco (aba Storage → Neon)\n` +
        `${P} ou cadastrar DATABASE_URL em Settings → Environment Variables, e fizer um novo deploy.\n`,
    );
    process.exit(0);
  }

  // Migrações pela conexão direta (sem pooler), quando o provedor fornece uma.
  const direta = urlBancoDireta();
  if (direta) {
    process.env.DATABASE_URL = direta;
    console.log(`${P} Conectando a ${descreverUrl(direta)}...`);
  }
  process.env.AUTO_MIGRATE = "true";

  try {
    const db = await getDb();
    const [{ n: apts }] = await db.select({ n: count() }).from(s.apartamentos);
    const [{ n: servs }] = await db.select({ n: count() }).from(s.servicos);
    const [{ n: crits }] = await db.select({ n: count() }).from(s.criterios);
    console.log(`${P} Banco pronto: ${apts} apartamentos, ${servs} serviços, ${crits} critérios.`);
    process.exit(0);
  } catch (err) {
    console.error(`${P} Erro:`, err);
    console.error(`\n${P} ${diagnostico(err)}\n`);
    process.exit(1);
  }
}

void main();
