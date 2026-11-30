CREATE TABLE "grupos_de_talhao" (
	"org_id" text NOT NULL,
	"talhao_id" text NOT NULL,
	"grupo" text NOT NULL,
	CONSTRAINT "grupos_de_talhao_org_id_talhao_id_pk" PRIMARY KEY("org_id","talhao_id")
);
--> statement-breakpoint
ALTER TABLE "grupos_de_talhao" ADD CONSTRAINT "grupos_de_talhao_org_id_organizacoes_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizacoes"("id") ON DELETE cascade ON UPDATE no action;