import { describe, it, expect } from "vitest";
import { buildTestCharacter } from "@/test/characterFixtures";
import { buildFixtureCharacterShopSlots } from "@/test/characterShopFixtures";
import {
  buildTestAdventureResolution,
  buildTestExpedition,
} from "@/test/expeditionFixtures";
import type { AdventureEvent } from "./adventureEvents";
import type { CampRoster } from "./campRoster";
import type { CharacterAbility } from "./characterAbilities";
import { chooseAdventureOption } from "./chooseAdventureOption";
import { createSeededChooseRandomIndex } from "./seededRandomSource";
import type { GamePhase, GameState } from "./types";

function noAbility(): CharacterAbility | undefined {
  return undefined;
}

// A fixture event: a certain option and two that roll (one almost sure to
// fail: the chance floor is 5%).
const fixtureEvent: AdventureEvent = {
  eventId: "fixture-event",
  weight: 1,
  options: [
    {
      optionId: "rest",
      successOutcomes: [
        { kind: "gold", amount: 2 },
        { kind: "experience", target: { kind: "frontDwarf" }, amount: 1 },
      ],
      failureOutcomes: [],
    },
    {
      optionId: "gamble",
      check: { baseChancePercent: 50, bonuses: [] },
      successOutcomes: [{ kind: "gold", amount: 5 }],
      failureOutcomes: [{ kind: "gold", amount: -5 }],
    },
    {
      optionId: "long-shot",
      check: { baseChancePercent: 0, bonuses: [] },
      successOutcomes: [],
      failureOutcomes: [
        { kind: "damage", target: { kind: "randomDwarf" }, amount: 1 },
      ],
    },
  ],
};

function findFixtureEvent(
  adventureEventId: string,
): AdventureEvent | undefined {
  return adventureEventId === "fixture-event" ? fixtureEvent : undefined;
}

const fixtureCampRoster: CampRoster = [
  buildTestCharacter({ id: "dwarf-1", attack: 2, maxHp: 4 }),
  buildTestCharacter({ id: "dwarf-2" }),
  null,
  null,
  null,
  null,
  null,
];

function buildGameState(
  phase: GamePhase,
  overrides: Partial<GameState> = {},
): GameState {
  return {
    playerRoster: fixtureCampRoster,
    gold: 3,
    day: 1,
    depth: 1,
    phase,
    characterShopSlots: buildFixtureCharacterShopSlots(),
    enemyEncounter: null,
    expedition:
      phase === "campPhase"
        ? null
        : buildTestExpedition({
            expeditionRoster: fixtureCampRoster,
            adventureEventId: "fixture-event",
            adventureSeed: 17,
          }),
    seenAdventureEventIds: ["fixture-event"],
    ...overrides,
  };
}

function choose(gameState: GameState, optionId: string) {
  return chooseAdventureOption(
    gameState,
    optionId,
    noAbility,
    findFixtureEvent,
  );
}

describe("chooseAdventureOption", () => {
  it("CO1: rejects outside an adventure, a second choice and an unknown option", () => {
    const resolvedGameState = buildGameState("adventurePhase", {
      expedition: buildTestExpedition({
        expeditionRoster: fixtureCampRoster,
        adventureEventId: "fixture-event",
        resolution: buildTestAdventureResolution(),
      }),
    });

    expect([
      choose(buildGameState("campPhase"), "rest"),
      choose({ ...resolvedGameState, phase: "battlePhase" }, "rest"),
      choose(resolvedGameState, "rest"),
      choose(buildGameState("adventurePhase"), "no-such-option"),
    ]).toEqual([
      { outcome: "rejected", rejectionReason: "notInAdventure" },
      { outcome: "rejected", rejectionReason: "notInAdventure" },
      { outcome: "rejected", rejectionReason: "alreadyChosen" },
      { outcome: "rejected", rejectionReason: "unknownOption" },
    ]);
  });

  it("CO2: throws for a stored event that doesn't exist (a data error)", () => {
    expect(() =>
      choose(
        buildGameState("adventurePhase", {
          expedition: buildTestExpedition({ adventureEventId: "missing" }),
        }),
        "rest",
      ),
    ).toThrow();
  });

  // deliberate assertion rewrite: the resolution also keeps the expedition roster and pending gold from before the choice (before: optionId, optionRoll, affectedCharacterIdsByOutcome; after: also expeditionRosterBeforeChoice: the fixture roster, pendingGoldBeforeChoice: 0) — Phase 17 A6c-1
  it("CO3: a certain option applies its success outcomes: experience on both rosters, pending gold, and the resolution", () => {
    const chooseResult = choose(buildGameState("adventurePhase"), "rest");
    if (chooseResult.outcome !== "accepted") {
      throw new Error("expected the choice to be accepted");
    }
    const { nextGameState } = chooseResult;

    expect({
      campFrontExperience: nextGameState.playerRoster[0]?.experience,
      expeditionFrontExperience:
        nextGameState.expedition?.expeditionRoster[0]?.experience,
      pendingGold: nextGameState.expedition?.pendingGold,
      gold: nextGameState.gold,
      resolution: nextGameState.expedition?.resolution,
    }).toEqual({
      campFrontExperience: 1,
      expeditionFrontExperience: 1,
      pendingGold: 2,
      gold: 3,
      resolution: {
        optionId: "rest",
        optionRoll: { rollKind: "certain" },
        affectedCharacterIdsByOutcome: [[], ["dwarf-1"]],
        expeditionRosterBeforeChoice: fixtureCampRoster,
        pendingGoldBeforeChoice: 0,
      },
    });
  });

  // deliberate assertion rewrite: the resolution also keeps the expedition roster and pending gold from before the choice (before: optionId, optionRoll, affectedCharacterIdsByOutcome; after: also expeditionRosterBeforeChoice: the fixture roster, pendingGoldBeforeChoice: 0) — Phase 17 A6c-1
  it("CO4: a check is rolled from the stored seed: the same seed always gives the same roll, and its outcomes follow it", () => {
    const seededSource = createSeededChooseRandomIndex(17);
    const expectedRolledValue = seededSource(100) + 1;
    const expectedSuccess = expectedRolledValue <= 50;

    const firstResult = choose(buildGameState("adventurePhase"), "gamble");
    const secondResult = choose(buildGameState("adventurePhase"), "gamble");
    if (firstResult.outcome !== "accepted") {
      throw new Error("expected the choice to be accepted");
    }

    expect({
      sameAsSecond:
        JSON.stringify(firstResult) === JSON.stringify(secondResult),
      resolution: firstResult.nextGameState.expedition?.resolution,
      pendingGold: firstResult.nextGameState.expedition?.pendingGold,
    }).toEqual({
      sameAsSecond: true,
      resolution: {
        optionId: "gamble",
        optionRoll: {
          rollKind: "rolled",
          chancePercent: 50,
          rolledValue: expectedRolledValue,
          succeeded: expectedSuccess,
        },
        affectedCharacterIdsByOutcome: [[]],
        expeditionRosterBeforeChoice: fixtureCampRoster,
        pendingGoldBeforeChoice: 0,
      },
      pendingGold: expectedSuccess ? 5 : -5,
    });
  });

  it("CO5: random targets come from the same seeded source, after the roll, and damage lands on the expedition roster only", () => {
    // seed 17: find what the source gives for the roll, then for a pick
    // among the two standing dwarves
    const seededSource = createSeededChooseRandomIndex(17);
    const rolledValue = seededSource(100) + 1;
    const pickedSlotIndex = seededSource(2);

    const chooseResult = choose(buildGameState("adventurePhase"), "long-shot");
    if (chooseResult.outcome !== "accepted") {
      throw new Error("expected the choice to be accepted");
    }
    const { nextGameState } = chooseResult;
    const pickedDwarfId = fixtureCampRoster[pickedSlotIndex]?.id;

    // the chance is the 5% floor; seed 17 doesn't roll that low
    expect({
      rolledAboveTheChance: rolledValue > 5,
      affected:
        nextGameState.expedition?.resolution?.affectedCharacterIdsByOutcome,
      campRosterUnchanged: nextGameState.playerRoster === fixtureCampRoster,
    }).toEqual({
      rolledAboveTheChance: true,
      affected: [[pickedDwarfId]],
      campRosterUnchanged: true,
    });
  });

  it("CO6: the state passed in is not changed", () => {
    const gameState = buildGameState("adventurePhase");
    const gameStateSnapshot = JSON.stringify(gameState);

    choose(gameState, "rest");
    choose(gameState, "long-shot");

    expect(JSON.stringify(gameState)).toBe(gameStateSnapshot);
  });
});
