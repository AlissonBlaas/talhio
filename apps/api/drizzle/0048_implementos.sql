CREATE TABLE "implementos" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"nome" text NOT NULL,
	"operacao" text NOT NULL,
	"largura_m" double precision,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "implementos_das_maquinas" (
	"org_id" text NOT NULL,
	"maquina_id" text NOT NULL,
	"desde" text NOT NULL,
	"implemento_id" text,
	"operacao" text,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "implementos_das_maquinas_org_id_maquina_id_desde_pk" PRIMARY KEY("org_id","maquina_id","desde")
);
--> statement-breakpoint
ALTER TABLE "implementos" ADD CONSTRAINT "implementos_org_id_organizacoes_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizacoes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "implementos_das_maquinas" ADD CONSTRAINT "implementos_das_maquinas_org_id_organizacoes_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizacoes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "implementos_org_idx" ON "implementos" USING btree ("org_id");