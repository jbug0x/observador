CREATE TABLE "avisados" (
	"tipo" text NOT NULL,
	"referencia" text NOT NULL,
	"quando" timestamp with time zone NOT NULL,
	CONSTRAINT "avisados_tipo_referencia_quando_pk" PRIMARY KEY("tipo","referencia","quando")
);
--> statement-breakpoint
CREATE TABLE "avisos" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "avisos_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"assunto" text NOT NULL,
	"texto" text NOT NULL,
	"enviado_em" timestamp with time zone,
	"tentativas" integer DEFAULT 0 NOT NULL,
	"proxima_em" timestamp with time zone DEFAULT now() NOT NULL,
	"erro" text
);
--> statement-breakpoint
ALTER TABLE "configuracoes" ADD COLUMN "avisos_para" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "configuracoes" ADD COLUMN "avisar_bloqueios" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "configuracoes" ADD COLUMN "avisar_servidores" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "configuracoes" ADD COLUMN "avisar_graves" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "configuracoes" ADD COLUMN "avisos_desde" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "servidores" ADD COLUMN "problema_avisado" text;--> statement-breakpoint
CREATE INDEX "avisos_criado_em" ON "avisos" USING btree ("criado_em");