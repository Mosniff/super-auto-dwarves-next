"use client";

import { useTranslations } from "next-intl";
import { CampFloater } from "./RosterSlot";

interface SpoilsPouchProps {
  pendingGold: number;
  // Phase 17 A6c-2: a gold outcome's beat, floated above the pouch ("+3"
  // or "−2"); keyed by its beat so each one replays.
  goldBeat?: { beatKey: number; goldChange: number };
}

// The adventure's spoils (Phase 17): the pending gold the adventure has won
// or lost, shown where camp has the money pile (the roster slab's left
// area). It counts into the starting gold at the next camp. Signed: "+2",
// "−2", or "0".
export function SpoilsPouch({ pendingGold, goldBeat }: SpoilsPouchProps) {
  const t = useTranslations("adventureScreen");
  const shownPendingGold =
    pendingGold > 0
      ? `+${pendingGold}`
      : pendingGold < 0
        ? `−${Math.abs(pendingGold)}`
        : "0";

  return (
    <div
      data-spoils-pouch
      data-spoils-pouch-gold={pendingGold}
      role="img"
      aria-label={t("spoilsAriaLabel", { gold: pendingGold })}
      className="relative flex h-full w-full flex-col items-center gap-(--spoils-pouch-gap) p-(--spoils-pouch-padding)"
    >
      <span
        data-spoils-pouch-image
        aria-hidden="true"
        className="block min-h-0 w-full flex-1"
      />
      <span data-spoils-pouch-label aria-hidden="true" className="shrink-0">
        {t("spoilsLabel")}
      </span>
      <span data-spoils-pouch-value aria-hidden="true" className="shrink-0">
        {shownPendingGold}
      </span>
      {goldBeat && (
        <CampFloater
          key={`spoils-${goldBeat.beatKey}`}
          floaterKind={
            goldBeat.goldChange > 0 ? "abilityGold" : "adventureLoss"
          }
        >
          <span data-spoils-pouch-floater={goldBeat.goldChange}>
            {goldBeat.goldChange > 0
              ? `+${goldBeat.goldChange}`
              : `−${Math.abs(goldBeat.goldChange)}`}
          </span>
        </CampFloater>
      )}
    </div>
  );
}
