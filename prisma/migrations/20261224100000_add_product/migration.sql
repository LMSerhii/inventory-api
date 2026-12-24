-- CreateEnum
CREATE TYPE "Unit" AS ENUM ('PIECE', 'KILOGRAM', 'LITRE', 'METRE');

-- CreateTable
CREATE TABLE "Product" (
    "id" UUID NOT NULL,
    -- Orders names alphabetically; the database default orders them by character code.
    -- The Prisma schema cannot express this collation.
    "name" TEXT COLLATE "und-x-icu" NOT NULL,
    "sku" TEXT NOT NULL,
    "unit" "Unit" NOT NULL,
    "balance" DECIMAL(15,3) NOT NULL DEFAULT 0,
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Product_sku_key" ON "Product"("sku");

-- The Balance is never negative (ADR-0003). The Prisma schema cannot express this constraint.
ALTER TABLE "Product" ADD CONSTRAINT "Product_balance_check" CHECK ("balance" >= 0);
