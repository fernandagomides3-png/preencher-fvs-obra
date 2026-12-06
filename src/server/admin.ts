import { and, eq, max } from "drizzle-orm";
import type { DB } from "@/db";
import * as s from "@/db/schema";
import { RegraNegocioError } from "./fichas";

/** Cria uma torre com pavimentos e apartamentos numerados no padrão {pavimento}{NN} (ex.: 101, 1003). */
export async function criarTorre(
  db: DB,
  a: { obraId: number; nome: string; pavimentoInicial: number; pavimentos: number; apartamentosPorPavimento: number },
) {
  return db.transaction(async (tx) => {
    const [obra] = await tx.select().from(s.obras).where(eq(s.obras.id, a.obraId));
    if (!obra) throw new RegraNegocioError("Obra não encontrada.", 404);
    const [{ m }] = await tx.select({ m: max(s.torres.ordem) }).from(s.torres).where(eq(s.torres.obraId, obra.id));
    const [torre] = await tx
      .insert(s.torres)
      .values({ obraId: obra.id, nome: a.nome.trim(), ordem: (m ?? 0) + 1 })
      .onConflictDoNothing()
      .returning();
    if (!torre) throw new RegraNegocioError("Já existe uma torre com esse nome nesta obra.", 409);
    for (let p = a.pavimentoInicial; p < a.pavimentoInicial + a.pavimentos; p++) {
      const [pav] = await tx.insert(s.pavimentos).values({ torreId: torre.id, numero: p, nome: `${p}º Pavimento` }).returning();
      for (let i = 1; i <= a.apartamentosPorPavimento; i++) {
        await tx.insert(s.apartamentos).values({ pavimentoId: pav.id, numero: `${p}${String(i).padStart(2, "0")}` });
      }
    }
    return torre;
  });
}

export async function criarObra(db: DB, a: { codigo: string; nome: string; endereco?: string | null; servicoIds: number[] }) {
  return db.transaction(async (tx) => {
    const [obra] = await tx
      .insert(s.obras)
      .values({ codigo: a.codigo.trim(), nome: a.nome.trim(), endereco: a.endereco?.trim() || null })
      .onConflictDoNothing()
      .returning();
    if (!obra) throw new RegraNegocioError("Já existe uma obra com esse código.", 409);
    for (const id of a.servicoIds) await tx.insert(s.obraServicos).values({ obraId: obra.id, servicoId: id }).onConflictDoNothing();
    return obra;
  });
}

export async function criarApartamento(db: DB, a: { pavimentoId: number; numero: string }) {
  const [pav] = await db.select().from(s.pavimentos).where(eq(s.pavimentos.id, a.pavimentoId));
  if (!pav) throw new RegraNegocioError("Pavimento não encontrado.", 404);
  const [apt] = await db.insert(s.apartamentos).values({ pavimentoId: pav.id, numero: a.numero.trim() }).onConflictDoNothing().returning();
  if (!apt) throw new RegraNegocioError("Apartamento já existe neste pavimento.", 409);
  return apt;
}

export async function criarServico(db: DB, a: { codigo: string; descricao: string; sinonimos?: string; obraIds: number[] }) {
  return db.transaction(async (tx) => {
    const [sv] = await tx
      .insert(s.servicos)
      .values({ codigo: a.codigo.trim(), descricao: a.descricao.trim(), sinonimos: a.sinonimos?.trim() ?? "" })
      .onConflictDoNothing()
      .returning();
    if (!sv) throw new RegraNegocioError("Já existe um serviço com esse código.", 409);
    for (const o of a.obraIds) await tx.insert(s.obraServicos).values({ obraId: o, servicoId: sv.id }).onConflictDoNothing();
    return sv;
  });
}

export async function criarCriterio(
  db: DB,
  a: {
    servicoId: number;
    nome: string;
    tipo: string;
    metodologia: string;
    tolerancia: string;
    toleranciaMaxMm?: number | null;
    toleranciaComparavel?: boolean;
    requerMedicao?: boolean;
  },
) {
  const [sv] = await db.select().from(s.servicos).where(eq(s.servicos.id, a.servicoId));
  if (!sv) throw new RegraNegocioError("Serviço não encontrado.", 404);
  const [{ m }] = await db.select({ m: max(s.criterios.ordem) }).from(s.criterios).where(eq(s.criterios.servicoId, sv.id));
  const [c] = await db
    .insert(s.criterios)
    .values({
      servicoId: sv.id,
      ordem: (m ?? 0) + 1,
      nome: a.nome.trim(),
      tipo: a.tipo.trim(),
      metodologia: a.metodologia.trim(),
      tolerancia: a.tolerancia.trim(),
      toleranciaMaxMm: a.toleranciaMaxMm != null ? String(a.toleranciaMaxMm) : null,
      toleranciaComparavel: Boolean(a.toleranciaComparavel && a.toleranciaMaxMm != null),
      requerMedicao: Boolean(a.requerMedicao),
    })
    .returning();
  return c;
}

/**
 * Ativa/desativa critério. Critérios não são apagados para preservar fichas existentes;
 * a mudança só afeta fichas iniciadas depois dela.
 */
export async function alterarCriterio(db: DB, id: number, a: { ativo?: boolean; toleranciaComparavel?: boolean; notaValidacao?: string | null }) {
  const [c] = await db.select().from(s.criterios).where(eq(s.criterios.id, id));
  if (!c) throw new RegraNegocioError("Critério não encontrado.", 404);
  if (a.toleranciaComparavel && c.toleranciaMaxMm == null)
    throw new RegraNegocioError("Critério sem tolerância numérica cadastrada não pode ter comparação automática.");
  const [novo] = await db
    .update(s.criterios)
    .set({
      ...(a.ativo !== undefined ? { ativo: a.ativo } : {}),
      ...(a.toleranciaComparavel !== undefined ? { toleranciaComparavel: a.toleranciaComparavel } : {}),
      ...(a.notaValidacao !== undefined ? { notaValidacao: a.notaValidacao } : {}),
    })
    .where(and(eq(s.criterios.id, id)))
    .returning();
  return novo;
}
