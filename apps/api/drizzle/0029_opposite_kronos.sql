CREATE TABLE "ajustes_da_fazenda" (
	"org_id" text PRIMARY KEY NOT NULL,
	"preco_do_diesel" double precision,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ajustes_da_fazenda" ADD CONSTRAINT "ajustes_da_fazenda_org_id_organizacoes_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizacoes"("id") ON DELETE cascade ON UPDATE no action;