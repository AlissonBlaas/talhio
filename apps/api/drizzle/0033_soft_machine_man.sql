CREATE TABLE "escalas_sem_operador" (
	"org_id" text NOT NULL,
	"dia" text NOT NULL,
	"maquina_id" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "escalas_sem_operador_org_id_dia_maquina_id_pk" PRIMARY KEY("org_id","dia","maquina_id")
);
--> statement-breakpoint
ALTER TABLE "escalas_sem_operador" ADD CONSTRAINT "escalas_sem_operador_org_id_organizacoes_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizacoes"("id") ON DELETE cascade ON UPDATE no action;