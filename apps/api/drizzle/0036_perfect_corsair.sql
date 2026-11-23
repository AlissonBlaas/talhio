CREATE TABLE "talhoes_arquivados" (
	"org_id" text NOT NULL,
	"talhao_id" text NOT NULL,
	"nome" text NOT NULL,
	"area_ha" double precision NOT NULL,
	"origem" text NOT NULL,
	"deere_id" text,
	"arquivado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "talhoes_arquivados_org_id_talhao_id_pk" PRIMARY KEY("org_id","talhao_id")
);
--> statement-breakpoint
ALTER TABLE "talhoes_arquivados" ADD CONSTRAINT "talhoes_arquivados_org_id_organizacoes_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizacoes"("id") ON DELETE cascade ON UPDATE no action;