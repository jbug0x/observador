DROP INDEX "usuarios_login_unico";--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "removido_em" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "usuarios_login_unico" ON "usuarios" USING btree ("login") WHERE "usuarios"."removido_em" is null;