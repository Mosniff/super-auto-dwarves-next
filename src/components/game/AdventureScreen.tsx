"use client";

import { useEffect, useId, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useReducedMotion } from "motion/react";
import {
  adventureOutcomeBeat,
  adventureOutcomeBeatStepIndexes,
  adventureOutcomeProgressAt,
  adventureOutcomeTimeline,
  initialAdventureOutcomeProgress,
  shownAdventureRevealState,
  type AdventureOutcomeProgress,
  type AdventureSlotFloater,
} from "@/components/game/adventureOutcomeBeats";
import {
  ADVENTURE_DICE_FLICKER_MS,
  adventureRevealTimeline,
  flickerDiceFaces,
  hasAdventureRevealReached,
  initialAdventureRevealStage,
  percentileDiceFaces,
  type AdventureRevealStage,
} from "@/components/game/adventureReveal";
import { GameScreenShell } from "@/components/game/GameScreenShell";
import { useReportPhaseAdvanceAvailability } from "@/components/game/phaseAdvanceAvailability";
import { SpoilsPouch } from "@/components/game/SpoilsPouch";
import {
  findAdventureEvent,
  type AdventureCheckProperty,
  type AdventureOption,
} from "@/lib/game/adventureEvents";
import {
  adventureOptionOddsBreakdown,
  type AdventureOddsContribution,
  type AdventureOptionRoll,
} from "@/lib/game/adventureOdds";
import { adventureResolutionReveal } from "@/lib/game/adventureResolutionReveal";
import type { CampRoster } from "@/lib/game/campRoster";
import type { AdventureResolution } from "@/lib/game/expedition";

interface AdventureScreenProps {
  expeditionRoster: CampRoster;
  adventureEventId: string;
  resolution: AdventureResolution | null;
  pendingGold: number;
  revision: number;
  chooseAdventureOptionAction: (formData: FormData) => Promise<void>;
}

// The adventure screen (Phase 17; the human's design, from the mockup): a
// scene card where camp has the market stall (a picture area, a
// placeholder until the art exists, over a parchment panel with the
// event's title and text), and one row per option with its chance in big
// numerals and chips for what the chance is made of (the base, then each
// bonus: the party's value and what it adds or takes away). An option
// without a check shows 100%. The chance comes from the same pure function
// the server rolls against. The roster slab shows the expedition roster,
// and the spoils pouch (the pending gold) where camp has the money pile.
// Once chosen, the options give way to the reveal (adventureReveal.ts):
// the dice tumble and land beside the target, a SUCCESS / FAILED stamp,
// then the outcome text. Then the outcomes play on the roster one at a
// time (adventureOutcomeBeats.ts): until then the roster and the pouch
// show the state from before the choice, folded forward from the stored
// resolution one outcome per beat (adventureResolutionReveal). It all
// replays on every load (the human's call) but not on a re-render with
// the same choice. The advance button is available only once the last
// outcome has played (no skipping).
export function AdventureScreen({
  expeditionRoster,
  adventureEventId,
  resolution,
  pendingGold,
  revision,
  chooseAdventureOptionAction,
}: AdventureScreenProps) {
  const t = useTranslations("adventure");
  const [isSubmittingChoice, startChoiceTransition] = useTransition();

  // Decided once, on the screen's first render (as camp's start sequence).
  const prefersReducedMotion = useReducedMotion();
  const [revealsWithoutMotion] = useState(() => prefersReducedMotion === true);

  // The reveal's progress, tagged with the choice it belongs to: a choice
  // arriving (or the screen loading with one) starts at its initial stage,
  // and a re-render with the same choice keeps its progress.
  const [revealProgress, setRevealProgress] = useState<{
    optionId: string;
    stage: AdventureRevealStage;
  } | null>(null);
  const chosenOptionId = resolution?.optionId ?? null;
  const chosenRollKind = resolution?.optionRoll.rollKind ?? null;
  const revealStage: AdventureRevealStage | null =
    resolution === null
      ? null
      : revealProgress !== null &&
          revealProgress.optionId === resolution.optionId
        ? revealProgress.stage
        : initialAdventureRevealStage(
            resolution.optionRoll.rollKind,
            revealsWithoutMotion,
          );

  useEffect(() => {
    if (chosenOptionId === null || chosenRollKind === null) {
      return;
    }
    const timeoutIds = adventureRevealTimeline(
      chosenRollKind,
      revealsWithoutMotion,
    ).map((timelineEvent) =>
      window.setTimeout(() => {
        setRevealProgress({
          optionId: chosenOptionId,
          stage: timelineEvent.stage,
        });
      }, timelineEvent.atMs),
    );
    return () => {
      timeoutIds.forEach((timeoutId) => window.clearTimeout(timeoutId));
    };
  }, [chosenOptionId, chosenRollKind, revealsWithoutMotion]);

  // The outcomes, folded from the stored resolution (a stored resolution
  // that doesn't match its event is a data error and throws).
  const adventureEvent = findAdventureEvent(adventureEventId);
  const resolutionReveal =
    resolution === null || adventureEvent === undefined
      ? null
      : adventureResolutionReveal(adventureEvent, resolution);
  const revealSteps = resolutionReveal?.revealSteps ?? [];
  const beatStepIndexes = adventureOutcomeBeatStepIndexes(revealSteps);
  // primitives for the effect below, so a server refresh (a new resolution
  // object, the same choice) doesn't replay the outcomes
  const revealStepCount = revealSteps.length;
  const beatStepIndexesKey = beatStepIndexes.join(",");

  // The outcomes' progress, tagged with the choice like the reveal's; they
  // start once the outcome text shows (the human's call).
  const [outcomeProgress, setOutcomeProgress] = useState<{
    optionId: string;
    progress: AdventureOutcomeProgress;
  } | null>(null);
  const shownOutcomeProgress: AdventureOutcomeProgress | null =
    resolution === null
      ? null
      : outcomeProgress !== null &&
          outcomeProgress.optionId === resolution.optionId
        ? outcomeProgress.progress
        : initialAdventureOutcomeProgress(
            revealStepCount,
            beatStepIndexes,
            revealsWithoutMotion,
          );
  const outcomesHaveStarted = revealStage === "settled";

  useEffect(() => {
    if (chosenOptionId === null || !outcomesHaveStarted) {
      return;
    }
    const timelineBeatStepIndexes =
      beatStepIndexesKey === ""
        ? []
        : beatStepIndexesKey.split(",").map(Number);
    const timeoutIds = adventureOutcomeTimeline(
      timelineBeatStepIndexes,
      revealsWithoutMotion,
    ).map((timelineEvent) =>
      window.setTimeout(() => {
        setOutcomeProgress({
          optionId: chosenOptionId,
          progress: adventureOutcomeProgressAt(timelineEvent, revealStepCount),
        });
      }, timelineEvent.atMs),
    );
    return () => {
      timeoutIds.forEach((timeoutId) => window.clearTimeout(timeoutId));
    };
  }, [
    chosenOptionId,
    outcomesHaveStarted,
    beatStepIndexesKey,
    revealStepCount,
    revealsWithoutMotion,
  ]);

  useReportPhaseAdvanceAvailability(
    "adventurePhase",
    revealStage === "settled" &&
      shownOutcomeProgress?.isFinished === true &&
      !isSubmittingChoice,
  );

  if (adventureEvent === undefined) {
    throw new Error(`Unknown adventure event: ${adventureEventId}`);
  }

  // What the roster and the pouch show: the server's state, except while
  // the outcomes are still to play, when it is the fold so far.
  const shownRevealState =
    resolutionReveal === null ||
    shownOutcomeProgress === null ||
    shownOutcomeProgress.isFinished
      ? { expeditionRoster, pendingGold }
      : shownAdventureRevealState(
          resolutionReveal.revealStateBefore,
          revealSteps,
          shownOutcomeProgress.landedStepCount,
        );
  const beatStepIndex = shownOutcomeProgress?.beatStepIndex ?? null;
  const outcomeBeat =
    resolutionReveal === null || beatStepIndex === null
      ? null
      : adventureOutcomeBeat(
          revealSteps[beatStepIndex],
          shownAdventureRevealState(
            resolutionReveal.revealStateBefore,
            revealSteps,
            beatStepIndex,
          ).expeditionRoster,
          beatStepIndex,
        );
  const adventureFloaters: Record<string, AdventureSlotFloater> = {};
  if (outcomeBeat !== null) {
    for (const [characterId, floater] of Object.entries(
      outcomeBeat.cardFloaters,
    )) {
      adventureFloaters[characterId] = {
        beatKey: outcomeBeat.currentBeat.beatKey,
        floater,
      };
    }
  }

  function chooseOption(optionId: string) {
    const formData = new FormData();
    formData.set("optionId", optionId);
    formData.set("expectedRevision", String(revision));
    startChoiceTransition(async () => {
      await chooseAdventureOptionAction(formData);
    });
  }

  const chosenOption =
    resolution === null
      ? undefined
      : adventureEvent.options.find(
          (adventureOption) => adventureOption.optionId === resolution.optionId,
        );
  const resolutionSucceeded =
    resolution !== null &&
    (resolution.optionRoll.rollKind === "certain" ||
      resolution.optionRoll.succeeded);

  return (
    <GameScreenShell
      gamePhase="adventurePhase"
      playerBenchCharacters={shownRevealState.expeditionRoster}
      playerCurrentBeat={outcomeBeat?.currentBeat}
      playerAdventureFloaters={adventureFloaters}
      playerRosterLeadingControls={
        <SpoilsPouch
          pendingGold={shownRevealState.pendingGold}
          goldBeat={
            outcomeBeat !== null && outcomeBeat.goldChange !== null
              ? {
                  beatKey: outcomeBeat.currentBeat.beatKey,
                  goldChange: outcomeBeat.goldChange,
                }
              : undefined
          }
        />
      }
    >
      <section
        data-adventure-scene
        data-adventure-event={adventureEventId}
        className="flex h-full min-h-0 items-center justify-center p-(--adventure-scene-margin)"
      >
        {/* The card's direction (picture left of the parchment, or above it
            in a narrow scene) and the picture's size live in globals.css
            (a container query on the scene), not in these classes. */}
        <div
          data-adventure-scene-card
          className="flex h-full max-h-(--adventure-scene-card-max-height) w-full max-w-(--adventure-scene-card-max-width) min-h-0 overflow-hidden"
        >
          <div data-adventure-scene-art aria-hidden="true" />
          <div
            data-adventure-scene-parchment
            className="flex min-h-0 min-w-0 flex-1 flex-col gap-(--adventure-scene-parchment-gap) overflow-y-auto"
          >
            <h2 data-adventure-scene-title>{t(`${adventureEventId}.title`)}</h2>
            <p data-adventure-scene-body>{t(`${adventureEventId}.body`)}</p>

            {resolution === null ? (
              <ul
                data-adventure-options
                className="flex flex-col gap-(--adventure-option-gap)"
              >
                {adventureEvent.options.map((adventureOption) => (
                  <li key={adventureOption.optionId}>
                    <AdventureOptionRow
                      adventureEventId={adventureEventId}
                      adventureOption={adventureOption}
                      expeditionRoster={expeditionRoster}
                      isDisabled={isSubmittingChoice}
                      onChoose={() => chooseOption(adventureOption.optionId)}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <div
                data-adventure-resolution={resolution.optionId}
                data-adventure-resolution-succeeded={String(
                  resolutionSucceeded,
                )}
                data-adventure-reveal-stage={revealStage ?? undefined}
                className="flex flex-col gap-(--adventure-scene-parchment-gap)"
              >
                {chosenOption !== undefined && (
                  <p data-adventure-resolution-option>
                    {t(
                      `${adventureEventId}.options.${resolution.optionId}.label`,
                    )}
                  </p>
                )}
                {resolution.optionRoll.rollKind === "rolled" &&
                  revealStage !== null && (
                    <AdventureDiceReveal
                      optionRoll={resolution.optionRoll}
                      revealStage={revealStage}
                    />
                  )}
                {revealStage === "settled" && (
                  <p data-adventure-resolution-text>
                    {t(
                      `${adventureEventId}.options.${resolution.optionId}.${
                        resolutionSucceeded ? "success" : "failure"
                      }`,
                    )}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    </GameScreenShell>
  );
}

interface AdventureDiceRevealProps {
  optionRoll: Extract<AdventureOptionRoll, { rollKind: "rolled" }>;
  revealStage: AdventureRevealStage;
}

// The dice, the target beside them and the stamp. The dice are blank at
// rest, flicker while they tumble and show the roll once landed; screen
// readers get the roll as one sentence once the dice land.
function AdventureDiceReveal({
  optionRoll,
  revealStage,
}: AdventureDiceRevealProps) {
  const tCommon = useTranslations("common");
  const tScreen = useTranslations("adventureScreen");
  const [flickerCount, setFlickerCount] = useState(0);

  useEffect(() => {
    if (revealStage !== "tumbling") {
      return;
    }
    const intervalId = window.setInterval(() => {
      setFlickerCount((count) => count + 1);
    }, ADVENTURE_DICE_FLICKER_MS);
    return () => window.clearInterval(intervalId);
  }, [revealStage]);

  const hasLanded = hasAdventureRevealReached(revealStage, "landed");
  const shownFaces = hasLanded
    ? percentileDiceFaces(optionRoll.rolledValue)
    : revealStage === "tumbling"
      ? flickerDiceFaces(flickerCount)
      : { tensFace: "", unitsFace: "" };

  return (
    <div
      data-adventure-dice-tray
      className="flex flex-wrap items-center gap-(--adventure-dice-gap)"
    >
      <span
        data-adventure-dice
        aria-hidden="true"
        className="flex items-center gap-(--adventure-dice-gap)"
      >
        <span
          data-adventure-die="tens"
          data-adventure-die-face={shownFaces.tensFace}
        >
          {shownFaces.tensFace}
        </span>
        <span
          data-adventure-die="units"
          data-adventure-die-face={shownFaces.unitsFace}
        >
          {shownFaces.unitsFace}
        </span>
      </span>
      {hasLanded && (
        <span data-adventure-roll-target aria-hidden="true">
          {tScreen("rollTarget", { chancePercent: optionRoll.chancePercent })}
        </span>
      )}
      {hasAdventureRevealReached(revealStage, "stamped") && (
        <span
          data-adventure-stamp={optionRoll.succeeded ? "success" : "failure"}
        >
          {optionRoll.succeeded
            ? tScreen("stampSuccess")
            : tScreen("stampFailure")}
        </span>
      )}
      <p data-adventure-roll aria-live="polite" className="sr-only">
        {hasLanded
          ? tCommon("adventureRollResult", {
              rolledValue: optionRoll.rolledValue,
              chancePercent: optionRoll.chancePercent,
            })
          : ""}
      </p>
    </div>
  );
}

// "+30" or "−40" (a true minus sign).
function formatPercentChange(percentChange: number): string {
  return percentChange < 0
    ? `−${Math.abs(percentChange)}`
    : `+${percentChange}`;
}

function contributionTone(
  contribution: AdventureOddsContribution,
): "raises" | "lowers" | "none" {
  return contribution.percentChange > 0
    ? "raises"
    : contribution.percentChange < 0
      ? "lowers"
      : "none";
}

interface AdventureOptionRowProps {
  adventureEventId: string;
  adventureOption: AdventureOption;
  expeditionRoster: CampRoster;
  isDisabled: boolean;
  onChoose: () => void;
}

// One option: its label, the chips (described to screen readers through
// aria-describedby) and the chance.
function AdventureOptionRow({
  adventureEventId,
  adventureOption,
  expeditionRoster,
  isDisabled,
  onChoose,
}: AdventureOptionRowProps) {
  const t = useTranslations("adventure");
  const tScreen = useTranslations("adventureScreen");
  const tCharacterSkill = useTranslations("characterSkill");
  const tCharacterClass = useTranslations("characterClass");
  const contributionsElementId = useId();

  const oddsBreakdown = adventureOptionOddsBreakdown(
    adventureOption,
    expeditionRoster,
  );
  const chancePercent =
    oddsBreakdown.oddsKind === "certain" ? 100 : oddsBreakdown.chancePercent;
  const optionLabel = t(
    `${adventureEventId}.options.${adventureOption.optionId}.label`,
  );

  function statName(stat: "attack" | "hp" | "armour"): string {
    return stat === "attack"
      ? tScreen("statAttack")
      : stat === "hp"
        ? tScreen("statHp")
        : tScreen("statArmour");
  }

  function propertyLabel(
    property: AdventureCheckProperty,
    propertyValue: number,
  ): string {
    switch (property.kind) {
      case "skill":
        return tScreen("contributionSkill", {
          skill: tCharacterSkill(property.skillId),
          value: propertyValue,
        });
      case "classCount":
        return tScreen("contributionClassCount", {
          characterClass: tCharacterClass(property.classId),
          value: propertyValue,
        });
      case "partyStatTotal":
        return tScreen("contributionPartyStat", {
          stat: statName(property.stat),
          value: propertyValue,
        });
      case "frontStat":
        return tScreen("contributionFrontStat", {
          stat: statName(property.stat),
          value: propertyValue,
        });
      case "highestLevel":
        return tScreen("contributionHighestLevel", { value: propertyValue });
      case "totalLevels":
        return tScreen("contributionTotalLevels", { value: propertyValue });
      case "partySize":
        return tScreen("contributionPartySize", { value: propertyValue });
      default: {
        const unreachableProperty: never = property;
        throw new Error(
          `Unknown adventure check property: ${(unreachableProperty as AdventureCheckProperty).kind}`,
        );
      }
    }
  }

  return (
    <button
      type="button"
      data-adventure-option={adventureOption.optionId}
      data-adventure-option-chance={chancePercent}
      aria-label={tScreen("optionAriaLabel", {
        label: optionLabel,
        chancePercent,
      })}
      aria-describedby={
        oddsBreakdown.oddsKind === "roll" ? contributionsElementId : undefined
      }
      disabled={isDisabled}
      onClick={onChoose}
      className="flex w-full items-center gap-(--adventure-option-inner-gap) text-left"
    >
      <span data-adventure-option-label>{optionLabel}</span>
      {oddsBreakdown.oddsKind === "roll" && (
        <span
          id={contributionsElementId}
          data-adventure-option-contributions
          className="flex flex-wrap gap-(--adventure-chip-gap)"
        >
          <span data-adventure-chip="base">
            {tScreen("chanceBase", {
              percent: oddsBreakdown.baseChancePercent,
            })}
          </span>
          {oddsBreakdown.contributions.map(
            (contribution, contributionIndex) => (
              <span
                key={contributionIndex}
                data-adventure-chip={contributionTone(contribution)}
              >
                {propertyLabel(
                  contribution.property,
                  contribution.propertyValue,
                )}{" "}
                {formatPercentChange(contribution.percentChange)}
              </span>
            ),
          )}
        </span>
      )}
      <span data-adventure-option-chance-display className="ml-auto shrink-0">
        {chancePercent}%
      </span>
    </button>
  );
}
