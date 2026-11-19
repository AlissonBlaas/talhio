CREATE TABLE "manutencoes" (
	"org_id" text NOT NULL,
	"maquina_id" text NOT NULL,
	"intervalo_h" double precision NOT NULL,
	"feita_com_h" double precision NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "manutencoes_org_id_maquina_id_pk" PRIMARY KEY("org_id","maquina_id")
);
--> statement-breakpoint
ALTER TABLE "manutencoes" ADD CONSTRAINT "manutencoes_org_id_organizacoes_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizacoes"("id") ON DELETE cascade ON UPDATE no action;