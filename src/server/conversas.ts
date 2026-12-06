import { and, asc, desc, eq } from "drizzle-orm";
import type { DB } from "@/db";
import * as s from "@/db/schema";
import {
  STATUS_LABEL,
  formatarMedicao,
  validarAtualizacoes,
  type AtualizacaoProposta,
  type ResultadoValidacao,
} from "@/lib/dominio";
import {
  RegraNegocioError,
  aplicarAtualizacoesIA,
  carregarFicha,
  iniciarFicha,
  paraRegras,
  type FichaCompleta,
} from "./fichas";
import { IaIndisponivelError, type Interpretacao, type Interpretador } from "./ia";

const HISTORICO_MAX = 12;

export async function obraPadrao(db: DB) {
  const [obra] = await db.select().from(s.obras).where(eq(s.obras.ativo, true)).orderBy(asc(s.obras.id)).limit(1);
  if (!obra) throw new RegraNegocioError("Nenhuma obra cadastrada.", 500);
  return obra;
}

async function servicosDaObra(db: DB, obraId: number) {
  return db
    .select({ id: s.servicos.id, codigo: s.servicos.codigo, descricao: s.servicos.descricao, sinonimos: s.servicos.sinonimos })
    .from(s.obraServicos)
    .innerJoin(s.servicos, eq(s.obraServicos.servicoId, s.servicos.id))
    .where(and(eq(s.obraServicos.obraId, obraId), eq(s.servicos.ativo, true)))
    .orderBy(asc(s.servicos.codigo));
}

async function apartamentosDaObra(db: DB, obraId: number) {
  return db
    .select({ id: s.apartamentos.id, numero: s.apartamentos.numero, torre: s.torres.nome, pavimento: s.pavimentos.numero })
    .from(s.apartamentos)
    .innerJoin(s.pavimentos, eq(s.apartamentos.pavimentoId, s.pavimentos.id))
    .innerJoin(s.torres, eq(s.pavimentos.torreId, s.torres.id))
    .where(and(eq(s.torres.obraId, obraId), eq(s.apartamentos.ativo, true)))
    .orderBy(asc(s.pavimentos.numero), asc(s.apartamentos.numero));
}

async function salvarMensagem(
  db: DB,
  conversaId: string,
  papel: "user" | "assistant",
  conteudo: string,
  extra: { origem?: string; audioId?: string | null; metadados?: unknown } = {},
) {
  const [m] = await db
    .insert(s.mensagens)
    .values({
      conversaId,
      papel,
      conteudo,
      origem: extra.origem ?? "texto",
      audioId: extra.audioId ?? null,
      metadados: extra.metadados ?? null,
    })
    .returning();
  return m;
}

function linkFicha(fichaId: string) {
  return `/fichas/${fichaId}`;
}

function textoInicioFicha(f: NonNullable<FichaCompleta>, retomada: boolean): string {
  const pend = f.criterios.filter((c) => !c.status).length;
  const cab = retomada
    ? `Retomando a ficha ${f.codigo} — ${f.servico.descricao} (${f.servico.codigo}), apartamento ${f.apartamento.numero}.`
    : `Ficha ${f.codigo} iniciada — ${f.servico.descricao} (${f.servico.codigo}), apartamento ${f.apartamento.numero}, ${f.pavimento.nome}. Responsável: ${f.responsavel.nome}.`;
  if (pend === 0) return `${cab}\nTodos os critérios já estão classificados. Revise a ficha e confirme o encerramento.`;
  return `${cab}\nA ficha tem ${f.criterios.length} critérios (${pend} pendentes). Descreva a inspeção por texto ou áudio — eu associo cada informação ao critério correspondente e pergunto o que faltar.`;
}

// ---------------------------------------------------------------------------
// Criação
// ---------------------------------------------------------------------------

export async function criarConversa(
  db: DB,
  args: { servicoId?: number | null; apartamentoId?: number | null; responsavelNome?: string | null },
) {
  const obra = await obraPadrao(db);
  const servicos = await servicosDaObra(db, obra.id);
  const apts = await apartamentosDaObra(db, obra.id);
  const servico = args.servicoId ? servicos.find((x) => x.id === args.servicoId) : undefined;
  const apt = args.apartamentoId ? apts.find((x) => x.id === args.apartamentoId) : undefined;
  if (args.servicoId && !servico) throw new RegraNegocioError("Serviço inválido para esta obra.");
  if (args.apartamentoId && !apt) throw new RegraNegocioError("Apartamento inválido para esta obra.");
  const responsavel = args.responsavelNome?.trim() || null;
  if (responsavel && (responsavel.length < 2 || responsavel.length > 120)) throw new RegraNegocioError("Nome do responsável inválido.");

  const [conversa] = await db
    .insert(s.conversas)
    .values({ obraId: obra.id, servicoId: servico?.id ?? null, apartamentoId: apt?.id ?? null, responsavelNome: responsavel })
    .returning();

  if (servico && apt && responsavel) {
    const r = await iniciarFicha(db, { apartamentoId: apt.id, servicoId: servico.id, responsavelNome: responsavel });
    const f = await carregarFicha(db, r.fichaId);
    if (r.tipo === "finalizada") {
      await salvarMensagem(
        db,
        conversa.id,
        "assistant",
        `A ficha ${f!.codigo} de ${servico.descricao} do apartamento ${apt.numero} já foi encerrada. Reinspeções e correções são feitas editando a ficha original (o histórico de alterações é preservado). Abra a ficha para editar.`,
        { metadados: { fichaFinalizadaId: r.fichaId, link: linkFicha(r.fichaId) } },
      );
      return conversa.id;
    }
    await db.update(s.conversas).set({ fichaId: r.fichaId }).where(eq(s.conversas.id, conversa.id));
    await salvarMensagem(db, conversa.id, "assistant", textoInicioFicha(f!, r.tipo === "em_andamento"));
    return conversa.id;
  }

  await salvarMensagem(db, conversa.id, "assistant", textoSaudacao(obra.nome, servicos, servico, apt, responsavel));
  return conversa.id;
}

/** Mensagem de abertura: diz o que já foi informado e pede apenas o que falta. */
function textoSaudacao(
  obraNome: string,
  servicos: { descricao: string }[],
  servico: { descricao: string } | undefined,
  apt: { numero: string } | undefined,
  responsavel: string | null,
): string {
  const faltam: string[] = [];
  if (!servico) faltam.push(`qual serviço deseja verificar (${servicos.map((x) => x.descricao).join(" ou ")})`);
  if (!apt) faltam.push("em qual apartamento será feita a inspeção");
  if (!responsavel) faltam.push("o nome do responsável pelo preenchimento");
  const ja = [servico && `serviço: ${servico.descricao}`, apt && `apartamento ${apt.numero}`].filter(Boolean);
  const contexto = ja.length ? ` (${ja.join(", ")})` : "";
  return `Olá! Vou ajudar a preencher a FVS da ${obraNome}${contexto}. Para começar, me informe ${listar(faltam)}. Pode digitar ou falar tudo em uma única mensagem.`;
}

/**
 * Saudação exibida ao abrir o chat, antes de a conversa existir no banco. A conversa só é criada
 * na primeira mensagem do usuário, para que simples visitas à página não gerem registros vazios.
 */
export async function saudacaoInicial(db: DB, args: { servicoId?: number | null; apartamentoId?: number | null }) {
  const obra = await obraPadrao(db);
  const servicos = await servicosDaObra(db, obra.id);
  const apts = await apartamentosDaObra(db, obra.id);
  const servico = args.servicoId ? servicos.find((x) => x.id === args.servicoId) : undefined;
  const apt = args.apartamentoId ? apts.find((x) => x.id === args.apartamentoId) : undefined;
  return {
    texto: textoSaudacao(obra.nome, servicos, servico, apt, null),
    servico: servico ? { id: servico.id, codigo: servico.codigo, descricao: servico.descricao } : null,
    apartamento: apt ? { id: apt.id, numero: apt.numero } : null,
  };
}

function listar(itens: string[]): string {
  if (itens.length <= 1) return itens.join("");
  return `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
}

// ---------------------------------------------------------------------------
// Leitura
// ---------------------------------------------------------------------------

export async function estadoConversa(db: DB, conversaId: string) {
  const [conversa] = await db.select().from(s.conversas).where(eq(s.conversas.id, conversaId));
  if (!conversa) return null;
  const msgs = await db
    .select()
    .from(s.mensagens)
    .where(eq(s.mensagens.conversaId, conversaId))
    .orderBy(asc(s.mensagens.id));
  const ficha = conversa.fichaId ? await carregarFicha(db, conversa.fichaId) : null;
  const [servico] = conversa.servicoId ? await db.select().from(s.servicos).where(eq(s.servicos.id, conversa.servicoId)) : [];
  const [apt] = conversa.apartamentoId
    ? await db.select().from(s.apartamentos).where(eq(s.apartamentos.id, conversa.apartamentoId))
    : [];
  return {
    conversa,
    mensagens: msgs.map((m) => ({
      id: m.id,
      papel: m.papel,
      conteudo: m.conteudo,
      origem: m.origem,
      metadados: m.metadados as Record<string, unknown> | null,
      criadoEm: m.criadoEm,
    })),
    ficha,
    servico: servico ?? null,
    apartamento: apt ?? null,
  };
}

export type EstadoConversa = NonNullable<Awaited<ReturnType<typeof estadoConversa>>>;

// ---------------------------------------------------------------------------
// Processamento de mensagens
// ---------------------------------------------------------------------------

export async function processarMensagem(
  db: DB,
  ia: Interpretador,
  conversaId: string,
  entrada: { texto: string; origem: "texto" | "audio"; audioId?: string | null },
) {
  const texto = entrada.texto.trim();
  if (!texto) throw new RegraNegocioError("Mensagem vazia.");
  if (texto.length > 4000) throw new RegraNegocioError("Mensagem muito longa (máx. 4000 caracteres).");
  const [conversa] = await db.select().from(s.conversas).where(eq(s.conversas.id, conversaId));
  if (!conversa) throw new RegraNegocioError("Conversa não encontrada.", 404);

  let audioId: string | null = null;
  if (entrada.origem === "audio" && entrada.audioId) {
    const [audio] = await db
      .select()
      .from(s.audios)
      .where(and(eq(s.audios.id, entrada.audioId), eq(s.audios.conversaId, conversaId)));
    if (!audio) throw new RegraNegocioError("Áudio não encontrado nesta conversa.", 404);
    audioId = audio.id;
    if (audio.transcricao.trim() !== texto) {
      await db.update(s.audios).set({ transcricaoCorrigida: texto }).where(eq(s.audios.id, audio.id));
    }
  }

  const historico = (
    await db
      .select({ papel: s.mensagens.papel, conteudo: s.mensagens.conteudo })
      .from(s.mensagens)
      .where(eq(s.mensagens.conversaId, conversaId))
      .orderBy(desc(s.mensagens.id))
      .limit(HISTORICO_MAX)
  ).reverse();

  await salvarMensagem(db, conversaId, "user", texto, { origem: entrada.origem, audioId });

  try {
    await responder(db, ia, conversa, texto, entrada.origem, historico);
  } catch (err) {
    if (err instanceof IaIndisponivelError) {
      await salvarMensagem(
        db,
        conversaId,
        "assistant",
        `Não consegui interpretar sua mensagem agora (${err.message}). Nenhum critério foi alterado. Tente reenviar em instantes.`,
        { metadados: { erro: true } },
      );
      return;
    }
    throw err;
  }
}

async function responder(
  db: DB,
  ia: Interpretador,
  conversa: typeof s.conversas.$inferSelect,
  texto: string,
  origem: "texto" | "audio",
  historico: { papel: string; conteudo: string }[],
) {
  const conversaId = conversa.id;
  const entrada = { origem };
  let fichaId = conversa.fichaId;
  const partes: string[] = [];

  if (!fichaId) {
    const r = await etapaIdentificacao(db, ia, conversa, texto, historico);
    if (r.fichaId && !r.finalizada) {
      fichaId = r.fichaId;
      partes.push(r.texto);
    } else {
      await salvarMensagem(db, conversaId, "assistant", r.texto, { metadados: r.metadados });
      return;
    }
  }

  const ficha = await carregarFicha(db, fichaId);
  if (!ficha) throw new RegraNegocioError("Ficha não encontrada.", 404);
  if (ficha.ficha.status === "FINALIZADA") {
    await salvarMensagem(
      db,
      conversaId,
      "assistant",
      `A ficha ${ficha.codigo} já foi encerrada. Alterações devem ser feitas pela edição da ficha, com registro do motivo.`,
      { metadados: { link: linkFicha(ficha.ficha.id) } },
    );
    return;
  }

  const [conv] = await db.select().from(s.conversas).where(eq(s.conversas.id, conversaId));
  const ultimosPerguntados = conv.ultimosCriteriosPerguntados ?? [];
  const interp = await ia.interpretar({
    ficha: {
      codigo: ficha.codigo,
      servico: ficha.servico.descricao,
      servicoCodigo: ficha.servico.codigo,
      apartamento: ficha.apartamento.numero,
      pavimento: ficha.pavimento.nome,
      responsavel: ficha.responsavel.nome,
    },
    criterios: ficha.criterios.map((c) => ({
      id: c.criterioId,
      ordem: c.ordem,
      nome: c.nome,
      tipo: c.tipo,
      metodologia: c.metodologia,
      tolerancia: c.tolerancia,
      requerMedicao: c.requerMedicao,
      notaValidacao: c.notaValidacao,
      status: c.status,
      observacao: c.observacao,
    })),
    ultimosPerguntados,
    historico,
    mensagem: texto,
    origem: entrada.origem,
  });

  const validacao = validarAtualizacoes({
    propostas: interp.atualizacoes as AtualizacaoProposta[],
    criterios: paraRegras(ficha),
    falaUsuario: texto,
    ultimosPerguntados,
  });
  const autor = conv.responsavelNome || ficha.responsavel.nome;
  await aplicarAtualizacoesIA(db, ficha.ficha.id, validacao.aceitas, autor);
  const depois = (await carregarFicha(db, ficha.ficha.id))!;
  const { texto: resposta, perguntados, prontaParaRevisao } = comporResposta(depois, validacao, interp);
  partes.push(resposta);

  await db
    .update(s.conversas)
    .set({ ultimosCriteriosPerguntados: perguntados, atualizadoEm: new Date() })
    .where(eq(s.conversas.id, conversaId));
  await salvarMensagem(db, conversaId, "assistant", partes.join("\n\n"), {
    metadados: {
      aplicadas: validacao.aceitas.map((a) => ({ criterioId: a.criterio_id, status: a.status, alteracao: a.alteracao })),
      rejeitadas: validacao.rejeitadas.map((r) => ({ criterioId: r.proposta.criterio_id, status: r.proposta.status, motivo: r.motivo })),
      perguntados,
      prontaParaRevisao,
      link: prontaParaRevisao ? linkFicha(ficha.ficha.id) : undefined,
    },
  });
}

async function etapaIdentificacao(
  db: DB,
  ia: Interpretador,
  conversa: typeof s.conversas.$inferSelect,
  texto: string,
  historico: { papel: string; conteudo: string }[],
): Promise<{ texto: string; fichaId?: string; finalizada?: boolean; metadados?: unknown }> {
  const servicos = await servicosDaObra(db, conversa.obraId);
  const apts = await apartamentosDaObra(db, conversa.obraId);
  const servicoAtual = servicos.find((x) => x.id === conversa.servicoId) ?? null;
  const aptAtual = apts.find((x) => x.id === conversa.apartamentoId) ?? null;

  const r = await ia.identificar({
    servicos,
    apartamentosDisponiveis: apts.map((a) => a.numero),
    jaIdentificado: {
      servico: servicoAtual ? `${servicoAtual.codigo} — ${servicoAtual.descricao}` : null,
      apartamento: aptAtual?.numero ?? null,
      responsavel: conversa.responsavelNome,
    },
    historico,
    mensagem: texto,
  });

  const avisos: string[] = [];
  let servico = servicoAtual;
  let apt = aptAtual;
  let responsavel = conversa.responsavelNome;

  if (r.servico_ambiguo && !r.servico_codigo) {
    avisos.push(`Não ficou claro qual serviço será verificado: ${servicos.map((x) => `${x.descricao} (${x.codigo})`).join(" ou ")}?`);
  } else if (r.servico_codigo) {
    const enc = servicos.find((x) => x.codigo === r.servico_codigo);
    if (enc) servico = enc;
    else avisos.push("Não reconheci o serviço informado entre os serviços cadastrados.");
  }
  if (r.apartamento) {
    const num = r.apartamento.replace(/\D/g, "");
    const candidatos = apts.filter((a) => a.numero === num);
    if (candidatos.length === 1) apt = candidatos[0];
    else if (candidatos.length > 1)
      avisos.push(`Existe mais de um apartamento ${num} (${candidatos.map((c) => c.torre).join(", ")}). Em qual torre?`);
    else
      avisos.push(
        `O apartamento ${r.apartamento} não existe na estrutura cadastrada (apartamentos de ${apts[0]?.numero} a ${apts[apts.length - 1]?.numero}). Pode verificar o número?`,
      );
  }
  if (r.responsavel && r.responsavel.trim().length >= 2 && r.responsavel.trim().length <= 120) {
    // Só aceita o nome se ele aparece de fato na fala do usuário (a IA não pode inventar nomes).
    const primeiro = r.responsavel.trim().split(/\s+/)[0].toLowerCase();
    if (texto.toLowerCase().includes(primeiro)) responsavel = r.responsavel.trim();
  }

  await db
    .update(s.conversas)
    .set({ servicoId: servico?.id ?? null, apartamentoId: apt?.id ?? null, responsavelNome: responsavel, atualizadoEm: new Date() })
    .where(eq(s.conversas.id, conversa.id));

  if (servico && apt && responsavel) {
    const ini = await iniciarFicha(db, { apartamentoId: apt.id, servicoId: servico.id, responsavelNome: responsavel });
    const f = (await carregarFicha(db, ini.fichaId))!;
    if (ini.tipo === "finalizada") {
      return {
        finalizada: true,
        texto: `A ficha ${f.codigo} de ${servico.descricao} do apartamento ${apt.numero} já foi encerrada. Reinspeções e correções são feitas editando a ficha original, com o histórico preservado. Se quiser verificar outro serviço ou apartamento, é só me dizer.`,
        metadados: { fichaFinalizadaId: f.ficha.id, link: linkFicha(f.ficha.id) },
      };
    }
    await db.update(s.conversas).set({ fichaId: f.ficha.id }).where(eq(s.conversas.id, conversa.id));
    return { fichaId: f.ficha.id, texto: textoInicioFicha(f, ini.tipo === "em_andamento") };
  }

  const faltam: string[] = [];
  if (!servico) faltam.push("o serviço a ser verificado");
  if (!apt) faltam.push("o apartamento");
  if (!responsavel) faltam.push("o nome do responsável pelo preenchimento");
  const partes = [...avisos];
  if (r.resposta?.trim() && avisos.length === 0) partes.push(r.resposta.trim());
  else partes.push(`Ainda preciso de: ${listar(faltam)}.`);
  return { texto: partes.join("\n") };
}

// ---------------------------------------------------------------------------
// Composição da resposta (a aplicação controla o que é dito sobre os registros)
// ---------------------------------------------------------------------------

export function comporResposta(
  ficha: NonNullable<FichaCompleta>,
  v: ResultadoValidacao,
  interp: Interpretacao,
): { texto: string; perguntados: number[]; prontaParaRevisao: boolean } {
  const nome = new Map(ficha.criterios.map((c) => [c.criterioId, c]));
  const partes: string[] = [];
  const perguntados = new Set<number>();

  const novas = v.aceitas.filter((a) => !a.alteracao);
  const alteradas = v.aceitas.filter((a) => a.alteracao);
  if (novas.length) {
    partes.push(
      "Registrei:\n" +
        novas
          .map(
            (a) =>
              `• ${a.criterio.ordem}. ${a.criterio.nome}: ${STATUS_LABEL[a.status].toUpperCase()}` +
              (a.medicao ? ` — medição ${formatarMedicao(a.medicao)}` : "") +
              (a.observacao ? ` — ${a.observacao}` : ""),
          )
          .join("\n"),
    );
  }
  if (alteradas.length) {
    partes.push(
      "Alterei conforme sua correção:\n" +
        alteradas
          .map((a) => `• ${a.criterio.ordem}. ${a.criterio.nome}: ${STATUS_LABEL[a.criterio.statusAtual!]} → ${STATUS_LABEL[a.status]}`)
          .join("\n"),
    );
  }
  if (v.rejeitadas.length) {
    const linhas = v.rejeitadas
      .filter((r) => r.criterio)
      .map((r) => {
        perguntados.add(r.criterio!.id);
        return `• ${r.criterio!.ordem}. ${r.criterio!.nome}: ${r.motivo}.`;
      });
    if (linhas.length) partes.push("Não registrei (preciso de confirmação):\n" + linhas.join("\n"));
  }
  if (interp.duvidas_transcricao.length) {
    partes.push(
      "Na transcrição do áudio, confirme por favor:\n" + interp.duvidas_transcricao.map((d) => `• ${d}`).join("\n"),
    );
  }
  if (interp.resposta_livre?.trim()) partes.push(interp.resposta_livre.trim());

  const pendentes = ficha.criterios.filter((c) => !c.status);
  const pendIds = new Set(pendentes.map((c) => c.criterioId));

  const esclarecimentos = interp.esclarecimentos.filter((e) => nome.has(e.criterio_id) && !perguntados.has(e.criterio_id));
  if (esclarecimentos.length) {
    partes.push(
      esclarecimentos
        .map((e) => {
          perguntados.add(e.criterio_id);
          return `• ${nome.get(e.criterio_id)!.nome}: ${e.pergunta}`;
        })
        .join("\n"),
    );
  }

  const prontaParaRevisao = pendentes.length === 0;
  if (prontaParaRevisao) {
    partes.push(
      `Todos os ${ficha.criterios.length} critérios estão classificados. Revise a ficha e confirme o encerramento quando estiver de acordo.`,
    );
  } else {
    const prox = interp.proxima_pergunta;
    const valida =
      prox && prox.criterios_ids.length > 0 && prox.criterios_ids.length <= 3 && prox.criterios_ids.every((id) => pendIds.has(id) && !perguntados.has(id));
    const jaPerguntouPendente = [...perguntados].some((id) => pendIds.has(id));
    if (valida) {
      prox!.criterios_ids.forEach((id) => perguntados.add(id));
      partes.push(prox!.texto.trim());
    } else if (!jaPerguntouPendente) {
      const alvo = pendentes.filter((c) => !perguntados.has(c.criterioId)).slice(0, 3);
      if (alvo.length) {
        alvo.forEach((c) => perguntados.add(c.criterioId));
        partes.push(
          "Preciso confirmar:\n" +
            alvo
              .map(
                (c, i) =>
                  `${i + 1}. ${c.nome}${c.requerMedicao ? ` (tolerância: ${c.tolerancia})` : ""}: foi conferido? Qual o resultado?`,
              )
              .join("\n"),
        );
      }
    }
    if (interp.pedido_encerramento) {
      partes.push(
        `Ainda não é possível encerrar: ${pendentes.length} critério(s) sem classificação (${pendentes
          .map((c) => c.nome)
          .join("; ")}). Responda sobre eles ou declare explicitamente quais não foram avaliados.`,
      );
    }
    partes.push(`Progresso: ${ficha.criterios.length - pendentes.length}/${ficha.criterios.length} critérios classificados.`);
  }

  return { texto: partes.join("\n\n"), perguntados: [...perguntados], prontaParaRevisao };
}
