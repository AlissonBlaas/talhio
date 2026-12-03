CREATE TABLE "registros_de_campo" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"usuario_id" text,
	"autor_nome" text NOT NULL,
	"categoria" text NOT NULL,
	"texto" text NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"precisao_m" double precision,
	"talhao_id" text,
	"talhao_nome" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "registros_de_campo" ADD CONSTRAINT "registros_de_campo_org_id_organizacoes_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizacoes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registros_de_campo" ADD CONSTRAINT "registros_de_campo_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "registros_de_campo_org_quando" ON "registros_de_campo" USING btree ("org_id","criado_em");