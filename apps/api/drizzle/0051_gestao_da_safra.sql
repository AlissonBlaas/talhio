CREATE TABLE "compras_de_insumo" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"insumo_id" text NOT NULL,
	"dia" text NOT NULL,
	"quantidade" double precision NOT NULL,
	"preco_unitario" double precision,
	"descricao" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "insumos" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"nome" text NOT NULL,
	"nome_busca" text NOT NULL,
	"grupo" text NOT NULL,
	"unidade" text NOT NULL,
	"sementes_por_unidade" double precision,
	"minimo" double precision,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "manejos" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"talhao_id" text NOT NULL,
	"plano_id" text,
	"tipo" text NOT NULL,
	"dia" text NOT NULL,
	"area_ha" double precision,
	"insumos" jsonb NOT NULL,
	"cultura" text,
	"produtividade_sc_ha" double precision,
	"umidade_pct" double precision,
	"observacao" text,
	"usuario_id" text,
	"autor_nome" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "compras_de_insumo" ADD CONSTRAINT "compras_de_insumo_org_id_organizacoes_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizacoes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compras_de_insumo" ADD CONSTRAINT "compras_de_insumo_insumo_id_insumos_id_fk" FOREIGN KEY ("insumo_id") REFERENCES "public"."insumos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insumos" ADD CONSTRAINT "insumos_org_id_organizacoes_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizacoes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manejos" ADD CONSTRAINT "manejos_org_id_organizacoes_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizacoes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manejos" ADD CONSTRAINT "manejos_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "compras_de_insumo_org_idx" ON "compras_de_insumo" USING btree ("org_id","insumo_id");--> statement-breakpoint
CREATE UNIQUE INDEX "insumos_org_nome_idx" ON "insumos" USING btree ("org_id","nome_busca");--> statement-breakpoint
CREATE INDEX "manejos_org_talhao_idx" ON "manejos" USING btree ("org_id","talhao_id");