CREATE TABLE "conta_email" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"servidor" text NOT NULL,
	"porta" integer NOT NULL,
	"seguranca" text NOT NULL,
	"usuario" text NOT NULL,
	"senha_cifrada" text,
	"remetente" text NOT NULL,
	CONSTRAINT "conta_email_linha_unica" CHECK ("conta_email"."id" = 1)
);
