-- AlterEnum
ALTER TYPE "GamePhase" ADD VALUE 'adventurePhase';

-- AlterTable
ALTER TABLE "Game" ADD COLUMN     "expedition" JSONB,
ADD COLUMN     "seenAdventureEventIds" JSONB NOT NULL DEFAULT '[]';
