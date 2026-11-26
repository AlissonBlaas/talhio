CREATE TABLE "caminho_diario" (
	"org_id" text NOT NULL,
	"maquina_id" text NOT NULL,
	"dia" text NOT NULL,
	"trechos" jsonb NOT NULL,
	"pontos" integer NOT NULL,
	CONSTRAINT "caminho_diario_org_id_maquina_id_dia_pk" PRIMARY KEY("org_id","maquina_id","dia")
);
--> statement-breakpoint
ALTER TABLE "caminho_diario" ADD CONSTRAINT "caminho_diario_org_id_organizacoes_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizacoes"("id") ON DELETE cascade ON UPDATE no action;