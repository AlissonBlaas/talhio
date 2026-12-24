CREATE TABLE "boxes" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"nome" text NOT NULL,
	"maquina_id" text,
	"chave_hash" text NOT NULL,
	"versao" text,
	"ultimo_sinal" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "boxes_chave_hash_unique" UNIQUE("chave_hash")
);
--> statement-breakpoint
CREATE TABLE "leituras_da_box" (
	"box_id" text NOT NULL,
	"instante" timestamp with time zone NOT NULL,
	"org_id" text NOT NULL,
	"dur" double precision NOT NULL,
	"lat" double precision,
	"lng" double precision,
	"kmh" double precision,
	"rpm" double precision,
	"motor_s" double precision,
	"litros" double precision,
	"carga_pct" double precision,
	"temp_c" double precision,
	"tanque_pct" double precision,
	"bateria_v" double precision,
	"engate_pct" double precision,
	"em_trabalho" boolean,
	"tdf_rpm" double precision,
	"horimetro_h" double precision,
	"diesel_total_l" double precision,
	CONSTRAINT "leituras_da_box_box_id_instante_pk" PRIMARY KEY("box_id","instante")
);
--> statement-breakpoint
ALTER TABLE "boxes" ADD CONSTRAINT "boxes_org_id_organizacoes_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizacoes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leituras_da_box" ADD CONSTRAINT "leituras_da_box_box_id_boxes_id_fk" FOREIGN KEY ("box_id") REFERENCES "public"."boxes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leituras_da_box" ADD CONSTRAINT "leituras_da_box_org_id_organizacoes_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizacoes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "boxes_org_idx" ON "boxes" USING btree ("org_id");