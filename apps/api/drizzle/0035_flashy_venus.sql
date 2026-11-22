CREATE TABLE "talhoes_de_arquivo_na_deere" (
	"org_id" text NOT NULL,
	"talhao_id" text NOT NULL,
	"deere_id" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "talhoes_de_arquivo_na_deere_org_id_talhao_id_pk" PRIMARY KEY("org_id","talhao_id")
);
--> statement-breakpoint
ALTER TABLE "talhoes_de_arquivo_na_deere" ADD CONSTRAINT "talhoes_de_arquivo_na_deere_org_id_organizacoes_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizacoes"("id") ON DELETE cascade ON UPDATE no action;