-- "eventos" foi particionada à mão: o Drizzle não gera PARTITION BY.
CREATE TABLE "configuracoes" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"retencao_dias" integer DEFAULT 90 NOT NULL,
	CONSTRAINT "configuracoes_linha_unica" CHECK ("configuracoes"."id" = 1),
	CONSTRAINT "configuracoes_retencao_valida" CHECK ("configuracoes"."retencao_dias" between 1 and 3650)
);
--> statement-breakpoint
CREATE TABLE "eventos" (
	"servidor_id" integer NOT NULL,
	"canal" text NOT NULL,
	"registro" bigint NOT NULL,
	"ocorrido_em" timestamp with time zone NOT NULL,
	"provedor" text NOT NULL,
	"evento_id" integer NOT NULL,
	"alvo_nome" text,
	"alvo_sid" text,
	"autor_nome" text,
	"autor_sid" text,
	"maquina" text,
	"ip" text,
	"codigo" text,
	"dados" jsonb NOT NULL,
	"recebido_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "eventos_servidor_id_canal_registro_ocorrido_em_pk" PRIMARY KEY("servidor_id","canal","registro","ocorrido_em")
) PARTITION BY RANGE ("ocorrido_em");
--> statement-breakpoint
CREATE TABLE "lacunas" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "lacunas_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"servidor_id" integer NOT NULL,
	"canal" text NOT NULL,
	"inicio" timestamp with time zone NOT NULL,
	"fim" timestamp with time zone NOT NULL,
	"informada_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "medicoes" (
	"servidor_id" integer NOT NULL,
	"recebido_em" timestamp with time zone DEFAULT now() NOT NULL,
	"saude" jsonb NOT NULL,
	"canais" jsonb NOT NULL,
	CONSTRAINT "medicoes_servidor_id_recebido_em_pk" PRIMARY KEY("servidor_id","recebido_em")
);
--> statement-breakpoint
CREATE TABLE "servidores" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "servidores_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"nome" text NOT NULL,
	"token_hash" text NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"versao_agente" text,
	"perfil" text,
	"ultimo_sinal_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "eventos" ADD CONSTRAINT "eventos_servidor_id_servidores_id_fk" FOREIGN KEY ("servidor_id") REFERENCES "public"."servidores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lacunas" ADD CONSTRAINT "lacunas_servidor_id_servidores_id_fk" FOREIGN KEY ("servidor_id") REFERENCES "public"."servidores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medicoes" ADD CONSTRAINT "medicoes_servidor_id_servidores_id_fk" FOREIGN KEY ("servidor_id") REFERENCES "public"."servidores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "eventos_ocorrido_em" ON "eventos" USING btree ("ocorrido_em");--> statement-breakpoint
CREATE INDEX "eventos_evento_id" ON "eventos" USING btree ("evento_id","ocorrido_em");--> statement-breakpoint
CREATE INDEX "eventos_alvo_sid" ON "eventos" USING btree ("alvo_sid","ocorrido_em");--> statement-breakpoint
CREATE UNIQUE INDEX "lacunas_unica" ON "lacunas" USING btree ("servidor_id","canal","inicio");--> statement-breakpoint
CREATE INDEX "medicoes_recebido_em" ON "medicoes" USING btree ("recebido_em");--> statement-breakpoint
CREATE UNIQUE INDEX "servidores_nome_unico" ON "servidores" USING btree (lower("nome"));--> statement-breakpoint
CREATE UNIQUE INDEX "servidores_token_unico" ON "servidores" USING btree ("token_hash");--> statement-breakpoint
INSERT INTO "configuracoes" ("id") VALUES (1);
