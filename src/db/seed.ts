import { and, eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "./schema";
import { OBRA_PILOTO, SERVICOS } from "./seed-data";

type AnyDb = NodePgDatabase<typeof schema>;

/**
 * Carga inicial idempotente: cria a obra piloto (1 torre, 10 pavimentos, 3 apartamentos
 * por pavimento) e os serviços/critérios de referência, apenas se ainda não existirem.
 * Nunca sobrescreve dados já cadastrados (alterações feitas pelo administrador são preservadas).
 */
export async function seedDatabase(db: AnyDb): Promise<void> {
  await db.transaction(async (tx) => {
    // Serviços e critérios
    const servicoIds: number[] = [];
    for (const s of SERVICOS) {
      let [servico] = await tx.select().from(schema.servicos).where(eq(schema.servicos.codigo, s.codigo));
      if (!servico) {
        [servico] = await tx
          .insert(schema.servicos)
          .values({ codigo: s.codigo, descricao: s.descricao, sinonimos: s.sinonimos })
          .returning();
      }
      servicoIds.push(servico.id);
      for (const c of s.criterios) {
        const [existente] = await tx
          .select({ id: schema.criterios.id })
          .from(schema.criterios)
          .where(and(eq(schema.criterios.servicoId, servico.id), eq(schema.criterios.ordem, c.ordem)));
        if (!existente) {
          await tx.insert(schema.criterios).values({
            servicoId: servico.id,
            ordem: c.ordem,
            nome: c.nome,
            tipo: c.tipo,
            metodologia: c.metodologia,
            tolerancia: c.tolerancia,
            toleranciaMaxMm: c.toleranciaMaxMm != null ? String(c.toleranciaMaxMm) : null,
            toleranciaComparavel: c.toleranciaComparavel ?? false,
            requerMedicao: c.requerMedicao ?? false,
            notaValidacao: c.notaValidacao ?? null,
          });
        }
      }
    }

    // Obra piloto
    let [obra] = await tx.select().from(schema.obras).where(eq(schema.obras.codigo, OBRA_PILOTO.codigo));
    if (obra) return;
    [obra] = await tx.insert(schema.obras).values({ codigo: OBRA_PILOTO.codigo, nome: OBRA_PILOTO.nome }).returning();
    for (const servicoId of servicoIds) {
      await tx.insert(schema.obraServicos).values({ obraId: obra.id, servicoId }).onConflictDoNothing();
    }
    const [torre] = await tx
      .insert(schema.torres)
      .values({ obraId: obra.id, nome: OBRA_PILOTO.torre, ordem: 1 })
      .returning();
    for (let p = 1; p <= OBRA_PILOTO.pavimentos; p++) {
      const [pav] = await tx
        .insert(schema.pavimentos)
        .values({ torreId: torre.id, numero: p, nome: `${p}º Pavimento` })
        .returning();
      for (let a = 1; a <= OBRA_PILOTO.apartamentosPorPavimento; a++) {
        await tx.insert(schema.apartamentos).values({ pavimentoId: pav.id, numero: `${p}${String(a).padStart(2, "0")}` });
      }
    }
  });
}
