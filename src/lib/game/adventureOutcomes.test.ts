import { describe, it, expect, vi } from "vitest";
import { buildTestCharacter } from "@/test/characterFixtures";
import type { CampRoster } from "./campRoster";
import type { Character } from "./character";
import type { CharacterAbility } from "./characterAbilities";
import type { AdventureOption, AdventureOutcome } from "./adventureEvents";
import {
  adventureOutcomesForRoll,
  applyAdventureOutcomeToNamedDwarves,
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

// deliberate test-helper rewrite: the state gains the expedition roster, a copy of the camp roster unless a test overrides it (before: campRoster only; after: campRoster and expeditionRoster, both the given roster by default) — Phase 17 A3c (the expedition roster)
// deliberate test-helper rewrite: the state has no battle-modifier list any more (before: battleModifiers: []; after: no such field) — Phase 17 A4 (enemy damage removed)
function buildOutcomeState(
  campRoster: CampRoster,
  overrides: Partial<AdventureOutcomeState> = {},
): AdventureOutcomeState {
  return {
    campRoster,
    expeditionRoster: campRoster,
    pendingGold: 0,
    enemyPointsChange: 0,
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
  // deliberate assertion rewrite: experience is permanent, so it lands on both rosters; the copy keeps its damage (before: the camp roster's front dwarf only; after: the expedition roster's front dwarf and the same dwarf in the camp roster) — Phase 17 A3c (the expedition roster)
  it("AO3: experience goes through gainExperience on both the expedition roster and the camp roster", () => {
    const woundedAlda = { ...alda, hp: 3 };

    const { nextOutcomeState, outcomeReports } = applyAdventureOutcomes(
      buildOutcomeState(partyOfThree, {
        expeditionRoster: [null, woundedAlda, null, brann, corra, null, null],
      }),
      [{ kind: "experience", target: { kind: "frontDwarf" }, amount: 2 }],
      neverChooseRandomIndex,
      noAbility,
    );

    function summary(campRoster: CampRoster) {
      const character = characterInRoster(campRoster, "alda");
      return [
        character?.experience,
        character?.attack,
        character?.hp,
        character?.maxHp,
      ];
    }

    expect({
      expedition: summary(nextOutcomeState.expeditionRoster),
      camp: summary(nextOutcomeState.campRoster),
      affected: outcomeReports.map((report) => report.affectedCharacterIds),
    }).toEqual({
      expedition: [2, 6, 5, 9],
      camp: [2, 6, 9, 9],
      affected: [["alda"]],
    });
  });

  // deliberate assertion rewrite: damage now lands on the expedition roster, and the downed dwarf is an unarmoured one, since armour absorbs adventure damage (before: Alda, armour 1, downed by 10 damage in the camp roster; after: Corra, armour 0, downed in the copy, the camp roster unchanged) — Phase 17 A3c (the expedition roster)
  it("AO4: damage takes an unarmoured dwarf down to 0 hp (downed) in the copy only, and a later front-dwarf outcome skips it", () => {
    const corraInFront: CampRoster = [
      corra,
      brann,
      null,
      null,
      null,
      null,
      null,
    ];
    const outcomes: AdventureOutcome[] = [
      { kind: "damage", target: { kind: "frontDwarf" }, amount: 10 },
      { kind: "damage", target: { kind: "frontDwarf" }, amount: 1 },
    ];

    const { nextOutcomeState, outcomeReports } = applyAdventureOutcomes(
      buildOutcomeState(corraInFront),
      outcomes,
      neverChooseRandomIndex,
      noAbility,
    );

    expect({
      corraHp: characterInRoster(nextOutcomeState.expeditionRoster, "corra")
        ?.hp,
      campRosterUnchanged: nextOutcomeState.campRoster === corraInFront,
      affected: outcomeReports.map((report) => report.affectedCharacterIds),
    }).toEqual({
      corraHp: 0,
      campRosterUnchanged: true,
      affected: [["corra"], ["brann"]],
    });
  });

  it("AO13: armour takes adventure damage first, as in battle: it breaks and the rest of the hit is lost", () => {
    // Brann has armour 3 and 5 hp; Alda armour 1 and 7 hp
    const { nextOutcomeState } = applyAdventureOutcomes(
      buildOutcomeState([brann, alda, null, null, null, null, null]),
      [
        { kind: "damage", target: { kind: "frontDwarf" }, amount: 2 },
        {
          kind: "damage",
          target: {
            kind: "bestDwarf",
            property: { kind: "stat", stat: "hp" },
          },
          amount: 5,
        },
      ],
      neverChooseRandomIndex,
      noAbility,
    );

    expect(
      ["brann", "alda"].map((characterId) => {
        const character = characterInRoster(
          nextOutcomeState.expeditionRoster,
          characterId,
        );
        return [character?.armour, character?.hp];
      }),
    ).toEqual([
      [1, 5],
      [0, 7],
    ]);
  });

  // deliberate assertion rewrite: the downed dwarf is downed in the expedition roster, which is what targeting reads (before: a downed Alda in the only roster; after: a downed Alda in the copy, the camp roster's Alda unhurt) — Phase 17 A3c (the expedition roster)
  it("AO5: a random dwarf is picked among the copy's standing dwarves only, front first, gaps and downed skipped", () => {
    const downedAlda = { ...alda, hp: 0 };
    const chooseRandomIndex = vi.fn(() => 1);

    const { outcomeReports } = applyAdventureOutcomes(
      buildOutcomeState(partyOfThree, {
        expeditionRoster: [null, downedAlda, null, brann, corra, null, null],
      }),
      [{ kind: "damage", target: { kind: "randomDwarf" }, amount: 1 }],
      chooseRandomIndex,
      noAbility,
    );

    expect({
      randomCallArguments: chooseRandomIndex.mock.calls,
      affected: outcomeReports.map((report) => report.affectedCharacterIds),
    }).toEqual({ randomCallArguments: [[2]], affected: [["corra"]] });
  });

  // deliberate assertion rewrite: nobody is standing in the expedition roster, and both rosters stay as they were (before: the one roster unchanged; after: the copy and the camp roster unchanged) — Phase 17 A3c (the expedition roster)
  it("AO6: with nobody standing in the copy, a dwarf outcome does nothing and uses no randomness", () => {
    const campParty: CampRoster = [alda, null, null, null, null, null, null];
    const downedExpedition: CampRoster = [
      { ...alda, hp: 0 },
      null,
      null,
      null,
      null,
      null,
      null,
    ];

    const { nextOutcomeState, outcomeReports } = applyAdventureOutcomes(
      buildOutcomeState(campParty, { expeditionRoster: downedExpedition }),
      [{ kind: "experience", target: { kind: "randomDwarf" }, amount: 1 }],
      neverChooseRandomIndex,
      noAbility,
    );

    expect({
      expeditionRoster: nextOutcomeState.expeditionRoster,
      campRoster: nextOutcomeState.campRoster,
      affected: outcomeReports.map((report) => report.affectedCharacterIds),
    }).toEqual({
      expeditionRoster: downedExpedition,
      campRoster: campParty,
      affected: [[]],
    });
  });

  // deliberate assertion rewrite: armour now absorbs the hit, and the result is read from the copy (before: hps [5, 0, 2] in the one roster; after: hps [7, 0, 2] in the copy, Alda's armour 1 breaking instead) — Phase 17 A3c (the expedition roster)
  it("AO7: the whole party is every standing dwarf of the copy, each getting the full amount", () => {
    const downedBrann = { ...brann, hp: 0 };

    const { nextOutcomeState, outcomeReports } = applyAdventureOutcomes(
      buildOutcomeState(partyOfThree, {
        expeditionRoster: [null, alda, null, downedBrann, corra, null, null],
      }),
      [{ kind: "damage", target: { kind: "wholeParty" }, amount: 2 }],
      neverChooseRandomIndex,
      noAbility,
    );

    expect({
      hps: ["alda", "brann", "corra"].map(
        (characterId) =>
          characterInRoster(nextOutcomeState.expeditionRoster, characterId)?.hp,
      ),
      aldaArmour: characterInRoster(nextOutcomeState.expeditionRoster, "alda")
        ?.armour,
      affected: outcomeReports.map((report) => report.affectedCharacterIds),
    }).toEqual({
      hps: [7, 0, 2],
      aldaArmour: 0,
      affected: [["alda", "corra"]],
    });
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

  // deliberate assertion rewrite: healing lands on the expedition roster (before: read from the one roster; after: read from the copy) — Phase 17 A3c (the expedition roster)
  it("AO9: heal restores hp up to max hp, in the copy", () => {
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
      characterInRoster(nextOutcomeState.expeditionRoster, "alda")?.hp,
      characterInRoster(nextOutcomeState.expeditionRoster, "brann")?.hp,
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

  // deliberate assertion rewrite: a battle stat change is now made directly on the expedition roster, and the modifier list keeps only enemy damage (before: per-dwarf playerStat modifiers; after: the copy's armour lowered, stopping at 0, and only enemyDamage modifiers) — Phase 17 A3c (the expedition roster)
  // deliberate assertion rewrite: enemy damage is gone, so only the battle stat change is checked, along with the untouched camp roster (before: a battleStat and an enemyDamage outcome, and the modifier list; after: the battleStat outcome only) — Phase 17 A4 (enemy damage removed)
  it("AO11: a battle stat change is made on the copy (attack and armour stop at 0), leaving the camp roster alone", () => {
    const { nextOutcomeState, outcomeReports } = applyAdventureOutcomes(
      buildOutcomeState(partyOfThree),
      [
        {
          kind: "battleStat",
          target: { kind: "wholeParty" },
          stat: "armour",
          amount: -1,
        },
      ],
      neverChooseRandomIndex,
      noAbility,
    );

    expect({
      armours: ["alda", "brann", "corra"].map(
        (characterId) =>
          characterInRoster(nextOutcomeState.expeditionRoster, characterId)
            ?.armour,
      ),
      campRosterUnchanged: nextOutcomeState.campRoster === partyOfThree,
      affected: outcomeReports.map((report) => report.affectedCharacterIds),
    }).toEqual({
      armours: [0, 2, 0],
      campRosterUnchanged: true,
      affected: [["alda", "brann", "corra"]],
    });
  });

  it("AO14: an hp buff raises hp and max hp; an hp curse lowers hp only, stopping at 0, past armour; an attack curse stops at 0", () => {
    const { nextOutcomeState } = applyAdventureOutcomes(
      buildOutcomeState([alda, brann, corra, null, null, null, null]),
      [
        {
          kind: "battleStat",
          target: { kind: "frontDwarf" },
          stat: "hp",
          amount: 2,
        },
        {
          kind: "battleStat",
          target: {
            kind: "bestDwarf",
            property: { kind: "stat", stat: "armour" },
          },
          stat: "hp",
          amount: -9,
        },
        {
          kind: "battleStat",
          target: {
            kind: "bestDwarf",
            property: { kind: "stat", stat: "attack" },
          },
          stat: "attack",
          amount: -10,
        },
      ],
      neverChooseRandomIndex,
      noAbility,
    );

    expect(
      ["alda", "brann", "corra"].map((characterId) => {
        const character = characterInRoster(
          nextOutcomeState.expeditionRoster,
          characterId,
        );
        return [
          character?.hp,
          character?.maxHp,
          character?.armour,
          character?.attack,
        ];
      }),
    ).toEqual([
      [9, 9, 1, 4],
      [0, 5, 3, 2],
      [4, 4, 0, 0],
    ]);
  });

  it("AO15: experience throws if the two rosters hold different dwarves in the targeted slot (a programmer error)", () => {
    expect(() =>
      applyAdventureOutcomes(
        buildOutcomeState([brann, null, null, null, null, null, null], {
          expeditionRoster: [alda, null, null, null, null, null, null],
        }),
        [{ kind: "experience", target: { kind: "frontDwarf" }, amount: 1 }],
        neverChooseRandomIndex,
        noAbility,
      ),
    ).toThrow();
  });

  // deliberate assertion rewrite: both rosters are checked for being left unchanged (before: the camp roster only; after: the camp roster and the expedition roster) — Phase 17 A3c (the expedition roster)
  // deliberate assertion rewrite: enemy damage is gone, so an enemy-points change stands in for it and the enemy-points total is checked instead of the modifier list (before: an enemyDamage outcome, battleModifiers []; after: an enemyPoints outcome, enemyPointsChange 0) — Phase 17 A4 (enemy damage removed)
  it("AO12: the state passed in is not changed", () => {
    const outcomeState = buildOutcomeState(partyOfThree);
    const rosterSnapshot = JSON.stringify(partyOfThree);

    applyAdventureOutcomes(
      outcomeState,
      [
        { kind: "damage", target: { kind: "wholeParty" }, amount: 1 },
        { kind: "experience", target: { kind: "frontDwarf" }, amount: 1 },
        {
          kind: "battleStat",
          target: { kind: "wholeParty" },
          stat: "attack",
          amount: 1,
        },
        { kind: "gold", amount: 3 },
        { kind: "enemyPoints", amount: -1 },
      ],
      neverChooseRandomIndex,
      noAbility,
    );

    expect({
      campRoster: JSON.stringify(outcomeState.campRoster),
      expeditionRoster: JSON.stringify(outcomeState.expeditionRoster),
      pendingGold: outcomeState.pendingGold,
      enemyPointsChange: outcomeState.enemyPointsChange,
    }).toEqual({
      campRoster: rosterSnapshot,
      expeditionRoster: rosterSnapshot,
      pendingGold: 0,
      enemyPointsChange: 0,
    });
  });
});

describe("applyAdventureOutcomeToNamedDwarves (Phase 17 A6c)", () => {
  it("AO16: applies one outcome to the named dwarves only, with no randomness: armour first, hp, experience, gold; enemy points change nothing shown", () => {
    const revealState = { expeditionRoster: partyOfThree, pendingGold: 1 };

    const afterDamage = applyAdventureOutcomeToNamedDwarves(
      revealState,
      { kind: "damage", target: { kind: "randomDwarf" }, amount: 2 },
      ["brann", "corra"],
      noAbility,
    );
    const afterExperience = applyAdventureOutcomeToNamedDwarves(
      revealState,
      { kind: "experience", target: { kind: "frontDwarf" }, amount: 2 },
      ["alda"],
      noAbility,
    );
    const afterGold = applyAdventureOutcomeToNamedDwarves(
      revealState,
      { kind: "gold", amount: -3 },
      [],
      noAbility,
    );
    const afterEnemyPoints = applyAdventureOutcomeToNamedDwarves(
      revealState,
      { kind: "enemyPoints", amount: 2 },
      [],
      noAbility,
    );

    function stats(campRoster: CampRoster, characterId: string) {
      const character = characterInRoster(campRoster, characterId);
      return [character?.armour, character?.hp, character?.experience];
    }

    expect({
      damage: [
        stats(afterDamage.expeditionRoster, "alda"),
        stats(afterDamage.expeditionRoster, "brann"),
        stats(afterDamage.expeditionRoster, "corra"),
      ],
      experience: stats(afterExperience.expeditionRoster, "alda"),
      goldAfterGold: afterGold.pendingGold,
      enemyPointsLeavesTheStateAlone: afterEnemyPoints === revealState,
      inputUnchanged: revealState.expeditionRoster === partyOfThree,
    }).toEqual({
      damage: [
        [1, 7, 0],
        [1, 5, 0],
        [0, 2, 0],
      ],
      experience: [1, 9, 2],
      goldAfterGold: -2,
      enemyPointsLeavesTheStateAlone: true,
      inputUnchanged: true,
    });
  });

  it("AO17: a named dwarf missing from the roster throws (a programmer error)", () => {
    expect(() =>
      applyAdventureOutcomeToNamedDwarves(
        { expeditionRoster: partyOfThree, pendingGold: 0 },
        { kind: "heal", target: { kind: "frontDwarf" }, amount: 1 },
        ["nobody"],
        noAbility,
      ),
    ).toThrow();
  });
});
