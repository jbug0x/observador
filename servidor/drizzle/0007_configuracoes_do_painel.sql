ALTER TABLE "configuracoes" ADD COLUMN "nome_organizacao" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "configuracoes" ADD COLUMN "sem_sinal_minutos" integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "configuracoes" ADD COLUMN "disco_livre_minimo" integer DEFAULT 10 NOT NULL;--> statement-breakpoint
ALTER TABLE "configuracoes" ADD COLUMN "sessao_horas" integer DEFAULT 12 NOT NULL;--> statement-breakpoint
ALTER TABLE "configuracoes" ADD CONSTRAINT "configuracoes_sem_sinal_valido" CHECK ("configuracoes"."sem_sinal_minutos" between 2 and 1440);--> statement-breakpoint
ALTER TABLE "configuracoes" ADD CONSTRAINT "configuracoes_disco_valido" CHECK ("configuracoes"."disco_livre_minimo" between 1 and 50);--> statement-breakpoint
ALTER TABLE "configuracoes" ADD CONSTRAINT "configuracoes_sessao_valida" CHECK ("configuracoes"."sessao_horas" between 1 and 24);