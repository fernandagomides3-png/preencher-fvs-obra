import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb, urlBanco } from "@/db";
import { iaConfigurada } from "@/server/ia";
import { transcricaoConfigurada } from "@/server/transcricao";

/** Verificação de saúde para a plataforma de hospedagem. Não expõe segredos. */
export async function GET() {
  let banco = false;
  let erroBanco: string | undefined;
  try {
    const db = await getDb();
    // Consulta uma tabela da aplicação: falha também se as migrações não foram aplicadas.
    await db.execute(sql`select 1 from obras limit 1`);
    banco = true;
  } catch (err) {
    console.error("[saude] banco indisponível:", err);
    erroBanco = urlBanco()
      ? "Falha ao acessar o banco ou tabelas ausentes (rode as migrações: npm run db:setup)."
      : process.env.VERCEL
        ? "DATABASE_URL não configurada."
        : "Falha no banco local.";
  }
  return NextResponse.json(
    {
      banco,
      bancoExterno: Boolean(urlBanco()),
      ia: iaConfigurada(),
      transcricao: transcricaoConfigurada(),
      ...(erroBanco ? { erroBanco } : {}),
    },
    { status: banco ? 200 : 503 },
  );
}
