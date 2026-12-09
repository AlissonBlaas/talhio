ALTER TABLE "registros_de_campo" ADD COLUMN "fotos_qtd" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE "registros_de_campo" SET "fotos_qtd" = 1 WHERE "foto_chave" IS NOT NULL;
