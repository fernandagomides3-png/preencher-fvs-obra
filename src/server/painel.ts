import { and, asc, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db";
import * as s from "@/db/schema";
import {
  contarStatus,
  resultadoFicha,
  situacaoDe,
  temNaoAvaliado,
  temReprovacao,
  tomDe,
  normalizarNome,
  type Contagem,
  type Resultado,
  type Situacao,
  type Tom,
} from "@/lib/dominio";
import { codigoFicha } from "./fichas";

export type Filtros = {
  obraId?: number;
  torreId?: number;
  pavimentoId?: number;
  apartamentoId?: number;
  servicoId?: number;
  situacao?: Situacao;
  resultado?: Resultado;
  responsavel?: string;
};

export type Unidade = {
  obra: { id: number; nome: string };
  torre: { id: number; nome: string };
  pavimento: { id: number; numero: number; nome: string };
  apartamento: { id: number; numero: string };
  servico: { id: number; codigo: string; descricao: string };
  ficha: {
    id: string;
    codigo: string;
    status: string;
    responsavel: string;
    iniciadaEm: Date;
    finalizadaEm: Date | null;
    atualizadaEm: Date;
    versao: number;
  } | null;
  contagem: Contagem | null;
  situacao: Situacao;
  resultado: Resultado | null;
  tom: Tom;
};

export type RespostaBase = { fichaId: string; criterioId: number; status: string | null };

/**
 * Universo de serviços aplicáveis = apartamentos ativos × serviços previstos para a obra.
 * Cada combinação é uma "unidade" de controle, com ou sem ficha.
 */
export async function carregarUnidades(db: DB, f: Filtros = {}) {
  const condApt = [eq(s.apartamentos.ativo, true)];
  if (f.obraId) condApt.push(eq(s.obras.id, f.obraId));
  if (f.torreId) condApt.push(eq(s.torres.id, f.torreId));
  if (f.pavimentoId) condApt.push(eq(s.pavimentos.id, f.pavimentoId));
  if (f.apartamentoId) condApt.push(eq(s.apartamentos.id, f.apartamentoId));

  const apts = await db
    .select({ obra: s.obras, torre: s.torres, pavimento: s.pavimentos, apartamento: s.apartamentos })
    .from(s.apartamentos)
    .innerJoin(s.pavimentos, eq(s.apartamentos.pavimentoId, s.pavimentos.id))
    .innerJoin(s.torres, eq(s.pavimentos.torreId, s.torres.id))
    .innerJoin(s.obras, eq(s.torres.obraId, s.obras.id))
    .where(and(...condApt))
    .orderBy(asc(s.obras.id), asc(s.torres.ordem), asc(s.pavimentos.numero), asc(s.apartamentos.numero));

  const previstos = await db
    .select({ obraId: s.obraServicos.obraId, servico: s.servicos })
    .from(s.obraServicos)
    .innerJoin(s.servicos, eq(s.obraServicos.servicoId, s.servicos.id))
    .where(eq(s.servicos.ativo, true))
    .orderBy(asc(s.servicos.codigo));

  const aptIds = apts.map((a) => a.apartamento.id);
  const fichas = aptIds.length
    ? await db
        .select({ ficha: s.fichas, responsavel: s.responsaveis.nome })
        .from(s.fichas)
        .innerJoin(s.responsaveis, eq(s.fichas.responsavelId, s.responsaveis.id))
        .where(inArray(s.fichas.apartamentoId, aptIds))
    : [];
  const fichaIds = fichas.map((x) => x.ficha.id);
  const respostas: RespostaBase[] = fichaIds.length
    ? await db
        .select({ fichaId: s.respostas.fichaId, criterioId: s.respostas.criterioId, status: s.respostas.status })
        .from(s.respostas)
        .where(inArray(s.respostas.fichaId, fichaIds))
    : [];
  const statusPorFicha = new Map<string, (string | null)[]>();
  for (const r of respostas) {
    const arr = statusPorFicha.get(r.fichaId) ?? [];
    arr.push(r.status);
    statusPorFicha.set(r.fichaId, arr);
  }
  const fichaPorChave = new Map(fichas.map((x) => [`${x.ficha.apartamentoId}:${x.ficha.servicoId}`, x]));

  const unidades: Unidade[] = [];
  for (const a of apts) {
    for (const p of previstos) {
      if (p.obraId !== a.obra.id) continue;
      if (f.servicoId && p.servico.id !== f.servicoId) continue;
      const fx = fichaPorChave.get(`${a.apartamento.id}:${p.servico.id}`);
      const statuses = fx ? statusPorFicha.get(fx.ficha.id) ?? [] : [];
      const situacao = situacaoDe(fx?.ficha.status);
      const resultado = situacao === "FINALIZADO" ? resultadoFicha(statuses) : null;
      unidades.push({
        obra: { id: a.obra.id, nome: a.obra.nome },
        torre: { id: a.torre.id, nome: a.torre.nome },
        pavimento: { id: a.pavimento.id, numero: a.pavimento.numero, nome: a.pavimento.nome },
        apartamento: { id: a.apartamento.id, numero: a.apartamento.numero },
        servico: { id: p.servico.id, codigo: p.servico.codigo, descricao: p.servico.descricao },
        ficha: fx
          ? {
              id: fx.ficha.id,
              codigo: codigoFicha(fx.ficha.numero),
              status: fx.ficha.status,
              responsavel: fx.responsavel,
              iniciadaEm: fx.ficha.iniciadaEm,
              finalizadaEm: fx.ficha.finalizadaEm,
              atualizadaEm: fx.ficha.atualizadaEm,
              versao: fx.ficha.versao,
            }
          : null,
        contagem: fx ? contarStatus(statuses) : null,
        situacao,
        resultado,
        tom: tomDe(situacao, resultado),
      });
    }
  }

  const filtradas = unidades.filter((u) => {
    if (f.situacao && u.situacao !== f.situacao) return false;
    if (f.resultado && u.resultado !== f.resultado) return false;
    if (f.responsavel) {
      if (!u.ficha) return false;
      if (!normalizarNome(u.ficha.responsavel).includes(normalizarNome(f.responsavel))) return false;
    }
    return true;
  });
  const ids = new Set(filtradas.map((u) => u.ficha?.id).filter(Boolean));
  return { unidades: filtradas, respostas: respostas.filter((r) => ids.has(r.fichaId)), servicos: previstos.map((p) => p.servico) };
}

export type Indicadores = ReturnType<typeof indicadores>;

export function indicadores(unidades: Unidade[], respostas: RespostaBase[]) {
  const fin = unidades.filter((u) => u.situacao === "FINALIZADO");
  const comReprov = fin.filter((u) => u.resultado && temReprovacao(u.resultado));
  const crit = contarStatus(respostas.map((r) => r.status));
  return {
    apartamentos: new Set(unidades.map((u) => u.apartamento.id)).size,
    servicosPrevistos: unidades.length,
    naoIniciados: unidades.filter((u) => u.situacao === "NAO_INICIADO").length,
    emAndamento: unidades.filter((u) => u.situacao === "EM_ANDAMENTO").length,
    finalizados: fin.length,
    finalizadosComReprovacao: comReprov.length,
    finalizadosSemReprovacao: fin.filter((u) => u.resultado === "SEM_REPROVACAO").length,
    finalizadosComNaoAvaliados: fin.filter((u) => u.resultado && temNaoAvaliado(u.resultado)).length,
    fichasComNaoAvaliados: unidades.filter((u) => (u.contagem?.naoAvaliados ?? 0) > 0).length,
    totalFichas: unidades.filter((u) => u.ficha).length,
    criterios: crit,
  };
}

/** Distribuição das unidades pelos cinco tons de status, mutuamente exclusivos. */
export function distribuicaoPorTom(unidades: Unidade[]) {
  const ordem: { tom: Tom; rotulo: string }[] = [
    { tom: "cinza", rotulo: "Não iniciado" },
    { tom: "amarelo", rotulo: "Em andamento" },
    { tom: "verde", rotulo: "Finalizado sem reprovação" },
    { tom: "laranja", rotulo: "Finalizado com itens não avaliados" },
    { tom: "vermelho", rotulo: "Finalizado com reprovação" },
  ];
  return ordem.map((o) => ({ ...o, valor: unidades.filter((u) => u.tom === o.tom).length }));
}

export function agrupar<T extends string | number>(unidades: Unidade[], chave: (u: Unidade) => T, rotulo: (u: Unidade) => string) {
  const m = new Map<T, { rotulo: string; unidades: Unidade[] }>();
  for (const u of unidades) {
    const k = chave(u);
    if (!m.has(k)) m.set(k, { rotulo: rotulo(u), unidades: [] });
    m.get(k)!.unidades.push(u);
  }
  return [...m.entries()].map(([k, v]) => ({ chave: k, ...v }));
}

/** Frequência de resultados por critério (unidade: critérios), apenas em fichas finalizadas. */
export async function distribuicaoPorCriterio(db: DB, unidades: Unidade[], respostas: RespostaBase[]) {
  const finalizadas = new Set(unidades.filter((u) => u.situacao === "FINALIZADO").map((u) => u.ficha!.id));
  const doEscopo = respostas.filter((r) => finalizadas.has(r.fichaId));
  const ids = [...new Set(doEscopo.map((r) => r.criterioId))];
  if (ids.length === 0) return [];
  const crits = await db
    .select({ id: s.criterios.id, ordem: s.criterios.ordem, nome: s.criterios.nome, servicoCodigo: s.servicos.codigo })
    .from(s.criterios)
    .innerJoin(s.servicos, eq(s.criterios.servicoId, s.servicos.id))
    .where(inArray(s.criterios.id, ids));
  return crits
    .map((c) => {
      const c2 = contarStatus(doEscopo.filter((r) => r.criterioId === c.id).map((r) => r.status));
      return { ...c, ...c2 };
    })
    .sort((a, b) => a.servicoCodigo.localeCompare(b.servicoCodigo) || a.ordem - b.ordem);
}

export async function opcoesFiltro(db: DB) {
  const obras = await db.select({ id: s.obras.id, nome: s.obras.nome }).from(s.obras).orderBy(asc(s.obras.id));
  const torres = await db.select({ id: s.torres.id, nome: s.torres.nome, obraId: s.torres.obraId }).from(s.torres).orderBy(asc(s.torres.ordem));
  const pavimentos = await db
    .select({ id: s.pavimentos.id, nome: s.pavimentos.nome, numero: s.pavimentos.numero, torreId: s.pavimentos.torreId })
    .from(s.pavimentos)
    .orderBy(asc(s.pavimentos.numero));
  const apartamentos = await db
    .select({ id: s.apartamentos.id, numero: s.apartamentos.numero, pavimentoId: s.apartamentos.pavimentoId, pavNum: s.pavimentos.numero })
    .from(s.apartamentos)
    .innerJoin(s.pavimentos, eq(s.apartamentos.pavimentoId, s.pavimentos.id))
    .where(eq(s.apartamentos.ativo, true))
    .orderBy(asc(s.pavimentos.numero), asc(s.apartamentos.numero));
  const servicos = await db
    .select({ id: s.servicos.id, codigo: s.servicos.codigo, descricao: s.servicos.descricao })
    .from(s.servicos)
    .where(eq(s.servicos.ativo, true))
    .orderBy(asc(s.servicos.codigo));
  const responsaveis = await db.select({ id: s.responsaveis.id, nome: s.responsaveis.nome }).from(s.responsaveis).orderBy(asc(s.responsaveis.nome));
  return { obras, torres, pavimentos, apartamentos, servicos, responsaveis };
}

/** Histórico de fichas: apenas serviços com ficha, com busca textual e período. */
export function filtrarHistorico(
  unidades: Unidade[],
  q: { busca?: string; de?: string; ate?: string },
): Unidade[] {
  const busca = q.busca ? normalizarNome(q.busca) : "";
  const de = q.de ? new Date(`${q.de}T00:00:00`) : null;
  const ate = q.ate ? new Date(`${q.ate}T23:59:59`) : null;
  return unidades
    .filter((u) => u.ficha)
    .filter((u) => {
      if (busca) {
        const alvo = normalizarNome(
          [u.ficha!.codigo, u.servico.codigo, u.servico.descricao, u.apartamento.numero, u.ficha!.responsavel].join(" "),
        );
        const alvoCodigo = [u.ficha!.codigo, u.servico.codigo].map((c) => c.toLowerCase().replace(/[^a-z0-9]/g, ""));
        const buscaCodigo = q.busca!.toLowerCase().replace(/[^a-z0-9]/g, "");
        if (!alvo.includes(busca) && !alvoCodigo.some((c) => c.includes(buscaCodigo))) return false;
      }
      const ref = u.ficha!.finalizadaEm ?? u.ficha!.iniciadaEm;
      if (de && !Number.isNaN(de.getTime()) && ref < de) return false;
      if (ate && !Number.isNaN(ate.getTime()) && ref > ate) return false;
      return true;
    })
    .sort((a, b) => b.ficha!.atualizadaEm.getTime() - a.ficha!.atualizadaEm.getTime());
}

const SITUACOES = ["NAO_INICIADO", "EM_ANDAMENTO", "FINALIZADO"];
const RESULTADOS = ["SEM_REPROVACAO", "COM_REPROVACAO", "COM_NAO_AVALIADOS", "COM_REPROVACAO_E_NAO_AVALIADOS"];

/** Converte searchParams em filtros validados (valores inválidos são ignorados). */
export function filtrosDe(sp: Record<string, string | string[] | undefined>): Filtros {
  const n = (k: string) => {
    const v = sp[k];
    const x = Number(Array.isArray(v) ? v[0] : v);
    return Number.isInteger(x) && x > 0 ? x : undefined;
  };
  const t = (k: string) => {
    const v = sp[k];
    const x = (Array.isArray(v) ? v[0] : v)?.trim();
    return x ? x.slice(0, 120) : undefined;
  };
  const sit = t("situacao");
  const res = t("resultado");
  return {
    obraId: n("obra"),
    torreId: n("torre"),
    pavimentoId: n("pavimento"),
    apartamentoId: n("apartamento"),
    servicoId: n("servico"),
    situacao: sit && SITUACOES.includes(sit) ? (sit as Situacao) : undefined,
    resultado: res && RESULTADOS.includes(res) ? (res as Resultado) : undefined,
    responsavel: t("responsavel"),
  };
}
