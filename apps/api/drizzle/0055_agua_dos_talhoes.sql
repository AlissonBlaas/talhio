CREATE TABLE "agua_dos_talhoes" (
	"org_id" text NOT NULL,
	"talhao_id" text NOT NULL,
	"contorno" text NOT NULL,
	"leituras" jsonb NOT NULL,
	CONSTRAINT "agua_dos_talhoes_org_id_talhao_id_pk" PRIMARY KEY("org_id","talhao_id")
);
--> statement-breakpoint
ALTER TABLE "agua_dos_talhoes" ADD CONSTRAINT "agua_dos_talhoes_org_id_organizacoes_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizacoes"("id") ON DELETE cascade ON UPDATE no action;