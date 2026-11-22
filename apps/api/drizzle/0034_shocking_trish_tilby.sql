CREATE TABLE "planos_envios" (
	"org_id" text NOT NULL,
	"plano_id" text NOT NULL,
	"talhao_id" text NOT NULL,
	"erid" text NOT NULL,
	"estado" text NOT NULL,
	"situacao" text,
	"aviso" text,
	"enviado_em" timestamp with time zone,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "planos_envios_org_id_plano_id_talhao_id_pk" PRIMARY KEY("org_id","plano_id","talhao_id")
);
--> statement-breakpoint
ALTER TABLE "planos_envios" ADD CONSTRAINT "planos_envios_org_id_organizacoes_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizacoes"("id") ON DELETE cascade ON UPDATE no action;