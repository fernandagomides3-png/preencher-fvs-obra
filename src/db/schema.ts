import {
  pgTable,
  serial,
  integer,
  text,
  boolean,
  timestamp,
  jsonb,
  numeric,
  uuid,
  unique,
  index,
  customType,
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array }>({
  dataType() {
    return "bytea";
  },
  fromDriver(value) {
    return Buffer.from(value as Uint8Array);
  },
});

const criadoEm = () => timestamp("criado_em", { withTimezone: true }).notNull().defaultNow();

// ---------------------------------------------------------------------------
// Estrutura da obra
// ---------------------------------------------------------------------------

export const obras = pgTable("obras", {
  id: serial("id").primaryKey(),
  codigo: text("codigo").notNull().unique(),
  nome: text("nome").notNull(),
  endereco: text("endereco"),
  ativo: boolean("ativo").notNull().default(true),
  criadoEm: criadoEm(),
});

export const torres = pgTable(
  "torres",
  {
    id: serial("id").primaryKey(),
    obraId: integer("obra_id").notNull().references(() => obras.id, { onDelete: "restrict" }),
    nome: text("nome").notNull(),
    ordem: integer("ordem").notNull().default(1),
    criadoEm: criadoEm(),
  },
  (t) => [unique("torres_obra_nome_uq").on(t.obraId, t.nome)],
);

export const pavimentos = pgTable(
  "pavimentos",
  {
    id: serial("id").primaryKey(),
    torreId: integer("torre_id").notNull().references(() => torres.id, { onDelete: "restrict" }),
    numero: integer("numero").notNull(),
    nome: text("nome").notNull(),
    criadoEm: criadoEm(),
  },
  (t) => [unique("pavimentos_torre_numero_uq").on(t.torreId, t.numero)],
);

export const apartamentos = pgTable(
  "apartamentos",
  {
    id: serial("id").primaryKey(),
    pavimentoId: integer("pavimento_id").notNull().references(() => pavimentos.id, { onDelete: "restrict" }),
    numero: text("numero").notNull(),
    ativo: boolean("ativo").notNull().default(true),
    criadoEm: criadoEm(),
  },
  (t) => [unique("apartamentos_pavimento_numero_uq").on(t.pavimentoId, t.numero)],
);

// ---------------------------------------------------------------------------
// Serviços e critérios
// ---------------------------------------------------------------------------

export const servicos = pgTable("servicos", {
  id: serial("id").primaryKey(),
  codigo: text("codigo").notNull().unique(),
  descricao: text("descricao").notNull(),
  /** Termos informais usados para reconhecer o serviço na conversa. */
  sinonimos: text("sinonimos").notNull().default(""),
  ativo: boolean("ativo").notNull().default(true),
  criadoEm: criadoEm(),
});

/** Serviços previstos em cada obra (define o universo de serviços aplicáveis). */
export const obraServicos = pgTable(
  "obra_servicos",
  {
    obraId: integer("obra_id").notNull().references(() => obras.id, { onDelete: "cascade" }),
    servicoId: integer("servico_id").notNull().references(() => servicos.id, { onDelete: "restrict" }),
  },
  (t) => [unique("obra_servicos_uq").on(t.obraId, t.servicoId)],
);

export const criterios = pgTable(
  "criterios",
  {
    id: serial("id").primaryKey(),
    servicoId: integer("servico_id").notNull().references(() => servicos.id, { onDelete: "restrict" }),
    ordem: integer("ordem").notNull(),
    nome: text("nome").notNull(),
    tipo: text("tipo").notNull(),
    metodologia: text("metodologia").notNull(),
    /** Tolerância exatamente como consta no documento de referência. */
    tolerancia: text("tolerancia").notNull(),
    /** Valor numérico máximo (mm) usado na comparação automática de medições, quando aplicável. */
    toleranciaMaxMm: numeric("tolerancia_max_mm"),
    /** Se false, a comparação automática fica bloqueada (ex.: tolerância pendente de validação técnica). */
    toleranciaComparavel: boolean("tolerancia_comparavel").notNull().default(false),
    requerMedicao: boolean("requer_medicao").notNull().default(false),
    notaValidacao: text("nota_validacao"),
    ativo: boolean("ativo").notNull().default(true),
    criadoEm: criadoEm(),
  },
  (t) => [unique("criterios_servico_ordem_uq").on(t.servicoId, t.ordem)],
);

// ---------------------------------------------------------------------------
// Pessoas
// ---------------------------------------------------------------------------

/** Responsáveis pelo preenchimento. Identificação por nome NÃO é autenticação. */
export const responsaveis = pgTable("responsaveis", {
  id: serial("id").primaryKey(),
  nome: text("nome").notNull(),
  nomeNormalizado: text("nome_normalizado").notNull().unique(),
  criadoEm: criadoEm(),
});

// ---------------------------------------------------------------------------
// Fichas (FVS)
// ---------------------------------------------------------------------------

export const STATUS_CRITERIO = ["APROVADO", "REPROVADO", "NAO_AVALIADO", "NAO_APLICAVEL"] as const;
export const STATUS_FICHA = ["EM_ANDAMENTO", "FINALIZADA"] as const;

export const fichas = pgTable(
  "fichas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    numero: serial("numero").notNull().unique(),
    obraId: integer("obra_id").notNull().references(() => obras.id, { onDelete: "restrict" }),
    torreId: integer("torre_id").notNull().references(() => torres.id, { onDelete: "restrict" }),
    pavimentoId: integer("pavimento_id").notNull().references(() => pavimentos.id, { onDelete: "restrict" }),
    apartamentoId: integer("apartamento_id").notNull().references(() => apartamentos.id, { onDelete: "restrict" }),
    servicoId: integer("servico_id").notNull().references(() => servicos.id, { onDelete: "restrict" }),
    responsavelId: integer("responsavel_id").notNull().references(() => responsaveis.id, { onDelete: "restrict" }),
    status: text("status").notNull().default("EM_ANDAMENTO"),
    versao: integer("versao").notNull().default(1),
    iniciadaEm: timestamp("iniciada_em", { withTimezone: true }).notNull().defaultNow(),
    finalizadaEm: timestamp("finalizada_em", { withTimezone: true }),
    atualizadaEm: timestamp("atualizada_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Uma única ficha por serviço/apartamento: reinspeções editam a ficha original.
    unique("fichas_apartamento_servico_uq").on(t.apartamentoId, t.servicoId),
    check("fichas_status_ck", sql`${t.status} in ('EM_ANDAMENTO','FINALIZADA')`),
    index("fichas_status_idx").on(t.status),
  ],
);

export const respostas = pgTable(
  "respostas",
  {
    id: serial("id").primaryKey(),
    fichaId: uuid("ficha_id").notNull().references(() => fichas.id, { onDelete: "cascade" }),
    criterioId: integer("criterio_id").notNull().references(() => criterios.id, { onDelete: "restrict" }),
    /** null = pendente (sem classificação). */
    status: text("status"),
    observacao: text("observacao"),
    evidencia: text("evidencia"),
    medicao: text("medicao"),
    origem: text("origem"),
    confianca: text("confianca"),
    atualizadoPor: text("atualizado_por"),
    atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("respostas_ficha_criterio_uq").on(t.fichaId, t.criterioId),
    check(
      "respostas_status_ck",
      sql`${t.status} is null or ${t.status} in ('APROVADO','REPROVADO','NAO_AVALIADO','NAO_APLICAVEL')`,
    ),
  ],
);

/** Trilha de auditoria: cada alteração individual de critério ou de estado da ficha. */
export const historicoAlteracoes = pgTable(
  "historico_alteracoes",
  {
    id: serial("id").primaryKey(),
    fichaId: uuid("ficha_id").notNull().references(() => fichas.id, { onDelete: "cascade" }),
    versao: integer("versao").notNull(),
    tipo: text("tipo").notNull(), // CRIACAO | RESPOSTA | ENCERRAMENTO | EDICAO
    criterioId: integer("criterio_id").references(() => criterios.id, { onDelete: "restrict" }),
    valorAnterior: jsonb("valor_anterior"),
    valorNovo: jsonb("valor_novo"),
    motivo: text("motivo"),
    alteradoPor: text("alterado_por").notNull(),
    alteradoEm: timestamp("alterado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("historico_ficha_idx").on(t.fichaId)],
);

/** Fotografia completa da ficha a cada encerramento/edição (consulta de versões anteriores). */
export const fichaVersoes = pgTable(
  "ficha_versoes",
  {
    id: serial("id").primaryKey(),
    fichaId: uuid("ficha_id").notNull().references(() => fichas.id, { onDelete: "cascade" }),
    versao: integer("versao").notNull(),
    snapshot: jsonb("snapshot").notNull(),
    motivo: text("motivo"),
    criadoPor: text("criado_por").notNull(),
    criadoEm: criadoEm(),
  },
  (t) => [unique("ficha_versoes_uq").on(t.fichaId, t.versao)],
);

// ---------------------------------------------------------------------------
// Conversas, mensagens e áudios
// ---------------------------------------------------------------------------

export const conversas = pgTable("conversas", {
  id: uuid("id").primaryKey().defaultRandom(),
  obraId: integer("obra_id").notNull().references(() => obras.id, { onDelete: "restrict" }),
  fichaId: uuid("ficha_id").references(() => fichas.id, { onDelete: "set null" }),
  servicoId: integer("servico_id").references(() => servicos.id, { onDelete: "restrict" }),
  apartamentoId: integer("apartamento_id").references(() => apartamentos.id, { onDelete: "restrict" }),
  responsavelNome: text("responsavel_nome"),
  /** Critérios perguntados na última mensagem do assistente (para interpretar "sim, tudo certo"). */
  ultimosCriteriosPerguntados: jsonb("ultimos_criterios_perguntados").$type<number[]>().notNull().default([]),
  criadoEm: criadoEm(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
});

export const audios = pgTable("audios", {
  id: uuid("id").primaryKey().defaultRandom(),
  conversaId: uuid("conversa_id").notNull().references(() => conversas.id, { onDelete: "cascade" }),
  mime: text("mime").notNull(),
  tamanhoBytes: integer("tamanho_bytes").notNull(),
  transcricao: text("transcricao").notNull(),
  transcricaoCorrigida: text("transcricao_corrigida"),
  modelo: text("modelo").notNull(),
  /** Bytes do áudio: só armazenados quando STORE_AUDIO=true (minimização de dados, LGPD). */
  dados: bytea("dados"),
  expiraEm: timestamp("expira_em", { withTimezone: true }),
  criadoEm: criadoEm(),
});

export const mensagens = pgTable(
  "mensagens",
  {
    id: serial("id").primaryKey(),
    conversaId: uuid("conversa_id").notNull().references(() => conversas.id, { onDelete: "cascade" }),
    papel: text("papel").notNull(), // user | assistant
    conteudo: text("conteudo").notNull(),
    origem: text("origem").notNull().default("texto"), // texto | audio | sistema
    audioId: uuid("audio_id").references(() => audios.id, { onDelete: "set null" }),
    metadados: jsonb("metadados"),
    criadoEm: criadoEm(),
  },
  (t) => [index("mensagens_conversa_idx").on(t.conversaId)],
);
