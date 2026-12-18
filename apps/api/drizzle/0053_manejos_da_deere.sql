CREATE TABLE "manejos_da_deere" (
	"org_id" text NOT NULL,
	"operacao_id" text NOT NULL,
	"talhao_deere_id" text NOT NULL,
	"tipo" text NOT NULL,
	"dia" text NOT NULL,
	"dia_fim" text,
	"modificado_em" text,
	"cultura" text,
	"area_ha" double precision,
	"insumos" jsonb NOT NULL,
	"produtividade_kg_ha" double precision,
	"umidade_pct" double precision,
	"maquina_ids" jsonb NOT NULL,
	"operadores" jsonb NOT NULL,
	"com_totais" boolean NOT NULL,
	"lido_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "manejos_da_deere_org_id_operacao_id_pk" PRIMARY KEY("org_id","operacao_id")
);
--> statement-breakpoint
ALTER TABLE "manejos_da_deere" ADD CONSTRAINT "manejos_da_deere_org_id_organizacoes_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizacoes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "manejos_da_deere_org_dia_idx" ON "manejos_da_deere" USING btree ("org_id","dia");