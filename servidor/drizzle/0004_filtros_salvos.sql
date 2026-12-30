CREATE TABLE "filtros_salvos" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "filtros_salvos_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"usuario_id" integer NOT NULL,
	"nome" text NOT NULL,
	"consulta" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "filtros_salvos" ADD CONSTRAINT "filtros_salvos_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "filtros_salvos_nome_unico" ON "filtros_salvos" USING btree ("usuario_id","nome");