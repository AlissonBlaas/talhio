ALTER TABLE "insumos" ADD COLUMN "dose_por_unidade" double precision;--> statement-breakpoint
ALTER TABLE "insumos" ADD COLUMN "apelidos" jsonb DEFAULT '[]'::jsonb NOT NULL;