CREATE TABLE "preferencias_de_notificacao" (
	"usuario_id" text PRIMARY KEY NOT NULL,
	"desligadas" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "preferencias_de_notificacao" ADD CONSTRAINT "preferencias_de_notificacao_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;