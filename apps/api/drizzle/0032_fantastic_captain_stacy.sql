CREATE TABLE "cobertura_diaria" (
	"org_id" text NOT NULL,
	"maquina_id" text NOT NULL,
	"dia" text NOT NULL,
	"talhao_id" text NOT NULL,
	"nome" text NOT NULL,
	"cel_m" double precision NOT NULL,
	"colunas" integer NOT NULL,
	"linhas" integer NOT NULL,
	"lng0" double precision NOT NULL,
	"lat0" double precision NOT NULL,
	"celulas" integer NOT NULL,
	"cobertas" integer NOT NULL,
	"repassadas" integer NOT NULL,
	"largura_m" double precision NOT NULL,
	"mapa" text NOT NULL,
	CONSTRAINT "cobertura_diaria_org_id_maquina_id_dia_talhao_id_pk" PRIMARY KEY("org_id","maquina_id","dia","talhao_id")
);
--> statement-breakpoint
ALTER TABLE "cobertura_diaria" ADD CONSTRAINT "cobertura_diaria_org_id_organizacoes_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizacoes"("id") ON DELETE cascade ON UPDATE no action;