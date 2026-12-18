import { describe, it, expect } from "vitest";
import { buildTestCharacter } from "@/test/characterFixtures";
import { buildFixtureCharacterShopSlots } from "@/test/characterShopFixtures";
import {
  buildTestAdventureResolution,
  buildTestExpedition,
} from "@/test/expeditionFixtures";
import { listAdventureEvents, type AdventureEvent } from "./adventureEvents";
import { adventureResolutionReveal } from "./adventureResolutionReveal";
import type { CampRoster } from "./campRoster";
import type { CharacterAbility } from "./characterAbilities";
import { chooseAdventureOption } from "./chooseAdventureOption";
import type { GameState } from "./types";

function noAbility(): CharacterAbility | undefined {
  return undefined;
}

const fixtureEvent: AdventureEvent = {
  eventId: "fixture-event",
  weight: 1,
  options: [
    {
      optionId: "brawl",
      check: { baseChancePercent: 50, bonuses: [] },
      successOutcomes: [
        { kind: "gold", amount: 3 },
        { kind: "damage", target: { kind: "wholeParty" }, amount: 1 },
        { kind: "enemyPoints", amount: -2 },
      ],
      failureOutcomes: [
        { kind: "damage", target: { kind: "frontDwarf" }, amount: 4 },
      ],
    },
  ],
};

const rosterBeforeChoice: CampRoster = [
  buildTestCharacter({ id: "dwarf-1", maxHp: 5, armour: 0 }),
  buildTestCharacter({ id: "dwarf-2", maxHp: 3, armour: 2 }),
  null,
  null,
  null,
  null,
  null,
];

function shownStats(campRoster: CampRoster) {
  return campRoster.flatMap((character) =>
    character === null ? [] : [[character.id, character.hp, character.armour]],
  );
}

describe("adventureResolutionReveal (Phase 17 A6c)", () => {
  it("AR1: folds a stored resolution from the state before the choice, one step per outcome, in order", () => {
    const { revealStateBefore, revealSteps } = adventureResolutionReveal(
      fixtureEvent,
      buildTestAdventureResolution({
        optionId: "brawl",
        optionRoll: {
          rollKind: "rolled",
          chancePercent: 50,
          rolledValue: 20,
          succeeded: true,
        },
        affectedCharacterIdsByOutcome: [[], ["dwarf-1", "dwarf-2"], []],
        expeditionRosterBeforeChoice: rosterBeforeChoice,
        pendingGoldBeforeChoice: 1,
      }),
      noAbility,
    );

    expect({
      before: [
        shownStats(revealStateBefore.expeditionRoster),
        revealStateBefore.pendingGold,
      ],
      steps: revealSteps.map((revealStep) => [
        revealStep.outcome.kind,
        revealStep.affectedCharacterIds,
        shownStats(revealStep.revealStateAfter.expeditionRoster),
        revealStep.revealStateAfter.pendingGold,
      ]),
    }).toEqual({
      before: [
        [
          ["dwarf-1", 5, 0],
          ["dwarf-2", 3, 2],
        ],
        1,
      ],
      steps: [
        [
          "gold",
          [],
          [
            ["dwarf-1", 5, 0],
            ["dwarf-2", 3, 2],
          ],
          4,
        ],
        [
          "damage",
          ["dwarf-1", "dwarf-2"],
          [
            ["dwarf-1", 4, 0],
            ["dwarf-2", 3, 1],
          ],
          4,
        ],
        [
          "enemyPoints",
          [],
          [
            ["dwarf-1", 4, 0],
            ["dwarf-2", 3, 1],
          ],
          4,
        ],
      ],
    });
  });

  it("AR2: a resolution that doesn't match its event throws (a data error)", () => {
    const matchingResolution = buildTestAdventureResolution({
      optionId: "brawl",
      optionRoll: {
        rollKind: "rolled",
        chancePercent: 50,
        rolledValue: 80,
        succeeded: false,
      },
      affectedCharacterIdsByOutcome: [["dwarf-1"]],
      expeditionRosterBeforeChoice: rosterBeforeChoice,
    });

    function doesRevealThrow(resolution: typeof matchingResolution): boolean {
      try {
        adventureResolutionReveal(fixtureEvent, resolution, noAbility);
        return false;
      } catch {
        return true;
      }
    }

    expect([
      doesRevealThrow(matchingResolution),
      doesRevealThrow({ ...matchingResolution, optionId: "flee" }),
      doesRevealThrow({
        ...matchingResolution,
        affectedCharacterIdsByOutcome: [["dwarf-1"], []],
      }),
    ]).toEqual([false, true, true]);
  });

  it("AR3: for every real event and option, across many seeds, the fold ends exactly where the server's choice ended", () => {
    const variedRoster: CampRoster = [
      buildTestCharacter({ id: "front", maxHp: 3, armour: 1, attack: 3 }),
      null,
      buildTestCharacter({
        id: "miner",
        characterTemplateId: "urist",
        experience: 3,
        maxHp: 6,
        characterClassIds: ["miner"],
      }),
      buildTestCharacter({
        id: "talker",
        characterTemplateId: "biscoff",
        maxHp: 2,
        skills: { diplomacy: 1 },
      }),
      null,
      null,
      null,
    ];

    const mismatches: string[] = [];
    let comparedChoices = 0;
    for (const adventureEvent of listAdventureEvents()) {
      for (const adventureOption of adventureEvent.options) {
        for (let adventureSeed = 0; adventureSeed < 40; adventureSeed += 1) {
          const gameState: GameState = {
            playerRoster: variedRoster,
            gold: 0,
            day: 1,
            depth: 1,
            phase: "adventurePhase",
            characterShopSlots: buildFixtureCharacterShopSlots(),
            enemyEncounter: null,
            expedition: buildTestExpedition({
              expeditionRoster: variedRoster,
              adventureEventId: adventureEvent.eventId,
              adventureSeed,
              pendingGold: 2,
            }),
            seenAdventureEventIds: [adventureEvent.eventId],
          };
          const chooseResult = chooseAdventureOption(
            gameState,
            adventureOption.optionId,
          );
          const resolution =
            chooseResult.outcome === "accepted"
              ? chooseResult.nextGameState.expedition?.resolution
              : undefined;
          if (chooseResult.outcome !== "accepted" || !resolution) {
            mismatches.push(`${adventureOption.optionId}: not accepted`);
            continue;
          }

          const { revealStateBefore, revealSteps } = adventureResolutionReveal(
            adventureEvent,
            resolution,
          );
          const revealStateAfter =
            revealSteps.at(-1)?.revealStateAfter ?? revealStateBefore;
          comparedChoices += 1;
          if (
            JSON.stringify(revealStateBefore) !==
              JSON.stringify({
                expeditionRoster: variedRoster,
                pendingGold: 2,
              }) ||
            JSON.stringify(revealStateAfter) !==
              JSON.stringify({
                expeditionRoster:
                  chooseResult.nextGameState.expedition?.expeditionRoster,
                pendingGold: chooseResult.nextGameState.expedition?.pendingGold,
              })
          ) {
            mismatches.push(
              `${adventureOption.optionId} seed ${adventureSeed}`,
            );
          }
        }
      }
    }

    expect({
      comparedSomeChoices: comparedChoices > 0,
      mismatches,
    }).toEqual({ comparedSomeChoices: true, mismatches: [] });
  });
});
