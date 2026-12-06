import { and, asc, desc, eq } from "drizzle-orm";
import type { DB } from "@/db";
import * as s from "@/db/schema";
import {
  contarStatus,
  isStatus,
  normalizarNome,
  pendenciasParaEncerrar,
  resultadoFicha,
  situacaoDe,
  type AtualizacaoAceita,
  type CriterioRegra,
  type Resultado,
  type StatusCriterio,
  formatarMedicao,
} from "@/lib/dominio";

export class RegraNegocioError extends Error {
  constructor(
    message: string,
    public status = 422,
  ) {
    super(message);
  }
}

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type Exec = DB | Tx;

export function codigoFicha(numero: number): string {
  return `FVS-${String(numero).padStart(6, "0")}`;
}

export async function obterOuCriarResponsavel(db: Exec, nome: string) {
  const limpo = nome.trim().replace(/\s+/g, " ");
  if (limpo.length < 2 || limpo.length > 120) throw new RegraNegocioError("Nome do responsável inválido.");
  const norm = normalizarNome(limpo);
  const [existente] = await db.select().from(s.responsaveis).where(eq(s.responsaveis.nomeNormalizado, norm));
  if (existente) return existente;
  const [novo] = await db
    .insert(s.responsaveis)
    .values({ nome: limpo, nomeNormalizado: norm })
    .onConflictDoNothing()
    .returning();
  if (novo) return novo;
  const [r] = await db.select().from(s.responsaveis).where(eq(s.responsaveis.nomeNormalizado, norm));
  return r;
}

/** Localização completa de um apartamento (obra, torre, pavimento). */
export async function localizacaoApartamento(db: Exec, apartamentoId: number) {
  const [row] = await db
    .select({
      apartamento: s.apartamentos,
      pavimento: s.pavimentos,
      torre: s.torres,
      obra: s.obras,
    })
    .from(s.apartamentos)
    .innerJoin(s.pavimentos, eq(s.apartamentos.pavimentoId, s.pavimentos.id))
    .innerJoin(s.torres, eq(s.pavimentos.torreId, s.torres.id))
    .innerJoin(s.obras, eq(s.torres.obraId, s.obras.id))
    .where(eq(s.apartamentos.id, apartamentoId));
  return row ?? null;
}

export type IniciarResultado =
  | { tipo: "criada" | "em_andamento"; fichaId: string }
  | { tipo: "finalizada"; fichaId: string };

/**
 * Inicia a ficha de um serviço em um apartamento. Existe no máximo uma ficha por
 * serviço/apartamento: se já houver, ela é retomada (nunca duplicada).
 */
export async function iniciarFicha(
  db: DB,
  args: { apartamentoId: number; servicoId: number; responsavelNome: string },
): Promise<IniciarResultado> {
  const loc = await localizacaoApartamento(db, args.apartamentoId);
  if (!loc || !loc.apartamento.ativo) throw new RegraNegocioError("Apartamento não encontrado na estrutura cadastrada.", 404);
  const [servico] = await db.select().from(s.servicos).where(eq(s.servicos.id, args.servicoId));
  if (!servico || !servico.ativo) throw new RegraNegocioError("Serviço não encontrado.", 404);
  const [previsto] = await db
    .select()
    .from(s.obraServicos)
    .where(and(eq(s.obraServicos.obraId, loc.obra.id), eq(s.obraServicos.servicoId, servico.id)));
  if (!previsto) throw new RegraNegocioError("Este serviço não está previsto para esta obra.");

  const existente = await fichaPorApartamentoServico(db, args.apartamentoId, args.servicoId);
  if (existente) return { tipo: existente.status === "FINALIZADA" ? "finalizada" : "em_andamento", fichaId: existente.id };

  try {
    return await db.transaction(async (tx) => {
      const resp = await obterOuCriarResponsavel(tx, args.responsavelNome);
      const [ficha] = await tx
        .insert(s.fichas)
        .values({
          obraId: loc.obra.id,
          torreId: loc.torre.id,
          pavimentoId: loc.pavimento.id,
          apartamentoId: loc.apartamento.id,
          servicoId: servico.id,
          responsavelId: resp.id,
        })
        .returning();
      const crits = await tx
        .select({ id: s.criterios.id })
        .from(s.criterios)
        .where(and(eq(s.criterios.servicoId, servico.id), eq(s.criterios.ativo, true)));
      if (crits.length === 0) throw new RegraNegocioError("O serviço não possui critérios ativos.");
      await tx.insert(s.respostas).values(crits.map((c) => ({ fichaId: ficha.id, criterioId: c.id })));
      await tx.insert(s.historicoAlteracoes).values({
        fichaId: ficha.id,
        versao: 1,
        tipo: "CRIACAO",
        valorNovo: { status: "EM_ANDAMENTO", responsavel: resp.nome },
        alteradoPor: resp.nome,
      });
      return { tipo: "criada" as const, fichaId: ficha.id };
    });
  } catch (err) {
    // Corrida: outra requisição criou a mesma ficha (restrição única apartamento+serviço).
    const again = await fichaPorApartamentoServico(db, args.apartamentoId, args.servicoId);
    if (again) return { tipo: again.status === "FINALIZADA" ? "finalizada" : "em_andamento", fichaId: again.id };
    throw err;
  }
}

async function fichaPorApartamentoServico(db: Exec, apartamentoId: number, servicoId: number) {
  const [f] = await db
    .select()
    .from(s.fichas)
    .where(and(eq(s.fichas.apartamentoId, apartamentoId), eq(s.fichas.servicoId, servicoId)));
  return f ?? null;
}

// ---------------------------------------------------------------------------
// Leitura
// ---------------------------------------------------------------------------

export type CriterioFicha = {
  respostaId: number;
  criterioId: number;
  ordem: number;
  nome: string;
  tipo: string;
  metodologia: string;
  tolerancia: string;
  toleranciaMaxMm: number | null;
  toleranciaComparavel: boolean;
  requerMedicao: boolean;
  notaValidacao: string | null;
  status: StatusCriterio | null;
  observacao: string | null;
  evidencia: string | null;
  medicao: string | null;
  origem: string | null;
  atualizadoPor: string | null;
  atualizadoEm: Date;
};

export type FichaCompleta = Awaited<ReturnType<typeof carregarFicha>>;

export async function carregarFicha(db: Exec, fichaId: string) {
  const [row] = await db
    .select({
      ficha: s.fichas,
      obra: s.obras,
      torre: s.torres,
      pavimento: s.pavimentos,
      apartamento: s.apartamentos,
      servico: s.servicos,
      responsavel: s.responsaveis,
    })
    .from(s.fichas)
    .innerJoin(s.obras, eq(s.fichas.obraId, s.obras.id))
    .innerJoin(s.torres, eq(s.fichas.torreId, s.torres.id))
    .innerJoin(s.pavimentos, eq(s.fichas.pavimentoId, s.pavimentos.id))
    .innerJoin(s.apartamentos, eq(s.fichas.apartamentoId, s.apartamentos.id))
    .innerJoin(s.servicos, eq(s.fichas.servicoId, s.servicos.id))
    .innerJoin(s.responsaveis, eq(s.fichas.responsavelId, s.responsaveis.id))
    .where(eq(s.fichas.id, fichaId));
  if (!row) return null;
  const linhas = await db
    .select({ r: s.respostas, c: s.criterios })
    .from(s.respostas)
    .innerJoin(s.criterios, eq(s.respostas.criterioId, s.criterios.id))
    .where(eq(s.respostas.fichaId, fichaId))
    .orderBy(asc(s.criterios.ordem));
  const criterios: CriterioFicha[] = linhas.map(({ r, c }) => ({
    respostaId: r.id,
    criterioId: c.id,
    ordem: c.ordem,
    nome: c.nome,
    tipo: c.tipo,
    metodologia: c.metodologia,
    tolerancia: c.tolerancia,
    toleranciaMaxMm: c.toleranciaMaxMm != null ? Number(c.toleranciaMaxMm) : null,
    toleranciaComparavel: c.toleranciaComparavel,
    requerMedicao: c.requerMedicao,
    notaValidacao: c.notaValidacao,
    status: isStatus(r.status) ? r.status : null,
    observacao: r.observacao,
    evidencia: r.evidencia,
    medicao: r.medicao,
    origem: r.origem,
    atualizadoPor: r.atualizadoPor,
    atualizadoEm: r.atualizadoEm,
  }));
  const statuses = criterios.map((c) => c.status);
  const situacao = situacaoDe(row.ficha.status);
  const resultado: Resultado | null = situacao === "FINALIZADO" ? resultadoFicha(statuses) : null;
  return {
    ...row,
    codigo: codigoFicha(row.ficha.numero),
    criterios,
    contagem: contarStatus(statuses),
    situacao,
    resultado,
  };
}

export function paraRegras(f: NonNullable<FichaCompleta>): CriterioRegra[] {
  return f.criterios.map((c) => ({
    id: c.criterioId,
    ordem: c.ordem,
    nome: c.nome,
    requerMedicao: c.requerMedicao,
    toleranciaMaxMm: c.toleranciaMaxMm,
    toleranciaComparavel: c.toleranciaComparavel,
    statusAtual: c.status,
    observacaoAtual: c.observacao,
  }));
}

// ---------------------------------------------------------------------------
// Escrita
// ---------------------------------------------------------------------------

/** Aplica atualizações já validadas pelo backend (vindas da IA) a uma ficha em andamento. */
export async function aplicarAtualizacoesIA(db: DB, fichaId: string, aceitas: AtualizacaoAceita[], autor: string) {
  if (aceitas.length === 0) return;
  await db.transaction(async (tx) => {
    const [ficha] = await tx.select().from(s.fichas).where(eq(s.fichas.id, fichaId)).for("update");
    if (!ficha) throw new RegraNegocioError("Ficha não encontrada.", 404);
    if (ficha.status !== "EM_ANDAMENTO")
      throw new RegraNegocioError("A ficha já foi encerrada. Alterações devem ser feitas pela edição da ficha.", 409);
    for (const a of aceitas) {
      const [atual] = await tx
        .select()
        .from(s.respostas)
        .where(and(eq(s.respostas.fichaId, fichaId), eq(s.respostas.criterioId, a.criterio_id)));
      if (!atual) continue;
      const novo = {
        status: a.status,
        observacao: a.observacao?.trim() || null,
        evidencia: a.evidencia.trim(),
        medicao: a.medicao ? formatarMedicao(a.medicao) : null,
      };
      await tx
        .update(s.respostas)
        .set({ ...novo, origem: "IA", confianca: a.confianca, atualizadoPor: autor, atualizadoEm: new Date() })
        .where(eq(s.respostas.id, atual.id));
      await tx.insert(s.historicoAlteracoes).values({
        fichaId,
        versao: ficha.versao,
        tipo: "RESPOSTA",
        criterioId: a.criterio_id,
        valorAnterior: { status: atual.status, observacao: atual.observacao, medicao: atual.medicao },
        valorNovo: novo,
        motivo: a.alteracao ? "Correção informada na conversa" : "Registro pela conversa",
        alteradoPor: autor,
      });
    }
    await tx.update(s.fichas).set({ atualizadaEm: new Date() }).where(eq(s.fichas.id, fichaId));
  });
}

/**
 * Classificação manual de um critério na tela de revisão, antes do encerramento
 * (ex.: marcar explicitamente como NÃO AVALIADO).
 */
export async function classificarManual(
  db: DB,
  fichaId: string,
  args: { criterioId: number; status: StatusCriterio; observacao?: string | null; autor: string },
) {
  if (!isStatus(args.status)) throw new RegraNegocioError("Status inválido.");
  await db.transaction(async (tx) => {
    const [ficha] = await tx.select().from(s.fichas).where(eq(s.fichas.id, fichaId)).for("update");
    if (!ficha) throw new RegraNegocioError("Ficha não encontrada.", 404);
    if (ficha.status !== "EM_ANDAMENTO")
      throw new RegraNegocioError("Ficha encerrada: utilize a edição com justificativa.", 409);
    const [atual] = await tx
      .select()
      .from(s.respostas)
      .where(and(eq(s.respostas.fichaId, fichaId), eq(s.respostas.criterioId, args.criterioId)));
    if (!atual) throw new RegraNegocioError("Critério não pertence a esta ficha.", 404);
    const observacao = args.observacao === undefined ? atual.observacao : args.observacao?.trim() || null;
    await tx
      .update(s.respostas)
      .set({ status: args.status, observacao, origem: "MANUAL", confianca: null, atualizadoPor: args.autor, atualizadoEm: new Date() })
      .where(eq(s.respostas.id, atual.id));
    await tx.insert(s.historicoAlteracoes).values({
      fichaId,
      versao: ficha.versao,
      tipo: "RESPOSTA",
      criterioId: args.criterioId,
      valorAnterior: { status: atual.status, observacao: atual.observacao },
      valorNovo: { status: args.status, observacao },
      motivo: "Classificação manual na revisão",
      alteradoPor: args.autor,
    });
    await tx.update(s.fichas).set({ atualizadaEm: new Date() }).where(eq(s.fichas.id, fichaId));
  });
}

function snapshot(f: NonNullable<FichaCompleta>) {
  return {
    codigo: f.codigo,
    obra: f.obra.nome,
    torre: f.torre.nome,
    pavimento: f.pavimento.nome,
    apartamento: f.apartamento.numero,
    servico: { codigo: f.servico.codigo, descricao: f.servico.descricao },
    responsavel: f.responsavel.nome,
    status: f.ficha.status,
    versao: f.ficha.versao,
    finalizadaEm: f.ficha.finalizadaEm,
    criterios: f.criterios.map((c) => ({
      criterioId: c.criterioId,
      ordem: c.ordem,
      nome: c.nome,
      status: c.status,
      observacao: c.observacao,
      medicao: c.medicao,
    })),
  };
}

export type SnapshotFicha = ReturnType<typeof snapshot>;

/** Encerra a ficha. Exige confirmação explícita e todos os critérios classificados. */
export async function encerrarFicha(db: DB, fichaId: string, args: { autor: string; confirmado: boolean }) {
  if (!args.confirmado) throw new RegraNegocioError("É necessário confirmar o encerramento.");
  await db.transaction(async (tx) => {
    const [ficha] = await tx.select().from(s.fichas).where(eq(s.fichas.id, fichaId)).for("update");
    if (!ficha) throw new RegraNegocioError("Ficha não encontrada.", 404);
    if (ficha.status === "FINALIZADA") throw new RegraNegocioError("A ficha já está encerrada.", 409);
    const rs = await tx.select({ status: s.respostas.status }).from(s.respostas).where(eq(s.respostas.fichaId, fichaId));
    const pend = pendenciasParaEncerrar(rs.map((r) => r.status));
    if (pend > 0)
      throw new RegraNegocioError(
        `Não é possível encerrar: ${pend} critério(s) sem classificação. Classifique-os (inclusive como NÃO AVALIADO, se for o caso).`,
      );
    const agora = new Date();
    await tx.update(s.fichas).set({ status: "FINALIZADA", finalizadaEm: agora, atualizadaEm: agora }).where(eq(s.fichas.id, fichaId));
    const completa = await carregarFicha(tx, fichaId);
    await tx.insert(s.historicoAlteracoes).values({
      fichaId,
      versao: ficha.versao,
      tipo: "ENCERRAMENTO",
      valorAnterior: { status: "EM_ANDAMENTO" },
      valorNovo: { status: "FINALIZADA", resultado: completa!.resultado },
      alteradoPor: args.autor,
    });
    await tx.insert(s.fichaVersoes).values({
      fichaId,
      versao: ficha.versao,
      snapshot: snapshot(completa!),
      motivo: "Encerramento",
      criadoPor: args.autor,
    });
  });
}

export type EdicaoCriterio = { criterioId: number; status: StatusCriterio; observacao: string | null };

/**
 * Edição de ficha encerrada: altera o registro original (sem criar nova ficha de reinspeção),
 * incrementa a versão, registra cada alteração e guarda a fotografia completa da nova versão.
 */
export async function editarFichaFinalizada(
  db: DB,
  fichaId: string,
  args: { alteracoes: EdicaoCriterio[]; motivo: string; autor: string; versaoEsperada: number },
) {
  const motivo = args.motivo.trim();
  const autor = args.autor.trim();
  if (motivo.length < 3) throw new RegraNegocioError("Informe o motivo da alteração.");
  if (autor.length < 2) throw new RegraNegocioError("Informe o responsável pela alteração.");
  return db.transaction(async (tx) => {
    const [ficha] = await tx.select().from(s.fichas).where(eq(s.fichas.id, fichaId)).for("update");
    if (!ficha) throw new RegraNegocioError("Ficha não encontrada.", 404);
    if (ficha.status !== "FINALIZADA") throw new RegraNegocioError("Apenas fichas encerradas são editadas por este fluxo.", 409);
    if (ficha.versao !== args.versaoEsperada)
      throw new RegraNegocioError("A ficha foi alterada por outra pessoa. Recarregue a página antes de editar.", 409);
    const novaVersao = ficha.versao + 1;
    let mudancas = 0;
    for (const alt of args.alteracoes) {
      if (!isStatus(alt.status)) throw new RegraNegocioError("Status inválido: todo critério deve permanecer classificado.");
      const [atual] = await tx
        .select()
        .from(s.respostas)
        .where(and(eq(s.respostas.fichaId, fichaId), eq(s.respostas.criterioId, alt.criterioId)));
      if (!atual) throw new RegraNegocioError("Critério não pertence a esta ficha.", 404);
      const obs = alt.observacao?.trim() || null;
      if (atual.status === alt.status && (atual.observacao ?? null) === obs) continue;
      mudancas++;
      await tx
        .update(s.respostas)
        .set({ status: alt.status, observacao: obs, origem: "MANUAL", confianca: null, atualizadoPor: autor, atualizadoEm: new Date() })
        .where(eq(s.respostas.id, atual.id));
      await tx.insert(s.historicoAlteracoes).values({
        fichaId,
        versao: novaVersao,
        tipo: "EDICAO",
        criterioId: alt.criterioId,
        valorAnterior: { status: atual.status, observacao: atual.observacao },
        valorNovo: { status: alt.status, observacao: obs },
        motivo,
        alteradoPor: autor,
      });
    }
    if (mudancas === 0) throw new RegraNegocioError("Nenhuma alteração foi feita.");
    await tx.update(s.fichas).set({ versao: novaVersao, atualizadaEm: new Date() }).where(eq(s.fichas.id, fichaId));
    const completa = await carregarFicha(tx, fichaId);
    await tx.insert(s.fichaVersoes).values({ fichaId, versao: novaVersao, snapshot: snapshot(completa!), motivo, criadoPor: autor });
    return { versao: novaVersao, mudancas };
  });
}

export async function historicoFicha(db: Exec, fichaId: string) {
  const alteracoes = await db
    .select({ h: s.historicoAlteracoes, criterioNome: s.criterios.nome, criterioOrdem: s.criterios.ordem })
    .from(s.historicoAlteracoes)
    .leftJoin(s.criterios, eq(s.historicoAlteracoes.criterioId, s.criterios.id))
    .where(eq(s.historicoAlteracoes.fichaId, fichaId))
    .orderBy(desc(s.historicoAlteracoes.alteradoEm), desc(s.historicoAlteracoes.id));
  const versoes = await db
    .select()
    .from(s.fichaVersoes)
    .where(eq(s.fichaVersoes.fichaId, fichaId))
    .orderBy(desc(s.fichaVersoes.versao));
  return { alteracoes, versoes };
}
