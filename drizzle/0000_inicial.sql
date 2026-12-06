CREATE TABLE "apartamentos" (
	"id" serial PRIMARY KEY NOT NULL,
	"pavimento_id" integer NOT NULL,
	"numero" text NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "apartamentos_pavimento_numero_uq" UNIQUE("pavimento_id","numero")
);
--> statement-breakpoint
CREATE TABLE "audios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversa_id" uuid NOT NULL,
	"mime" text NOT NULL,
	"tamanho_bytes" integer NOT NULL,
	"transcricao" text NOT NULL,
	"transcricao_corrigida" text,
	"modelo" text NOT NULL,
	"dados" "bytea",
	"expira_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "conversas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"obra_id" integer NOT NULL,
	"ficha_id" uuid,
	"servico_id" integer,
	"apartamento_id" integer,
	"responsavel_nome" text,
	"ultimos_criterios_perguntados" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "criterios" (
	"id" serial PRIMARY KEY NOT NULL,
	"servico_id" integer NOT NULL,
	"ordem" integer NOT NULL,
	"nome" text NOT NULL,
	"tipo" text NOT NULL,
	"metodologia" text NOT NULL,
	"tolerancia" text NOT NULL,
	"tolerancia_max_mm" numeric,
	"tolerancia_comparavel" boolean DEFAULT false NOT NULL,
	"requer_medicao" boolean DEFAULT false NOT NULL,
	"nota_validacao" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "criterios_servico_ordem_uq" UNIQUE("servico_id","ordem")
);
--> statement-breakpoint
CREATE TABLE "ficha_versoes" (
	"id" serial PRIMARY KEY NOT NULL,
	"ficha_id" uuid NOT NULL,
	"versao" integer NOT NULL,
	"snapshot" jsonb NOT NULL,
	"motivo" text,
	"criado_por" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ficha_versoes_uq" UNIQUE("ficha_id","versao")
);
--> statement-breakpoint
CREATE TABLE "fichas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"numero" serial NOT NULL,
	"obra_id" integer NOT NULL,
	"torre_id" integer NOT NULL,
	"pavimento_id" integer NOT NULL,
	"apartamento_id" integer NOT NULL,
	"servico_id" integer NOT NULL,
	"responsavel_id" integer NOT NULL,
	"status" text DEFAULT 'EM_ANDAMENTO' NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"iniciada_em" timestamp with time zone DEFAULT now() NOT NULL,
	"finalizada_em" timestamp with time zone,
	"atualizada_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fichas_numero_unique" UNIQUE("numero"),
	CONSTRAINT "fichas_apartamento_servico_uq" UNIQUE("apartamento_id","servico_id"),
	CONSTRAINT "fichas_status_ck" CHECK ("fichas"."status" in ('EM_ANDAMENTO','FINALIZADA'))
);
--> statement-breakpoint
CREATE TABLE "historico_alteracoes" (
	"id" serial PRIMARY KEY NOT NULL,
	"ficha_id" uuid NOT NULL,
	"versao" integer NOT NULL,
	"tipo" text NOT NULL,
	"criterio_id" integer,
	"valor_anterior" jsonb,
	"valor_novo" jsonb,
	"motivo" text,
	"alterado_por" text NOT NULL,
	"alterado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mensagens" (
	"id" serial PRIMARY KEY NOT NULL,
	"conversa_id" uuid NOT NULL,
	"papel" text NOT NULL,
	"conteudo" text NOT NULL,
	"origem" text DEFAULT 'texto' NOT NULL,
	"audio_id" uuid,
	"metadados" jsonb,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "obra_servicos" (
	"obra_id" integer NOT NULL,
	"servico_id" integer NOT NULL,
	CONSTRAINT "obra_servicos_uq" UNIQUE("obra_id","servico_id")
);
--> statement-breakpoint
CREATE TABLE "obras" (
	"id" serial PRIMARY KEY NOT NULL,
	"codigo" text NOT NULL,
	"nome" text NOT NULL,
	"endereco" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "obras_codigo_unique" UNIQUE("codigo")
);
--> statement-breakpoint
CREATE TABLE "pavimentos" (
	"id" serial PRIMARY KEY NOT NULL,
	"torre_id" integer NOT NULL,
	"numero" integer NOT NULL,
	"nome" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pavimentos_torre_numero_uq" UNIQUE("torre_id","numero")
);
--> statement-breakpoint
CREATE TABLE "responsaveis" (
	"id" serial PRIMARY KEY NOT NULL,
	"nome" text NOT NULL,
	"nome_normalizado" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "responsaveis_nome_normalizado_unique" UNIQUE("nome_normalizado")
);
--> statement-breakpoint
CREATE TABLE "respostas" (
	"id" serial PRIMARY KEY NOT NULL,
	"ficha_id" uuid NOT NULL,
	"criterio_id" integer NOT NULL,
	"status" text,
	"observacao" text,
	"evidencia" text,
	"medicao" text,
	"origem" text,
	"confianca" text,
	"atualizado_por" text,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "respostas_ficha_criterio_uq" UNIQUE("ficha_id","criterio_id"),
	CONSTRAINT "respostas_status_ck" CHECK ("respostas"."status" is null or "respostas"."status" in ('APROVADO','REPROVADO','NAO_AVALIADO','NAO_APLICAVEL'))
);
--> statement-breakpoint
CREATE TABLE "servicos" (
	"id" serial PRIMARY KEY NOT NULL,
	"codigo" text NOT NULL,
	"descricao" text NOT NULL,
	"sinonimos" text DEFAULT '' NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "servicos_codigo_unique" UNIQUE("codigo")
);
--> statement-breakpoint
CREATE TABLE "torres" (
	"id" serial PRIMARY KEY NOT NULL,
	"obra_id" integer NOT NULL,
	"nome" text NOT NULL,
	"ordem" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "torres_obra_nome_uq" UNIQUE("obra_id","nome")
);
--> statement-breakpoint
ALTER TABLE "apartamentos" ADD CONSTRAINT "apartamentos_pavimento_id_pavimentos_id_fk" FOREIGN KEY ("pavimento_id") REFERENCES "public"."pavimentos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audios" ADD CONSTRAINT "audios_conversa_id_conversas_id_fk" FOREIGN KEY ("conversa_id") REFERENCES "public"."conversas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversas" ADD CONSTRAINT "conversas_obra_id_obras_id_fk" FOREIGN KEY ("obra_id") REFERENCES "public"."obras"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversas" ADD CONSTRAINT "conversas_ficha_id_fichas_id_fk" FOREIGN KEY ("ficha_id") REFERENCES "public"."fichas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversas" ADD CONSTRAINT "conversas_servico_id_servicos_id_fk" FOREIGN KEY ("servico_id") REFERENCES "public"."servicos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversas" ADD CONSTRAINT "conversas_apartamento_id_apartamentos_id_fk" FOREIGN KEY ("apartamento_id") REFERENCES "public"."apartamentos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "criterios" ADD CONSTRAINT "criterios_servico_id_servicos_id_fk" FOREIGN KEY ("servico_id") REFERENCES "public"."servicos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ficha_versoes" ADD CONSTRAINT "ficha_versoes_ficha_id_fichas_id_fk" FOREIGN KEY ("ficha_id") REFERENCES "public"."fichas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fichas" ADD CONSTRAINT "fichas_obra_id_obras_id_fk" FOREIGN KEY ("obra_id") REFERENCES "public"."obras"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fichas" ADD CONSTRAINT "fichas_torre_id_torres_id_fk" FOREIGN KEY ("torre_id") REFERENCES "public"."torres"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fichas" ADD CONSTRAINT "fichas_pavimento_id_pavimentos_id_fk" FOREIGN KEY ("pavimento_id") REFERENCES "public"."pavimentos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fichas" ADD CONSTRAINT "fichas_apartamento_id_apartamentos_id_fk" FOREIGN KEY ("apartamento_id") REFERENCES "public"."apartamentos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fichas" ADD CONSTRAINT "fichas_servico_id_servicos_id_fk" FOREIGN KEY ("servico_id") REFERENCES "public"."servicos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fichas" ADD CONSTRAINT "fichas_responsavel_id_responsaveis_id_fk" FOREIGN KEY ("responsavel_id") REFERENCES "public"."responsaveis"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "historico_alteracoes" ADD CONSTRAINT "historico_alteracoes_ficha_id_fichas_id_fk" FOREIGN KEY ("ficha_id") REFERENCES "public"."fichas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "historico_alteracoes" ADD CONSTRAINT "historico_alteracoes_criterio_id_criterios_id_fk" FOREIGN KEY ("criterio_id") REFERENCES "public"."criterios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensagens" ADD CONSTRAINT "mensagens_conversa_id_conversas_id_fk" FOREIGN KEY ("conversa_id") REFERENCES "public"."conversas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensagens" ADD CONSTRAINT "mensagens_audio_id_audios_id_fk" FOREIGN KEY ("audio_id") REFERENCES "public"."audios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "obra_servicos" ADD CONSTRAINT "obra_servicos_obra_id_obras_id_fk" FOREIGN KEY ("obra_id") REFERENCES "public"."obras"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "obra_servicos" ADD CONSTRAINT "obra_servicos_servico_id_servicos_id_fk" FOREIGN KEY ("servico_id") REFERENCES "public"."servicos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pavimentos" ADD CONSTRAINT "pavimentos_torre_id_torres_id_fk" FOREIGN KEY ("torre_id") REFERENCES "public"."torres"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "respostas" ADD CONSTRAINT "respostas_ficha_id_fichas_id_fk" FOREIGN KEY ("ficha_id") REFERENCES "public"."fichas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "respostas" ADD CONSTRAINT "respostas_criterio_id_criterios_id_fk" FOREIGN KEY ("criterio_id") REFERENCES "public"."criterios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "torres" ADD CONSTRAINT "torres_obra_id_obras_id_fk" FOREIGN KEY ("obra_id") REFERENCES "public"."obras"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fichas_status_idx" ON "fichas" USING btree ("status");--> statement-breakpoint
CREATE INDEX "historico_ficha_idx" ON "historico_alteracoes" USING btree ("ficha_id");--> statement-breakpoint
CREATE INDEX "mensagens_conversa_idx" ON "mensagens" USING btree ("conversa_id");