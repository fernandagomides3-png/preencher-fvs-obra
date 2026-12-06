import { eq } from "drizzle-orm";
import type { DB } from "@/db";
import * as s from "@/db/schema";
import { temReprovacao } from "@/lib/dominio";
import { RegraNegocioError } from "./fichas";
import { agrupar, carregarUnidades, distribuicaoPorCriterio, distribuicaoPorTom, indicadores, type Filtros, type Unidade } from "./painel";

export const NIVEIS = ["obra", "torre", "pavimento", "apartamento", "servico"] as const;
export type Nivel = (typeof NIVEIS)[number];

export const NIVEL_LABEL: Record<Nivel, string> = {
  obra: "Obra completa",
  torre: "Torre",
  pavimento: "Pavimento",
  apartamento: "Apartamento",
  servico: "Serviço",
};

async function titulo(db: DB, nivel: Nivel, id: number): Promise<string> {
  if (nivel === "obra") {
    const [o] = await db.select().from(s.obras).where(eq(s.obras.id, id));
    if (!o) throw new RegraNegocioError("Obra não encontrada.", 404);
    return o.nome;
  }
  if (nivel === "torre") {
    const [t] = await db.select().from(s.torres).where(eq(s.torres.id, id));
    if (!t) throw new RegraNegocioError("Torre não encontrada.", 404);
    return t.nome;
  }
  if (nivel === "pavimento") {
    const [p] = await db.select().from(s.pavimentos).where(eq(s.pavimentos.id, id));
    if (!p) throw new RegraNegocioError("Pavimento não encontrado.", 404);
    return p.nome;
  }
  if (nivel === "apartamento") {
    const [a] = await db.select().from(s.apartamentos).where(eq(s.apartamentos.id, id));
    if (!a) throw new RegraNegocioError("Apartamento não encontrado.", 404);
    return `Apartamento ${a.numero}`;
  }
  const [sv] = await db.select().from(s.servicos).where(eq(s.servicos.id, id));
  if (!sv) throw new RegraNegocioError("Serviço não encontrado.", 404);
  return `${sv.codigo} — ${sv.descricao}`;
}

function filtroDoNivel(nivel: Nivel, id: number): Filtros {
  switch (nivel) {
    case "obra":
      return { obraId: id };
    case "torre":
      return { torreId: id };
    case "pavimento":
      return { pavimentoId: id };
    case "apartamento":
      return { apartamentoId: id };
    case "servico":
      return { servicoId: id };
  }
}

function quebra(nivel: Nivel, unidades: Unidade[]) {
  const g =
    nivel === "pavimento"
      ? agrupar(unidades, (u) => u.apartamento.id, (u) => `Ap. ${u.apartamento.numero}`)
      : nivel === "apartamento"
        ? agrupar(unidades, (u) => u.servico.id, (u) => `${u.servico.codigo} — ${u.servico.descricao}`)
        : agrupar(unidades, (u) => u.pavimento.id, (u) => u.pavimento.nome);
  return g.map((x) => ({
    rotulo: x.rotulo,
    total: x.unidades.length,
    naoIniciados: x.unidades.filter((u) => u.situacao === "NAO_INICIADO").length,
    emAndamento: x.unidades.filter((u) => u.situacao === "EM_ANDAMENTO").length,
    finalizados: x.unidades.filter((u) => u.situacao === "FINALIZADO").length,
    comReprovacao: x.unidades.filter((u) => u.resultado && temReprovacao(u.resultado)).length,
  }));
}

export async function gerarRelatorio(db: DB, nivel: Nivel, id: number) {
  const nome = await titulo(db, nivel, id);
  const { unidades, respostas } = await carregarUnidades(db, filtroDoNivel(nivel, id));
  const ind = indicadores(unidades, respostas);
  const porCriterio = await distribuicaoPorCriterio(db, unidades, respostas);
  const ranking = porCriterio
    .filter((c) => c.reprovados > 0)
    .sort((a, b) => b.reprovados - a.reprovados || a.ordem - b.ordem)
    .slice(0, 10);
  return {
    nivel,
    id,
    titulo: `${NIVEL_LABEL[nivel]}: ${nome}`,
    geradoEm: new Date(),
    indicadores: ind,
    distribuicao: distribuicaoPorTom(unidades),
    quebra: quebra(nivel, unidades),
    quebraRotulo: nivel === "pavimento" ? "Apartamento" : nivel === "apartamento" ? "Serviço" : "Pavimento",
    porCriterio,
    ranking,
    unidades,
  };
}

export type Relatorio = Awaited<ReturnType<typeof gerarRelatorio>>;
