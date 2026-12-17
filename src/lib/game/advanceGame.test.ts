import { describe, it, expect } from "vitest";
import { advanceGame } from "./advanceGame";
import type { GamePhase, GameState } from "./types";
import type { Character } from "./character";
import type { CampRoster } from "./campRoster";
import { CAMP_STARTING_GOLD } from "./campState";
import {
  buildFixtureCharacterShopRollingSources,
  buildFixtureCharacterShopSlots,
  buildOfferingCharacterShopSlot,
  LOCKED_CHARACTER_SHOP_SLOT,
  SOLD_CHARACTER_SHOP_SLOT,
} from "@/test/characterShopFixtures";
import { buildTestCharacter } from "@/test/characterFixtures";
import { buildTestEnemyEncounter } from "@/test/enemyEncounterFixtures";
import { buildPlaceholderEnemyEncounter } from "./dummyEnemyRoster";
import {
  buildTestAdventureResolution,
  buildTestExpedition,
} from "@/test/expeditionFixtures";
import { chooseAdventureOption } from "./chooseAdventureOption";
import { findAdventureEvent } from "./adventureEvents";

// Arbitrary fixture value — starting gold is not yet specified.
const FIXTURE_GOLD = 10;

function buildFixtureCampRoster(): CampRoster {
  // mechanical refactor: replaced with buildTestCharacter
  const fixtureCharacter: Character = buildTestCharacter({
    id: "fixture-dwarf-1",
    name: "Fixture Dwarf",
    attack: 3,
    hp: 5,
    maxHp: 5,
    characterTemplateId: "fixture-dwarf",
    tier: 1,
    characterClassIds: ["warrior"],
    experience: 0,
  });

  return [fixtureCharacter, null, null, null, null, null, null];
}

// deliberate test-helper rewrite: the state gains the expedition (a resolved one over the fixture roster in adventurePhase and battlePhase, null in camp) and an empty seen list (before: neither; after: expedition by phase, seenAdventureEventIds: []) — Phase 17
function buildFixtureGameState(
  phase: GamePhase,
  day: number,
  overrides: Partial<GameState> = {},
): GameState {
  return {
    expedition:
      phase === "campPhase"
        ? null
        : buildTestExpedition({
            expeditionRoster: buildFixtureCampRoster(),
            resolution: buildTestAdventureResolution(),
          }),
    seenAdventureEventIds: [],
    playerRoster: buildFixtureCampRoster(),
    gold: FIXTURE_GOLD,
    day,
    depth: day,
    phase,
    characterShopSlots: buildFixtureCharacterShopSlots(),
    enemyEncounter: null,
    ...overrides,
  };
}

describe("advanceGame", () => {
  // deliberate assertion rewrite: camp now leads to the adventure (before: "…into battlePhase…", phase "battlePhase"; after: "…into adventurePhase…", phase "adventurePhase") — Phase 17
  it("moves a campPhase game into adventurePhase without changing the day", () => {
    const campPhaseGameState = buildFixtureGameState("campPhase", 1);

    const nextGameState = advanceGame(
      campPhaseGameState,
      buildFixtureCharacterShopRollingSources().characterShopRollingSources,
    );

    expect(nextGameState.phase).toBe("adventurePhase");
    expect(nextGameState.day).toBe(1);
  });

  it("moves a battlePhase game back to campPhase and increments the day", () => {
    const battlePhaseGameState = buildFixtureGameState("battlePhase", 1);

    const nextGameState = advanceGame(
      battlePhaseGameState,
      buildFixtureCharacterShopRollingSources().characterShopRollingSources,
    );

    expect(nextGameState.phase).toBe("campPhase");
    expect(nextGameState.day).toBe(2);
  });

  it("carries the roster and gold into battle, and the roster back to camp", () => {
    const campPhaseGameState = buildFixtureGameState("campPhase", 1);
    const nextFromCampPhase = advanceGame(
      campPhaseGameState,
      buildFixtureCharacterShopRollingSources().characterShopRollingSources,
    );

    expect(nextFromCampPhase.playerRoster).toEqual(
      campPhaseGameState.playerRoster,
    );
    expect(nextFromCampPhase.gold).toBe(campPhaseGameState.gold);

    const battlePhaseGameState = buildFixtureGameState("battlePhase", 1);
    const nextFromBattlePhase = advanceGame(
      battlePhaseGameState,
      buildFixtureCharacterShopRollingSources().characterShopRollingSources,
    );

    expect(nextFromBattlePhase.playerRoster).toEqual(
      battlePhaseGameState.playerRoster,
    );
  });

  it("sets gold to CAMP_STARTING_GOLD when returning to camp, discarding unspent gold", () => {
    const battlePhaseGameState = buildFixtureGameState("battlePhase", 1, {
      gold: 4,
    });

    const nextGameState = advanceGame(
      battlePhaseGameState,
      buildFixtureCharacterShopRollingSources().characterShopRollingSources,
    );

    expect(nextGameState.gold).toBe(CAMP_STARTING_GOLD);
  });

  it("sets gold to CAMP_STARTING_GOLD when returning to camp with no gold left", () => {
    const battlePhaseGameState = buildFixtureGameState("battlePhase", 1, {
      gold: 0,
    });

    const nextGameState = advanceGame(
      battlePhaseGameState,
      buildFixtureCharacterShopRollingSources().characterShopRollingSources,
    );

    expect(nextGameState.gold).toBe(CAMP_STARTING_GOLD);
  });

  it("does not mutate the input game state", () => {
    const campPhaseGameState = buildFixtureGameState("campPhase", 1);
    const campPhaseGameStateClone = structuredClone(campPhaseGameState);
    advanceGame(
      campPhaseGameState,
      buildFixtureCharacterShopRollingSources().characterShopRollingSources,
    );
    expect(campPhaseGameState).toEqual(campPhaseGameStateClone);

    const battlePhaseGameState = buildFixtureGameState("battlePhase", 1);
    const battlePhaseGameStateClone = structuredClone(battlePhaseGameState);
    advanceGame(
      battlePhaseGameState,
      buildFixtureCharacterShopRollingSources().characterShopRollingSources,
    );
    expect(battlePhaseGameState).toEqual(battlePhaseGameStateClone);
  });

  // deliberate assertion rewrite: a loop is now camp, adventure (choosing the stored event's first option), battle (before: four advances; after: per loop, an advance, a choice, then two advances) — Phase 17
  it("a new game advanced through two full loops ends in campPhase on day 3", () => {
    const shopSources =
      buildFixtureCharacterShopRollingSources().characterShopRollingSources;

    function chooseFirstOption(adventureGameState: GameState): GameState {
      const adventureEvent = findAdventureEvent(
        adventureGameState.expedition?.adventureEventId ?? "",
      );
      const chooseResult = chooseAdventureOption(
        adventureGameState,
        adventureEvent?.options[0].optionId ?? "",
      );
      if (chooseResult.outcome !== "accepted") {
        throw new Error("the fixture choice must be accepted");
      }
      return chooseResult.nextGameState;
    }

    function playOneLoop(campGameState: GameState): GameState {
      const adventureGameState = advanceGame(campGameState, shopSources);
      const battleGameState = advanceGame(
        chooseFirstOption(adventureGameState),
        shopSources,
      );
      return advanceGame(battleGameState, shopSources);
    }

    const afterTwoLoops = playOneLoop(
      playOneLoop(buildFixtureGameState("campPhase", 1)),
    );

    expect([afterTwoLoops.phase, afterTwoLoops.day]).toEqual(["campPhase", 3]);
  });

  it("A1: re-rolls the shop when returning to camp, keeping the open-slot count", () => {
    const campPhaseGameState = buildFixtureGameState("campPhase", 1);
    const { characterShopRollingSources, recordedOptionCounts } =
      buildFixtureCharacterShopRollingSources();

    const nextGameState = advanceGame(campPhaseGameState, characterShopRollingSources);

    expect(nextGameState.characterShopSlots).toEqual(buildFixtureCharacterShopSlots());
    expect(recordedOptionCounts).toEqual([]);
  });

  it("A2: re-rolls every open slot (sold or offering), keeping the open-slot count", () => {
    const battlePhaseGameState = buildFixtureGameState("battlePhase", 1, {
      characterShopSlots: [
        SOLD_CHARACTER_SHOP_SLOT,
        buildOfferingCharacterShopSlot("fixture-dwarf-one"),
        buildOfferingCharacterShopSlot("fixture-dwarf-two"),
        LOCKED_CHARACTER_SHOP_SLOT,
        LOCKED_CHARACTER_SHOP_SLOT,
        LOCKED_CHARACTER_SHOP_SLOT,
        LOCKED_CHARACTER_SHOP_SLOT,
        LOCKED_CHARACTER_SHOP_SLOT,
      ],
    });
    const { characterShopRollingSources, recordedOptionCounts } =
      buildFixtureCharacterShopRollingSources([0, 1, 0]);

    const nextGameState = advanceGame(battlePhaseGameState, characterShopRollingSources);

    expect(nextGameState.characterShopSlots).toEqual([
      buildOfferingCharacterShopSlot("fixture-dwarf-one"),
      buildOfferingCharacterShopSlot("fixture-dwarf-two"),
      buildOfferingCharacterShopSlot("fixture-dwarf-one"),
      LOCKED_CHARACTER_SHOP_SLOT,
      LOCKED_CHARACTER_SHOP_SLOT,
      LOCKED_CHARACTER_SHOP_SLOT,
      LOCKED_CHARACTER_SHOP_SLOT,
      LOCKED_CHARACTER_SHOP_SLOT,
    ]);
    expect(recordedOptionCounts).toEqual([2, 2, 2]);
  });

  it("A3: re-rolls all sold slots when every slot was open", () => {
    const battlePhaseGameState = buildFixtureGameState("battlePhase", 1, {
      characterShopSlots: [
        SOLD_CHARACTER_SHOP_SLOT,
        SOLD_CHARACTER_SHOP_SLOT,
        SOLD_CHARACTER_SHOP_SLOT,
        SOLD_CHARACTER_SHOP_SLOT,
        LOCKED_CHARACTER_SHOP_SLOT,
        LOCKED_CHARACTER_SHOP_SLOT,
        LOCKED_CHARACTER_SHOP_SLOT,
        LOCKED_CHARACTER_SHOP_SLOT,
      ],
    });
    const { characterShopRollingSources, recordedOptionCounts } =
      buildFixtureCharacterShopRollingSources([]);

    const nextGameState = advanceGame(battlePhaseGameState, characterShopRollingSources);

    expect(nextGameState.characterShopSlots).toEqual([
      buildOfferingCharacterShopSlot("fixture-dwarf-one"),
      buildOfferingCharacterShopSlot("fixture-dwarf-one"),
      buildOfferingCharacterShopSlot("fixture-dwarf-one"),
      buildOfferingCharacterShopSlot("fixture-dwarf-one"),
      LOCKED_CHARACTER_SHOP_SLOT,
      LOCKED_CHARACTER_SHOP_SLOT,
      LOCKED_CHARACTER_SHOP_SLOT,
      LOCKED_CHARACTER_SHOP_SLOT,
    ]);
    expect(recordedOptionCounts).toEqual([2, 2, 2, 2]);
  });

  const fixturePennyPincherAbility = {
    abilityId: "penny-pincher",
    trigger: "onCampStart",
    goldByLevel: [2, 3, 5, 7, 11],
  } as const;

  function findFixturePennyPincherAbility(character: Character) {
    return character.characterTemplateId === "fixture-pincher"
      ? fixturePennyPincherAbility
      : undefined;
  }

  function buildFixturePennyPincherCampRoster(): CampRoster {
    return [
      buildTestCharacter({
        id: "fixture-pincher-1",
        name: "Norbin",
        characterTemplateId: "fixture-pincher",
        experience: 3,
      }),
      null,
      null,
      null,
      null,
      null,
      null,
    ];
  }

  it("AG1: returning to camp fires onCampStart abilities: gold is the starting gold plus what they add", () => {
    const battlePhaseGameState = buildFixtureGameState("battlePhase", 1, {
      playerRoster: buildFixturePennyPincherCampRoster(),
    });

    const nextGameState = advanceGame(
      battlePhaseGameState,
      buildFixtureCharacterShopRollingSources().characterShopRollingSources,
      findFixturePennyPincherAbility,
    );

    expect(nextGameState.gold).toBe(CAMP_STARTING_GOLD + 3);
  });

  it("AG2: going from camp to battle fires nothing", () => {
    const campPhaseGameState = buildFixtureGameState("campPhase", 1, {
      gold: 7,
      playerRoster: buildFixturePennyPincherCampRoster(),
    });

    const nextGameState = advanceGame(
      campPhaseGameState,
      buildFixtureCharacterShopRollingSources().characterShopRollingSources,
      findFixturePennyPincherAbility,
    );

    expect(nextGameState.gold).toBe(7);
  });

  it("AG1: returning to camp clears the stored enemy encounter", () => {
    const battlePhaseGameState = buildFixtureGameState("battlePhase", 1, {
      enemyEncounter: buildTestEnemyEncounter(),
    });

    const nextGameState = advanceGame(
      battlePhaseGameState,
      buildFixtureCharacterShopRollingSources().characterShopRollingSources,
    );

    expect(nextGameState.enemyEncounter).toBeNull();
  });

  it("AG2: returning to camp increments the depth; entering battle leaves it unchanged", () => {
    const shopSources =
      buildFixtureCharacterShopRollingSources().characterShopRollingSources;

    expect({
      intoBattle: advanceGame(
        buildFixtureGameState("campPhase", 3, { depth: 3 }),
        shopSources,
      ).depth,
      backToCamp: advanceGame(
        buildFixtureGameState("battlePhase", 3, {
          depth: 3,
          enemyEncounter: buildTestEnemyEncounter(),
        }),
        shopSources,
      ).depth,
    }).toEqual({ intoBattle: 3, backToCamp: 4 });
  });

  // deliberate assertion rewrite: the battle is now entered from the adventure, so the encounter comes from the state leaving the adventure (before: from a campPhase state; after: from a resolved adventurePhase state) — Phase 17
  it("AG3: entering battle stores the encounter created from the state leaving the adventure", () => {
    const adventurePhaseGameState = buildFixtureGameState("adventurePhase", 2, {
      depth: 2,
    });
    const createdEnemyEncounter = buildTestEnemyEncounter({
      enemyFactionId: "kobold",
      battleSeed: 7,
    });
    const receivedGameStates: GameState[] = [];

    const nextGameState = advanceGame(
      adventurePhaseGameState,
      buildFixtureCharacterShopRollingSources().characterShopRollingSources,
      undefined,
      (enteringGameState) => {
        receivedGameStates.push(enteringGameState);
        return createdEnemyEncounter;
      },
    );

    expect({
      storedEnemyEncounter: nextGameState.enemyEncounter,
      receivedGameStates,
    }).toEqual({
      storedEnemyEncounter: createdEnemyEncounter,
      receivedGameStates: [adventurePhaseGameState],
    });
  });

  it("AG4: returning to camp never creates an encounter", () => {
    const receivedGameStates: GameState[] = [];

    advanceGame(
      buildFixtureGameState("battlePhase", 2, {
        enemyEncounter: buildTestEnemyEncounter(),
      }),
      buildFixtureCharacterShopRollingSources().characterShopRollingSources,
      undefined,
      (enteringGameState) => {
        receivedGameStates.push(enteringGameState);
        return buildTestEnemyEncounter();
      },
    );

    expect(receivedGameStates).toEqual([]);
  });

  // deliberate assertion rewrite: the battle is now entered from the adventure (before: advancing a campPhase state; after: advancing a resolved adventurePhase state) — Phase 17
  it("AG5: with no encounter creator, entering battle stores the seed-0 placeholder (the fixture default)", () => {
    const nextGameState = advanceGame(
      buildFixtureGameState("adventurePhase", 1),
      buildFixtureCharacterShopRollingSources().characterShopRollingSources,
    );

    expect(nextGameState.enemyEncounter).toEqual(
      buildPlaceholderEnemyEncounter(0),
    );
  });

  it("AV1: setting out starts the expedition from the adventure start: a copy of the camp roster, the event and seed, nothing pending, unresolved; the seen list is the start's (Phase 17)", () => {
    const campPhaseGameState = buildFixtureGameState("campPhase", 1, {
      seenAdventureEventIds: ["earlier-event"],
    });
    const receivedGameStates: GameState[] = [];

    const nextGameState = advanceGame(
      campPhaseGameState,
      buildFixtureCharacterShopRollingSources().characterShopRollingSources,
      undefined,
      undefined,
      (enteringGameState) => {
        receivedGameStates.push(enteringGameState);
        return {
          adventureEventId: "placeholder-toll-bridge",
          nextSeenAdventureEventIds: ["earlier-event", "placeholder-toll-bridge"],
          adventureSeed: 42,
        };
      },
    );

    expect({
      phase: nextGameState.phase,
      expedition: nextGameState.expedition,
      rosterIsACopy:
        nextGameState.expedition?.expeditionRoster !==
        campPhaseGameState.playerRoster,
      seenAdventureEventIds: nextGameState.seenAdventureEventIds,
      enemyEncounter: nextGameState.enemyEncounter,
      receivedGameStates,
    }).toEqual({
      phase: "adventurePhase",
      expedition: buildTestExpedition({
        expeditionRoster: buildFixtureCampRoster(),
        adventureEventId: "placeholder-toll-bridge",
        adventureSeed: 42,
      }),
      rosterIsACopy: true,
      seenAdventureEventIds: ["earlier-event", "placeholder-toll-bridge"],
      enemyEncounter: null,
      receivedGameStates: [campPhaseGameState],
    });
  });

  it("AV2: with no adventure start, setting out picks with the fixture default (the first pick, seed 0)", () => {
    const nextGameState = advanceGame(
      buildFixtureGameState("campPhase", 1),
      buildFixtureCharacterShopRollingSources().characterShopRollingSources,
    );

    expect({
      adventureEventId: nextGameState.expedition?.adventureEventId,
      adventureSeed: nextGameState.expedition?.adventureSeed,
      seenAdventureEventIds: nextGameState.seenAdventureEventIds,
    }).toEqual({
      adventureEventId: "placeholder-collapsed-tunnel",
      adventureSeed: 0,
      seenAdventureEventIds: ["placeholder-collapsed-tunnel"],
    });
  });

  it("AV3: leaving an adventure with no option chosen throws (the handler refuses it first)", () => {
    expect(() =>
      advanceGame(
        buildFixtureGameState("adventurePhase", 1, {
          expedition: buildTestExpedition({
            expeditionRoster: buildFixtureCampRoster(),
          }),
        }),
        buildFixtureCharacterShopRollingSources().characterShopRollingSources,
      ),
    ).toThrow();
  });

  it("AV4: entering battle keeps the expedition", () => {
    const adventurePhaseGameState = buildFixtureGameState("adventurePhase", 1);

    const nextGameState = advanceGame(
      adventurePhaseGameState,
      buildFixtureCharacterShopRollingSources().characterShopRollingSources,
    );

    expect({
      phase: nextGameState.phase,
      expedition: nextGameState.expedition,
    }).toEqual({
      phase: "battlePhase",
      expedition: adventurePhaseGameState.expedition,
    });
  });

  it("AV5: returning to camp discards the expedition and adds its pending gold to the starting gold and camp-start gold, never below 0", () => {
    function campGoldAfter(pendingGold: number): number {
      return advanceGame(
        buildFixtureGameState("battlePhase", 1, {
          playerRoster: buildFixturePennyPincherCampRoster(),
          expedition: buildTestExpedition({
            expeditionRoster: buildFixturePennyPincherCampRoster(),
            resolution: buildTestAdventureResolution(),
            pendingGold,
          }),
        }),
        buildFixtureCharacterShopRollingSources().characterShopRollingSources,
        findFixturePennyPincherAbility,
      ).gold;
    }

    const nextGameState = advanceGame(
      buildFixtureGameState("battlePhase", 1),
      buildFixtureCharacterShopRollingSources().characterShopRollingSources,
    );

    // Penny Pincher at level 2 (experience 3) adds 3
    expect({
      expedition: nextGameState.expedition,
      goldWithPendingGain: campGoldAfter(2),
      goldWithPendingLoss: campGoldAfter(-5),
      goldWithAHugeLoss: campGoldAfter(-40),
    }).toEqual({
      expedition: null,
      goldWithPendingGain: CAMP_STARTING_GOLD + 3 + 2,
      goldWithPendingLoss: CAMP_STARTING_GOLD + 3 - 5,
      goldWithAHugeLoss: 0,
    });
  });
});
