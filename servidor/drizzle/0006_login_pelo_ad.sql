ALTER TABLE "usuarios" ALTER COLUMN "senha_hash" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "sid" text;--> statement-breakpoint
CREATE UNIQUE INDEX "usuarios_sid_unico" ON "usuarios" USING btree ("sid") WHERE "usuarios"."removido_em" is null;--> statement-breakpoint
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_senha_ou_ad" CHECK (("usuarios"."sid" is null) <> ("usuarios"."senha_hash" is null));