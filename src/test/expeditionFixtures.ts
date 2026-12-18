import { createEmptyCampRoster } from "@/lib/game/campRoster";
import type { AdventureResolution, Expedition } from "@/lib/game/expedition";

// Shared expedition builders (Phase 17). Same rule as characterFixtures.ts:
// the defaults are deliberately boring and must NEVER change; a test passes
// explicitly every value it depends on.
export function buildTestExpedition(
  overrides: Partial<Expedition> = {},
): Expedition {
  return {
    expeditionRoster: createEmptyCampRoster(),
    adventureEventId: "fixture-event",
    adventureSeed: 0,
    pendingGold: 0,
    enemyPointsChange: 0,
    resolution: null,
    ...overrides,
  };
}

// A resolution for tests that only need the adventure to be over.
export function buildTestAdventureResolution(
  overrides: Partial<AdventureResolution> = {},
): AdventureResolution {
  return {
    optionId: "fixture-option",
    optionRoll: { rollKind: "certain" },
    affectedCharacterIdsByOutcome: [],
    expeditionRosterBeforeChoice: createEmptyCampRoster(),
    pendingGoldBeforeChoice: 0,
    ...overrides,
  };
}
