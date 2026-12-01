CREATE TABLE "dias_refeitos" (
	"org_id" text PRIMARY KEY NOT NULL,
	"marca" jsonb NOT NULL,
	"refeito_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dias_refeitos" ADD CONSTRAINT "dias_refeitos_org_id_organizacoes_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizacoes"("id") ON DELETE cascade ON UPDATE no action;