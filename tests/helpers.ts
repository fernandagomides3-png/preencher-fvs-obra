import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { and, eq } from "drizzle-orm";
import * as schema from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import type { DB } from "@/db";
import type { Identificacao, Interpretacao, Interpretador } from "@/server/ia";

/** Banco PostgreSQL em memória (PGlite) com migrações e carga inicial reais. */
export async function criarBancoTeste(): Promise<DB> {
  const client = new PGlite();
  const db = drizzle({ client, schema });
  await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  await seedDatabase(db as unknown as DB);
  return db as unknown as DB;
}

export async function idApartamento(db: DB, numero: string) {
  const [a] = await db.select().from(schema.apartamentos).where(eq(schema.apartamentos.numero, numero));
  return a.id;
}

export async function idServico(db: DB, codigo: string) {
  const [s] = await db.select().from(schema.servicos).where(eq(schema.servicos.codigo, codigo));
  return s.id;
}

export async function idCriterio(db: DB, codigoServico: string, ordem: number) {
  const sid = await idServico(db, codigoServico);
  const [c] = await db
    .select()
    .from(schema.criterios)
    .where(and(eq(schema.criterios.servicoId, sid), eq(schema.criterios.ordem, ordem)));
  return c.id;
}

/**
 * Interpretador roteirizado para TESTES das regras do backend.
 * Não é usado pela aplicação: em execução real o chat usa o ClaudeInterpretador.
 */
export class InterpretadorRoteirizado implements Interpretador {
  identificacoes: Identificacao[] = [];
  interpretacoes: Interpretacao[] = [];
  chamadasInterpretar: { mensagem: string; ultimosPerguntados: number[] }[] = [];

  async identificar(): Promise<Identificacao> {
    const r = this.identificacoes.shift();
    if (!r) throw new Error("identificação não roteirizada");
    return r;
  }
  async interpretar(e: { mensagem: string; ultimosPerguntados: number[] }): Promise<Interpretacao> {
    this.chamadasInterpretar.push({ mensagem: e.mensagem, ultimosPerguntados: e.ultimosPerguntados });
    const r = this.interpretacoes.shift();
    if (!r) throw new Error("interpretação não roteirizada");
    return r;
  }
}

export function interp(parcial: Partial<Interpretacao>): Interpretacao {
  return {
    atualizacoes: [],
    esclarecimentos: [],
    duvidas_transcricao: [],
    proxima_pergunta: null,
    resposta_livre: null,
    pedido_encerramento: false,
    ...parcial,
  };
}
