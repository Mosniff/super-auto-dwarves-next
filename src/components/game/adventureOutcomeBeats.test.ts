import { describe, it, expect } from "vitest";
import { buildTestCharacter } from "@/test/characterFixtures";
import type { AdventureOutcome } from "@/lib/game/adventureEvents";
import type { AdventureRevealStep } from "@/lib/game/adventureResolutionReveal";
import type { CampRoster } from "@/lib/game/campRoster";
import type { Character } from "@/lib/game/character";
import {
  ADVENTURE_OUTCOME_FINISH_DELAY_MS,
  ADVENTURE_OUTCOME_START_DELAY_MS,
  ADVENTURE_OUTCOME_STEP_MS,
  adventureOutcomeBeat,
  adventureOutcomeBeatStepIndexes,
  adventureOutcomeProgressAt,
  adventureOutcomeTimeline,
  initialAdventureOutcomeProgress,
  shownAdventureRevealState,
} from "./adventureOutcomeBeats";

function rosterOf(...characters: Character[]): CampRoster {
  return [...characters, ...Array(7 - characters.length).fill(null)];
}

function step(
  outcome: AdventureOutcome,
  affectedCharacterIds: string[],
  expeditionRoster: CampRoster = rosterOf(),
  pendingGold = 0,
): AdventureRevealStep {
  return {
    outcome,
    affectedCharacterIds,
    revealStateAfter: { expeditionRoster, pendingGold },
  };
}

const goldStep = step({ kind: "gold", amount: 3 }, []);
const enemyPointsStep = step({ kind: "enemyPoints", amount: 2 }, []);
const nobodyStandingStep = step(
  { kind: "damage", target: { kind: "frontDwarf" }, amount: 1 },
  [],
);
const damageStep = step(
  { kind: "damage", target: { kind: "frontDwarf" }, amount: 1 },
  ["dwarf-1"],
);

describe("adventure outcome beats (Phase 17 A6c-2)", () => {
  it("OB1: only gold and outcomes that landed on someone take a beat", () => {
    expect(
      adventureOutcomeBeatStepIndexes([
        enemyPointsStep,
        goldStep,
        nobodyStandingStep,
        damageStep,
        step({ kind: "gold", amount: 0 }, []),
      ]),
    ).toEqual([1, 3]);
  });

  it("OB2: the beats play one at a time after the start delay, then the finish; nothing to show, or reduced motion, starts finished with no timeline", () => {
    expect({
      timeline: adventureOutcomeTimeline([1, 3], false),
      initial: initialAdventureOutcomeProgress(5, [1, 3], false),
      noBeats: [
        initialAdventureOutcomeProgress(2, [], false),
        adventureOutcomeTimeline([], false),
      ],
      reducedMotion: [
        initialAdventureOutcomeProgress(5, [1, 3], true),
        adventureOutcomeTimeline([1, 3], true),
      ],
    }).toEqual({
      timeline: [
        {
          atMs: ADVENTURE_OUTCOME_START_DELAY_MS,
          timelineEventKind: "beat",
          stepIndex: 1,
        },
        {
          atMs: ADVENTURE_OUTCOME_START_DELAY_MS + ADVENTURE_OUTCOME_STEP_MS,
          timelineEventKind: "beat",
          stepIndex: 3,
        },
        {
          atMs:
            ADVENTURE_OUTCOME_START_DELAY_MS +
            ADVENTURE_OUTCOME_STEP_MS +
            ADVENTURE_OUTCOME_FINISH_DELAY_MS,
          timelineEventKind: "finish",
        },
      ],
      initial: { landedStepCount: 0, beatStepIndex: null, isFinished: false },
      noBeats: [
        { landedStepCount: 2, beatStepIndex: null, isFinished: true },
        [],
      ],
      reducedMotion: [
        { landedStepCount: 5, beatStepIndex: null, isFinished: true },
        [],
      ],
    });
  });

  it("OB3: a beat lands its step and the beatless ones before it; the finish lands them all; the shown state follows", () => {
    const before = { expeditionRoster: rosterOf(), pendingGold: 0 };
    const steps = [
      enemyPointsStep,
      step({ kind: "gold", amount: 3 }, [], rosterOf(), 3),
      enemyPointsStep,
    ];

    expect({
      atBeat: adventureOutcomeProgressAt(
        { atMs: 0, timelineEventKind: "beat", stepIndex: 1 },
        3,
      ),
      atFinish: adventureOutcomeProgressAt(
        { atMs: 0, timelineEventKind: "finish" },
        3,
      ),
      shownGold: [0, 1, 2].map(
        (landedStepCount) =>
          shownAdventureRevealState(before, steps, landedStepCount).pendingGold,
      ),
    }).toEqual({
      atBeat: { landedStepCount: 2, beatStepIndex: 1, isFinished: false },
      atFinish: { landedStepCount: 3, beatStepIndex: null, isFinished: true },
      shownGold: [0, 0, 3],
    });
  });

  it("OB4: damage reuses the battle's beat: hp lost, armour lost, and the break when armour reaches 0", () => {
    const unarmoured = buildTestCharacter({ id: "unarmoured", maxHp: 5 });
    const armoured = buildTestCharacter({ id: "armoured", armour: 2 });
    const thinlyArmoured = buildTestCharacter({ id: "thin", armour: 3 });
    const before = rosterOf(unarmoured, armoured, thinlyArmoured);
    const after = rosterOf(
      { ...unarmoured, hp: 3 },
      { ...armoured, armour: 0 },
      { ...thinlyArmoured, armour: 1 },
    );

    const beat = adventureOutcomeBeat(
      step(
        { kind: "damage", target: { kind: "wholeParty" }, amount: 2 },
        ["unarmoured", "armoured", "thin"],
        after,
      ),
      before,
      4,
    );

    expect({
      beatKey: beat.currentBeat.beatKey,
      effects: Object.fromEntries(
        Object.entries(beat.currentBeat.characterEffects).map(
          ([characterId, effect]) => [
            characterId,
            [effect.hpLost, effect.armourLost, effect.brokenFromArmour],
          ],
        ),
      ),
      cardFloaters: beat.cardFloaters,
      goldChange: beat.goldChange,
    }).toEqual({
      beatKey: 5,
      effects: {
        unarmoured: [2, 0, null],
        armoured: [0, 2, 2],
        thin: [0, 2, null],
      },
      cardFloaters: {},
      goldChange: null,
    });
  });

  it("OB5: XP, heals and stat changes float on the card (armour gains use the battle's shield instead); changes that changed nothing show nothing; gold floats on the pouch", () => {
    const alda = buildTestCharacter({ id: "alda", experience: 2, attack: 1 });
    const brann = buildTestCharacter({ id: "brann", hp: 4, attack: 0 });
    const before = rosterOf(alda, brann);

    function beatFor(outcome: AdventureOutcome, after: CampRoster) {
      return adventureOutcomeBeat(
        step(outcome, ["alda", "brann"], after),
        before,
        0,
      );
    }

    const experienceBeat = beatFor(
      { kind: "experience", target: { kind: "wholeParty" }, amount: 1 },
      rosterOf({ ...alda, experience: 3 }, { ...brann, experience: 1 }),
    );
    const attackCurseBeat = beatFor(
      {
        kind: "battleStat",
        target: { kind: "wholeParty" },
        stat: "attack",
        amount: -1,
      },
      rosterOf({ ...alda, attack: 0 }, brann),
    );
    const armourBuffBeat = beatFor(
      {
        kind: "battleStat",
        target: { kind: "wholeParty" },
        stat: "armour",
        amount: 2,
      },
      rosterOf({ ...alda, armour: 2 }, { ...brann, armour: 2 }),
    );
    const healBeat = beatFor(
      { kind: "heal", target: { kind: "wholeParty" }, amount: 2 },
      rosterOf(alda, { ...brann, hp: 6 }),
    );
    const goldBeat = adventureOutcomeBeat(
      step({ kind: "gold", amount: -2 }, []),
      before,
      1,
    );

    expect({
      experience: experienceBeat.cardFloaters,
      attackCurse: attackCurseBeat.cardFloaters,
      armourBuff: [
        armourBuffBeat.cardFloaters,
        Object.keys(armourBuffBeat.currentBeat.characterEffects).map(
          (characterId) =>
            armourBuffBeat.currentBeat.characterEffects[characterId]
              .armourGained,
        ),
      ],
      heal: healBeat.cardFloaters,
      gold: [goldBeat.goldChange, goldBeat.cardFloaters],
    }).toEqual({
      experience: {
        alda: {
          floaterKind: "experience",
          experienceGained: 1,
          levelledUp: true,
        },
        brann: {
          floaterKind: "experience",
          experienceGained: 1,
          levelledUp: false,
        },
      },
      attackCurse: {
        alda: { floaterKind: "statChange", stat: "attack", amount: -1 },
      },
      armourBuff: [{}, [2, 2]],
      heal: { brann: { floaterKind: "statChange", stat: "hp", amount: 2 } },
      gold: [-2, {}],
    });
  });
});
