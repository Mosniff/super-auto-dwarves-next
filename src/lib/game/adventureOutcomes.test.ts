import { describe, it, expect, vi } from "vitest";
import { buildTestCharacter } from "@/test/characterFixtures";
import type { CampRoster } from "./campRoster";
import type { Character } from "./character";
import type { CharacterAbility } from "./characterAbilities";
import type { AdventureOption, AdventureOutcome } from "./adventureEvents";
import {
  adventureOutcomesForRoll,
  applyAdventureOutcomes,
  isCharacterDowned,
  type AdventureOutcomeState,
} from "./adventureOutcomes";

function noAbility(): CharacterAbility | undefined {
  return undefined;
}

function neverChooseRandomIndex(): number {
  throw new Error("this test expects no randomness");
}

// Slot 0 is the front; slot 0 is empty here, so Alda is the front dwarf.
const alda = buildTestCharacter({
  id: "alda",
  attack: 4,
  maxHp: 7,
  armour: 1,
  skills: { mining: 1 },
});
const brann = buildTestCharacter({
  id: "brann",
  attack: 2,
  maxHp: 5,
  armour: 3,
  skills: { mining: 2 },
});
const corra = buildTestCharacter({
  id: "corra",
  attack: 6,
  maxHp: 4,
  armour: 0,
  skills: { mining: 2 },
});

function buildOutcomeState(
  campRoster: CampRoster,
  overrides: Partial<AdventureOutcomeState> = {},
): AdventureOutcomeState {
  return {
    campRoster,
    pendingGold: 0,
    enemyPointsChange: 0,
    battleModifiers: [],
    ...overrides,
  };
}

const partyOfThree: CampRoster = [null, alda, null, brann, corra, null, null];

function characterInRoster(
  campRoster: CampRoster,
  characterId: string,
): Character | undefined {
  return (
    campRoster.find((character) => character?.id === characterId) ?? undefined
  );
}

describe("isCharacterDowned", () => {
  it("AO1: a dwarf is downed at 0 hp or below, standing above", () => {
    expect([
      isCharacterDowned(buildTestCharacter({ hp: 0 })),
      isCharacterDowned(buildTestCharacter({ hp: 1 })),
    ]).toEqual([true, false]);
  });
});

describe("adventureOutcomesForRoll", () => {
  const checkedOption: AdventureOption = {
    optionId: "dig",
    check: { baseChancePercent: 50, bonuses: [] },
    successOutcomes: [{ kind: "gold", amount: 2 }],
    failureOutcomes: [{ kind: "gold", amount: -2 }],
  };

  it("AO2: a certain option or a successful roll gives the success outcomes; a failed roll the failure outcomes", () => {
    expect([
      adventureOutcomesForRoll(checkedOption, { rollKind: "certain" }),
      adventureOutcomesForRoll(checkedOption, {
        rollKind: "rolled",
        chancePercent: 50,
        rolledValue: 50,
        succeeded: true,
      }),
      adventureOutcomesForRoll(checkedOption, {
        rollKind: "rolled",
        chancePercent: 50,
        rolledValue: 51,
        succeeded: false,
      }),
    ]).toEqual([
      [{ kind: "gold", amount: 2 }],
      [{ kind: "gold", amount: 2 }],
      [{ kind: "gold", amount: -2 }],
    ]);
  });
});

describe("applyAdventureOutcomes", () => {
  it("AO3: experience goes through gainExperience (+1 attack, +1 max hp, +1 hp per point) to the front dwarf", () => {
    const { nextOutcomeState, outcomeReports } = applyAdventureOutcomes(
      buildOutcomeState(partyOfThree),
      [{ kind: "experience", target: { kind: "frontDwarf" }, amount: 2 }],
      neverChooseRandomIndex,
      noAbility,
    );

    const nextAlda = characterInRoster(nextOutcomeState.campRoster, "alda");
    expect({
      experience: nextAlda?.experience,
      attack: nextAlda?.attack,
      hp: nextAlda?.hp,
      maxHp: nextAlda?.maxHp,
      affected: outcomeReports.map((report) => report.affectedCharacterIds),
    }).toEqual({
      experience: 2,
      attack: 6,
      hp: 9,
      maxHp: 9,
      affected: [["alda"]],
    });
  });

  it("AO4: damage stops at 0 hp (downed), ignores armour, and a later front-dwarf outcome skips the downed dwarf", () => {
    const outcomes: AdventureOutcome[] = [
      { kind: "damage", target: { kind: "frontDwarf" }, amount: 10 },
      { kind: "damage", target: { kind: "frontDwarf" }, amount: 2 },
    ];

    const { nextOutcomeState, outcomeReports } = applyAdventureOutcomes(
      buildOutcomeState(partyOfThree),
      outcomes,
      neverChooseRandomIndex,
      noAbility,
    );

    expect({
      aldaHp: characterInRoster(nextOutcomeState.campRoster, "alda")?.hp,
      brannHp: characterInRoster(nextOutcomeState.campRoster, "brann")?.hp,
      brannArmour: characterInRoster(nextOutcomeState.campRoster, "brann")
        ?.armour,
      affected: outcomeReports.map((report) => report.affectedCharacterIds),
    }).toEqual({
      aldaHp: 0,
      brannHp: 3,
      brannArmour: 3,
      affected: [["alda"], ["brann"]],
    });
  });

  it("AO5: a random dwarf is picked among the standing dwarves only, front first, gaps and downed skipped", () => {
    const downedAlda = { ...alda, hp: 0 };
    const chooseRandomIndex = vi.fn(() => 1);

    const { outcomeReports } = applyAdventureOutcomes(
      buildOutcomeState([null, downedAlda, null, brann, corra, null, null]),
      [{ kind: "damage", target: { kind: "randomDwarf" }, amount: 1 }],
      chooseRandomIndex,
      noAbility,
    );

    expect({
      randomCallArguments: chooseRandomIndex.mock.calls,
      affected: outcomeReports.map((report) => report.affectedCharacterIds),
    }).toEqual({ randomCallArguments: [[2]], affected: [["corra"]] });
  });

  it("AO6: with nobody standing, a dwarf outcome does nothing and uses no randomness", () => {
    const downedParty: CampRoster = [
      { ...alda, hp: 0 },
      null,
      null,
      null,
      null,
      null,
      null,
    ];

    const { nextOutcomeState, outcomeReports } = applyAdventureOutcomes(
      buildOutcomeState(downedParty),
      [{ kind: "experience", target: { kind: "randomDwarf" }, amount: 1 }],
      neverChooseRandomIndex,
      noAbility,
    );

    expect({
      unchangedRoster: nextOutcomeState.campRoster,
      affected: outcomeReports.map((report) => report.affectedCharacterIds),
    }).toEqual({ unchangedRoster: downedParty, affected: [[]] });
  });

  it("AO7: the whole party is every standing dwarf, each getting the full amount", () => {
    const downedBrann = { ...brann, hp: 0 };

    const { nextOutcomeState, outcomeReports } = applyAdventureOutcomes(
      buildOutcomeState([null, alda, null, downedBrann, corra, null, null]),
      [{ kind: "damage", target: { kind: "wholeParty" }, amount: 2 }],
      neverChooseRandomIndex,
      noAbility,
    );

    expect({
      hps: ["alda", "brann", "corra"].map(
        (characterId) =>
          characterInRoster(nextOutcomeState.campRoster, characterId)?.hp,
      ),
      affected: outcomeReports.map((report) => report.affectedCharacterIds),
    }).toEqual({ hps: [5, 0, 2], affected: [["alda", "corra"]] });
  });

  it("AO8: the best dwarf at a skill (passives included) or a stat wins, ties going to the one nearer the front", () => {
    // Brann and Corra tie on Mining 2 (Brann is nearer the front); with the
    // injected passive, Alda's Mining becomes 1 + 5 = 6.
    const passiveForAlda = (
      character: Character,
    ): CharacterAbility | undefined =>
      character.id === "alda"
        ? {
            abilityId: "dirt-lord",
            trigger: "passive",
            skillId: "mining",
            skillBonusByLevel: [5, 5, 5, 5, 5],
          }
        : undefined;
    const bestMiner: AdventureOutcome = {
      kind: "battleStat",
      target: {
        kind: "bestDwarf",
        property: { kind: "skill", skillId: "mining" },
      },
      stat: "attack",
      amount: 1,
    };
    const strongest: AdventureOutcome = {
      kind: "battleStat",
      target: { kind: "bestDwarf", property: { kind: "stat", stat: "attack" } },
      stat: "attack",
      amount: 1,
    };

    function affectedBy(
      outcome: AdventureOutcome,
      findAbility: (character: Character) => CharacterAbility | undefined,
    ): string[][] {
      return applyAdventureOutcomes(
        buildOutcomeState(partyOfThree),
        [outcome],
        neverChooseRandomIndex,
        findAbility,
      ).outcomeReports.map((report) => report.affectedCharacterIds);
    }

    expect([
      affectedBy(bestMiner, noAbility),
      affectedBy(bestMiner, passiveForAlda),
      affectedBy(strongest, noAbility),
    ]).toEqual([[["brann"]], [["alda"]], [["corra"]]]);
  });

  it("AO9: heal restores hp up to max hp", () => {
    const woundedAlda = { ...alda, hp: 2 };
    const woundedBrann = { ...brann, hp: 4 };

    const { nextOutcomeState } = applyAdventureOutcomes(
      buildOutcomeState([
        woundedAlda,
        woundedBrann,
        null,
        null,
        null,
        null,
        null,
      ]),
      [{ kind: "heal", target: { kind: "wholeParty" }, amount: 3 }],
      neverChooseRandomIndex,
      noAbility,
    );

    expect([
      characterInRoster(nextOutcomeState.campRoster, "alda")?.hp,
      characterInRoster(nextOutcomeState.campRoster, "brann")?.hp,
    ]).toEqual([5, 5]);
  });

  it("AO10: gold and enemy points add up from the state's values, either sign", () => {
    const { nextOutcomeState } = applyAdventureOutcomes(
      buildOutcomeState(partyOfThree, { pendingGold: 1, enemyPointsChange: 1 }),
      [
        { kind: "gold", amount: 2 },
        { kind: "gold", amount: -5 },
        { kind: "enemyPoints", amount: -3 },
      ],
      neverChooseRandomIndex,
      noAbility,
    );

    expect({
      pendingGold: nextOutcomeState.pendingGold,
      enemyPointsChange: nextOutcomeState.enemyPointsChange,
    }).toEqual({ pendingGold: -2, enemyPointsChange: -2 });
  });

  it("AO11: battle stats become per-dwarf modifiers and enemy damage keeps its target, after any existing modifiers", () => {
    const { nextOutcomeState, outcomeReports } = applyAdventureOutcomes(
      buildOutcomeState(partyOfThree, {
        battleModifiers: [
          {
            modifierKind: "enemyDamage",
            target: { kind: "frontEnemy" },
            amount: 1,
          },
        ],
      }),
      [
        {
          kind: "battleStat",
          target: { kind: "wholeParty" },
          stat: "armour",
          amount: -1,
        },
        {
          kind: "enemyDamage",
          target: { kind: "randomEnemy" },
          amount: 2,
        },
      ],
      neverChooseRandomIndex,
      noAbility,
    );

    expect({
      battleModifiers: nextOutcomeState.battleModifiers,
      rosterUnchanged: nextOutcomeState.campRoster === partyOfThree,
      affected: outcomeReports.map((report) => report.affectedCharacterIds),
    }).toEqual({
      battleModifiers: [
        {
          modifierKind: "enemyDamage",
          target: { kind: "frontEnemy" },
          amount: 1,
        },
        {
          modifierKind: "playerStat",
          characterId: "alda",
          stat: "armour",
          amount: -1,
        },
        {
          modifierKind: "playerStat",
          characterId: "brann",
          stat: "armour",
          amount: -1,
        },
        {
          modifierKind: "playerStat",
          characterId: "corra",
          stat: "armour",
          amount: -1,
        },
        {
          modifierKind: "enemyDamage",
          target: { kind: "randomEnemy" },
          amount: 2,
        },
      ],
      rosterUnchanged: true,
      affected: [["alda", "brann", "corra"], []],
    });
  });

  it("AO12: the state passed in is not changed", () => {
    const outcomeState = buildOutcomeState(partyOfThree);
    const rosterSnapshot = JSON.stringify(partyOfThree);

    applyAdventureOutcomes(
      outcomeState,
      [
        { kind: "damage", target: { kind: "wholeParty" }, amount: 1 },
        { kind: "experience", target: { kind: "frontDwarf" }, amount: 1 },
        { kind: "gold", amount: 3 },
        { kind: "enemyDamage", target: { kind: "frontEnemy" }, amount: 1 },
      ],
      neverChooseRandomIndex,
      noAbility,
    );

    expect({
      roster: JSON.stringify(outcomeState.campRoster),
      pendingGold: outcomeState.pendingGold,
      battleModifiers: outcomeState.battleModifiers,
    }).toEqual({ roster: rosterSnapshot, pendingGold: 0, battleModifiers: [] });
  });
});
