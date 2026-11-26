CREATE TABLE "convites" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"email" text NOT NULL,
	"papel" text NOT NULL,
	"codigo_hash" text NOT NULL,
	"expira_em" timestamp with time zone NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "convites_codigo_hash_unique" UNIQUE("codigo_hash")
);
--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "dono" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "convites" ADD CONSTRAINT "convites_org_id_organizacoes_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizacoes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "convites_org_idx" ON "convites" USING btree ("org_id");--> statement-breakpoint
-- Quem já usava: o dono de cada fazenda é o administrador mais antigo dela (quem criou a conta). Dá para passar a
-- fazenda para outra pessoa depois, pela tela "Pessoas da fazenda".
UPDATE "usuarios" SET "dono" = true WHERE "id" IN (
  SELECT DISTINCT ON ("org_id") "id" FROM "usuarios" WHERE "papel" = 'admin' ORDER BY "org_id", "criado_em" ASC, "id" ASC
);
