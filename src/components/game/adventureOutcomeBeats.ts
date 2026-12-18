import { animationTempoMs } from "@/lib/animationTempo";
import type {
  BeatCharacterEffect,
  CurrentBeatEffects,
} from "@/lib/battle/beatCharacterEffects";
import type { Character } from "@/lib/game/character";
import type { CampRoster } from "@/lib/game/campRoster";
import type { AdventureRevealState } from "@/lib/game/adventureOutcomes";
import type { AdventureRevealStep } from "@/lib/game/adventureResolutionReveal";
import { experienceGainBeat } from "./rosterSlotAnimation";

// Display-only (Phase 17 A6c-2; the human's design): once the outcome
// text is shown, the outcomes play on the roster one at a time, each a
// beat on the dwarves it landed on (and on the spoils pouch for gold). A
// whole-party outcome is one beat on all its dwarves. Outcomes that show
// nothing (enemy points; a dwarf outcome with nobody standing) take no
// beat: they land with the next beat, or at the end. Reduced motion, and
// a resolution with nothing to show, skip straight to the end. The human
// tunes these values.
export const ADVENTURE_OUTCOME_START_DELAY_MS = animationTempoMs(400); // the outcome text → the first beat
export const ADVENTURE_OUTCOME_STEP_MS = animationTempoMs(900); // one beat
export const ADVENTURE_OUTCOME_FINISH_DELAY_MS = animationTempoMs(1200); // the last beat → done (its floater's rise)

export interface AdventureOutcomeProgress {
  // how many of the reveal's steps the shown state includes
  landedStepCount: number;
  // the step whose beat is playing, if any
  beatStepIndex: number | null;
  isFinished: boolean;
}

export type AdventureOutcomeTimelineEvent =
  | { atMs: number; timelineEventKind: "beat"; stepIndex: number }
  | { atMs: number; timelineEventKind: "finish" };

// The steps that take a beat, in order.
export function adventureOutcomeBeatStepIndexes(
  revealSteps: readonly AdventureRevealStep[],
): number[] {
  return revealSteps.flatMap((revealStep, stepIndex) => {
    const showsBeat =
      revealStep.outcome.kind === "gold"
        ? revealStep.outcome.amount !== 0
        : revealStep.affectedCharacterIds.length > 0;
    return showsBeat ? [stepIndex] : [];
  });
}

export function initialAdventureOutcomeProgress(
  stepCount: number,
  beatStepIndexes: readonly number[],
  prefersReducedMotion: boolean,
): AdventureOutcomeProgress {
  const isFinished = prefersReducedMotion || beatStepIndexes.length === 0;
  return {
    landedStepCount: isFinished ? stepCount : 0,
    beatStepIndex: null,
    isFinished,
  };
}

// The beats after the outcome text appears (times from that moment), then
// the finish. Empty when the progress starts finished.
export function adventureOutcomeTimeline(
  beatStepIndexes: readonly number[],
  prefersReducedMotion: boolean,
): AdventureOutcomeTimelineEvent[] {
  if (prefersReducedMotion || beatStepIndexes.length === 0) {
    return [];
  }
  const beatEvents: AdventureOutcomeTimelineEvent[] = beatStepIndexes.map(
    (stepIndex, beatIndex) => ({
      atMs:
        ADVENTURE_OUTCOME_START_DELAY_MS +
        beatIndex * ADVENTURE_OUTCOME_STEP_MS,
      timelineEventKind: "beat",
      stepIndex,
    }),
  );
  const lastBeatAtMs =
    ADVENTURE_OUTCOME_START_DELAY_MS +
    (beatStepIndexes.length - 1) * ADVENTURE_OUTCOME_STEP_MS;
  return [
    ...beatEvents,
    {
      atMs: lastBeatAtMs + ADVENTURE_OUTCOME_FINISH_DELAY_MS,
      timelineEventKind: "finish",
    },
  ];
}

// The progress once a timeline event has happened: a beat lands its step
// and every beatless step before it; the finish lands the rest.
export function adventureOutcomeProgressAt(
  timelineEvent: AdventureOutcomeTimelineEvent,
  stepCount: number,
): AdventureOutcomeProgress {
  return timelineEvent.timelineEventKind === "beat"
    ? {
        landedStepCount: timelineEvent.stepIndex + 1,
        beatStepIndex: timelineEvent.stepIndex,
        isFinished: false,
      }
    : { landedStepCount: stepCount, beatStepIndex: null, isFinished: true };
}

// The roster and pending gold to show for a progress.
export function shownAdventureRevealState(
  revealStateBefore: AdventureRevealState,
  revealSteps: readonly AdventureRevealStep[],
  landedStepCount: number,
): AdventureRevealState {
  return landedStepCount === 0
    ? revealStateBefore
    : revealSteps[landedStepCount - 1].revealStateAfter;
}

// A floater for an outcome the battle has no beat for.
export type AdventureCardFloater =
  | { floaterKind: "experience"; experienceGained: number; levelledUp: boolean }
  | {
      floaterKind: "statChange";
      stat: "attack" | "hp" | "armour";
      amount: number;
    };

// A card floater with the beat it belongs to (so each beat replays it).
export interface AdventureSlotFloater {
  beatKey: number;
  floater: AdventureCardFloater;
}

export interface AdventureOutcomeBeat {
  // damage and armour gains reuse the battle's beat (flashes, the shield,
  // "−N HP"), keyed by character id
  currentBeat: CurrentBeatEffects;
  cardFloaters: Readonly<Record<string, AdventureCardFloater>>;
  // the pouch's floater, for a gold outcome
  goldChange: number | null;
}

function characterById(
  campRoster: CampRoster,
  characterId: string,
): Character | undefined {
  return (
    campRoster.find((character) => character?.id === characterId) ?? undefined
  );
}

function battleBeatEffect(
  overrides: Partial<BeatCharacterEffect>,
): BeatCharacterEffect {
  return {
    isActing: false,
    armourGained: 0,
    brokenFromArmour: null,
    hpLost: 0,
    armourLost: 0,
    dealsAbilityHit: false,
    isDropped: false,
    ...overrides,
  };
}

// What one step's beat shows, from the dwarves before and after it. The
// beat key is the step index plus 1, so each beat replays.
export function adventureOutcomeBeat(
  revealStep: AdventureRevealStep,
  rosterBeforeStep: CampRoster,
  stepIndex: number,
): AdventureOutcomeBeat {
  const characterEffects: Record<string, BeatCharacterEffect> = {};
  const cardFloaters: Record<string, AdventureCardFloater> = {};
  const { outcome } = revealStep;

  for (const characterId of revealStep.affectedCharacterIds) {
    const before = characterById(rosterBeforeStep, characterId);
    const after = characterById(
      revealStep.revealStateAfter.expeditionRoster,
      characterId,
    );
    if (before === undefined || after === undefined) {
      continue;
    }
    switch (outcome.kind) {
      case "damage": {
        const armourLost = before.armour - after.armour;
        characterEffects[characterId] = battleBeatEffect({
          hpLost: before.hp - after.hp,
          armourLost,
          brokenFromArmour:
            armourLost > 0 && after.armour === 0 ? before.armour : null,
        });
        break;
      }
      case "experience": {
        const experienceBeat = experienceGainBeat(
          before.experience,
          after.experience,
        );
        if (experienceBeat.beatKind !== "none") {
          cardFloaters[characterId] = {
            floaterKind: "experience",
            experienceGained: experienceBeat.experienceGained,
            levelledUp: experienceBeat.beatKind === "levelledUp",
          };
        }
        break;
      }
      case "heal":
      case "battleStat": {
        // a change that changed nothing (full hp; a stat already at 0)
        // shows nothing
        const stat = outcome.kind === "heal" ? "hp" : outcome.stat;
        const statChange = after[stat] - before[stat];
        if (statChange === 0) {
          break;
        }
        if (stat === "armour" && statChange > 0) {
          characterEffects[characterId] = battleBeatEffect({
            armourGained: statChange,
          });
        } else {
          cardFloaters[characterId] = {
            floaterKind: "statChange",
            stat,
            amount: statChange,
          };
        }
        break;
      }
      default:
        break;
    }
  }

  return {
    currentBeat: {
      beatKey: stepIndex + 1,
      characterEffects,
      beatType: undefined,
    },
    cardFloaters,
    goldChange: outcome.kind === "gold" ? outcome.amount : null,
  };
}
