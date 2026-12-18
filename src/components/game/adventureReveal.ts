import { animationTempoMs } from "@/lib/animationTempo";
import type { AdventureOptionRoll } from "@/lib/game/adventureOdds";

// Display-only timing and dice faces for the adventure's reveal (Phase 17
// A6b; the human's design, from the mockup): after an option is chosen
// (and again on every load), two ten-sided dice tumble and land on the
// roll (tens and units; 00 and 0 is 100), the target shows beside them, a
// SUCCESS / FAILED stamp lands, then the outcome text. An option with no
// check, and any reveal under reduced motion, goes straight to the end
// (the human's call for the first; Claude's default for the second). The
// human tunes these values.
export const ADVENTURE_REVEAL_START_DELAY_MS = animationTempoMs(250); // dice at rest before they tumble
export const ADVENTURE_REVEAL_TUMBLE_MS = animationTempoMs(1200); // the tumble, faces flickering
export const ADVENTURE_REVEAL_STAMP_DELAY_MS = animationTempoMs(400); // landed → the stamp
export const ADVENTURE_REVEAL_TEXT_DELAY_MS = animationTempoMs(500); // the stamp → the outcome text
export const ADVENTURE_DICE_FLICKER_MS = animationTempoMs(70); // one flicker of the faces while tumbling

export type AdventureRevealStage =
  "waiting" | "tumbling" | "landed" | "stamped" | "settled";

const ADVENTURE_REVEAL_STAGE_ORDER: readonly AdventureRevealStage[] = [
  "waiting",
  "tumbling",
  "landed",
  "stamped",
  "settled",
];

export interface AdventureRevealTimelineEvent {
  atMs: number;
  stage: AdventureRevealStage;
}

export function initialAdventureRevealStage(
  rollKind: AdventureOptionRoll["rollKind"],
  prefersReducedMotion: boolean,
): AdventureRevealStage {
  return rollKind === "certain" || prefersReducedMotion ? "settled" : "waiting";
}

// The stages after the initial one, each with when it starts (from the
// reveal's start). Empty when the reveal starts settled.
export function adventureRevealTimeline(
  rollKind: AdventureOptionRoll["rollKind"],
  prefersReducedMotion: boolean,
): AdventureRevealTimelineEvent[] {
  if (
    initialAdventureRevealStage(rollKind, prefersReducedMotion) === "settled"
  ) {
    return [];
  }
  const tumblingAtMs = ADVENTURE_REVEAL_START_DELAY_MS;
  const landedAtMs = tumblingAtMs + ADVENTURE_REVEAL_TUMBLE_MS;
  const stampedAtMs = landedAtMs + ADVENTURE_REVEAL_STAMP_DELAY_MS;
  const settledAtMs = stampedAtMs + ADVENTURE_REVEAL_TEXT_DELAY_MS;
  return [
    { atMs: tumblingAtMs, stage: "tumbling" },
    { atMs: landedAtMs, stage: "landed" },
    { atMs: stampedAtMs, stage: "stamped" },
    { atMs: settledAtMs, stage: "settled" },
  ];
}

export function hasAdventureRevealReached(
  currentStage: AdventureRevealStage,
  reachedStage: AdventureRevealStage,
): boolean {
  return (
    ADVENTURE_REVEAL_STAGE_ORDER.indexOf(currentStage) >=
    ADVENTURE_REVEAL_STAGE_ORDER.indexOf(reachedStage)
  );
}

export interface PercentileDiceFaces {
  tensFace: string;
  unitsFace: string;
}

// Percentile dice: the tens die reads 00–90, the units die 0–9, and 00
// with 0 is 100.
export function percentileDiceFaces(rolledValue: number): PercentileDiceFaces {
  if (!Number.isInteger(rolledValue) || rolledValue < 1 || rolledValue > 100) {
    throw new Error(`Not a percentile roll: ${rolledValue}`);
  }
  const valueOnDice = rolledValue % 100;
  const tensDigit = Math.floor(valueOnDice / 10);
  return {
    tensFace: `${tensDigit}0`,
    unitsFace: String(valueOnDice % 10),
  };
}

// The faces shown while the dice tumble: a fixed scramble of the flicker
// count (display only, so no randomness and nothing to seed), changing on
// every flicker.
export function flickerDiceFaces(flickerCount: number): PercentileDiceFaces {
  const tensDigit = (flickerCount * 7 + 3) % 10;
  const unitsDigit = (flickerCount * 3 + 5) % 10;
  return { tensFace: `${tensDigit}0`, unitsFace: String(unitsDigit) };
}
