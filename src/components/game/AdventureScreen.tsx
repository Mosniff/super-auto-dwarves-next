"use client";

import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { GameScreenShell } from "@/components/game/GameScreenShell";
import { useReportPhaseAdvanceAvailability } from "@/components/game/phaseAdvanceAvailability";
import { findAdventureEvent } from "@/lib/game/adventureEvents";
import { adventureOptionOdds } from "@/lib/game/adventureOdds";
import type { CampRoster } from "@/lib/game/campRoster";
import type { AdventureResolution } from "@/lib/game/expedition";

interface AdventureScreenProps {
  expeditionRoster: CampRoster;
  adventureEventId: string;
  resolution: AdventureResolution | null;
  revision: number;
  chooseAdventureOptionAction: (formData: FormData) => Promise<void>;
}

// A STAND-IN adventure screen (Phase 17; the human asked for a bare
// placeholder until the real screen, A6, is designed): the event's title
// and text, one plain button per option with its odds, and once chosen,
// the roll and the success or failure text. The odds shown come from the
// same pure function the server rolls against. The advance button is
// available only once an option has been chosen (no skipping).
export function AdventureScreen({
  expeditionRoster,
  adventureEventId,
  resolution,
  revision,
  chooseAdventureOptionAction,
}: AdventureScreenProps) {
  const t = useTranslations("adventure");
  const tCommon = useTranslations("common");
  const [isSubmittingChoice, startChoiceTransition] = useTransition();

  useReportPhaseAdvanceAvailability(
    "adventurePhase",
    resolution !== null && !isSubmittingChoice,
  );

  const adventureEvent = findAdventureEvent(adventureEventId);
  if (adventureEvent === undefined) {
    throw new Error(`Unknown adventure event: ${adventureEventId}`);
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
      playerBenchCharacters={expeditionRoster}
    >
      <section
        data-adventure-event={adventureEventId}
        className="mx-auto flex max-w-2xl flex-col gap-4 p-6"
      >
        <h2 className="text-2xl font-bold">{t(`${adventureEventId}.title`)}</h2>
        <p>{t(`${adventureEventId}.body`)}</p>

        {resolution === null ? (
          <ul className="flex flex-col gap-2">
            {adventureEvent.options.map((adventureOption) => {
              const optionOdds = adventureOptionOdds(
                adventureOption,
                expeditionRoster,
              );
              return (
                <li key={adventureOption.optionId}>
                  <Button
                    type="button"
                    data-adventure-option={adventureOption.optionId}
                    data-adventure-option-odds={
                      optionOdds.oddsKind === "certain"
                        ? "certain"
                        : String(optionOdds.chancePercent)
                    }
                    disabled={isSubmittingChoice}
                    onClick={() => chooseOption(adventureOption.optionId)}
                  >
                    {t(
                      `${adventureEventId}.options.${adventureOption.optionId}.label`,
                    )}
                    {optionOdds.oddsKind === "roll" &&
                      ` (${tCommon("adventureOptionChance", {
                        chancePercent: optionOdds.chancePercent,
                      })})`}
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : (
          <div
            data-adventure-resolution={resolution.optionId}
            data-adventure-resolution-succeeded={String(resolutionSucceeded)}
            className="flex flex-col gap-2"
          >
            {chosenOption !== undefined && (
              <p className="font-semibold">
                {t(`${adventureEventId}.options.${resolution.optionId}.label`)}
              </p>
            )}
            {resolution.optionRoll.rollKind === "rolled" && (
              <p data-adventure-roll>
                {tCommon("adventureRollResult", {
                  rolledValue: resolution.optionRoll.rolledValue,
                  chancePercent: resolution.optionRoll.chancePercent,
                })}
              </p>
            )}
            <p>
              {t(
                `${adventureEventId}.options.${resolution.optionId}.${
                  resolutionSucceeded ? "success" : "failure"
                }`,
              )}
            </p>
          </div>
        )}
      </section>
    </GameScreenShell>
  );
}
