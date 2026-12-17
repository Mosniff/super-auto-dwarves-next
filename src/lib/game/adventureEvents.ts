import type { CharacterClassId } from "./characterClasses";
import type { CharacterSkillId } from "./characterSkills";

// Adventure events (Phase 17): typed, read-only data, like the character
// templates. Each day's adventure is one event; the player picks one of its
// options, and the option's check (if any) is rolled on the server. Words
// never live here: every event's and option's text is in the "adventure"
// message namespace, keyed by eventId and optionId (a parity test checks
// the keys against this data). Ids are lowercase kebab-case and are never
// renamed or deleted once used in a save. The events are the human's to
// write; the ones marked PLACEHOLDER are stand-ins until then.
// What happens on success or failure (the outcomes) arrives in a later
// block.

export type AdventureStat = "attack" | "hp" | "armour";

// What a check can read from the party at the start of the adventure.
export type AdventureCheckProperty =
  // the party's total of a skill, passive abilities included
  | { readonly kind: "skill"; readonly skillId: CharacterSkillId }
  // how many dwarves have the class
  | { readonly kind: "classCount"; readonly classId: CharacterClassId }
  // the party's total of a stat
  | { readonly kind: "partyStatTotal"; readonly stat: AdventureStat }
  // the front dwarf's stat (0 for an empty party)
  | { readonly kind: "frontStat"; readonly stat: AdventureStat }
  // the highest level in the party (0 for an empty party)
  | { readonly kind: "highestLevel" }
  // the party's levels added together
  | { readonly kind: "totalLevels" }
  // how many dwarves are in the party
  | { readonly kind: "partySize" };

// percentPerPoint may be negative (the human's call): a bigger value then
// lowers the chance.
export interface AdventureCheckBonus {
  readonly property: AdventureCheckProperty;
  readonly percentPerPoint: number;
}

// The chance is baseChancePercent plus every bonus, clamped to 5-95
// (adventureOdds.ts).
export interface AdventureOptionCheck {
  readonly baseChancePercent: number;
  readonly bonuses: readonly AdventureCheckBonus[];
}

// An option without a check always succeeds and shows no odds.
export interface AdventureOption {
  readonly optionId: string;
  readonly check?: AdventureOptionCheck;
}

// weight: how likely the event is to be picked, relative to the other
// eligible events.
export interface AdventureEvent {
  readonly eventId: string;
  readonly weight: number;
  readonly options: readonly AdventureOption[];
}

export const ADVENTURE_EVENTS: Readonly<Record<string, AdventureEvent>> = {
  // PLACEHOLDER (Phase 17): a stand-in until the human writes the real
  // events. Shows a skill bonus plus a class bonus, and a safe option.
  "placeholder-collapsed-tunnel": {
    eventId: "placeholder-collapsed-tunnel",
    weight: 1,
    options: [
      {
        optionId: "dig-through",
        check: {
          baseChancePercent: 30,
          bonuses: [
            {
              property: { kind: "skill", skillId: "mining" },
              percentPerPoint: 15,
            },
            {
              property: { kind: "classCount", classId: "miner" },
              percentPerPoint: 5,
            },
          ],
        },
      },
      { optionId: "go-around" },
    ],
  },
  // PLACEHOLDER (Phase 17): a stand-in until the human writes the real
  // events. Shows a stat bonus and a negative bonus, with no safe option.
  "placeholder-toll-bridge": {
    eventId: "placeholder-toll-bridge",
    weight: 1,
    options: [
      {
        optionId: "talk-your-way",
        check: {
          baseChancePercent: 25,
          bonuses: [
            {
              property: { kind: "skill", skillId: "diplomacy" },
              percentPerPoint: 20,
            },
          ],
        },
      },
      {
        optionId: "force-across",
        check: {
          baseChancePercent: 20,
          bonuses: [
            {
              property: { kind: "partyStatTotal", stat: "attack" },
              percentPerPoint: 2,
            },
          ],
        },
      },
      {
        optionId: "sneak-across",
        check: {
          baseChancePercent: 80,
          bonuses: [{ property: { kind: "partySize" }, percentPerPoint: -10 }],
        },
      },
    ],
  },
};

// An own-property lookup, so a stored id like "toString" never resolves to
// a prototype member (the findCharacterTemplate pattern).
export function findAdventureEvent(
  adventureEventId: string,
): AdventureEvent | undefined {
  return Object.hasOwn(ADVENTURE_EVENTS, adventureEventId)
    ? ADVENTURE_EVENTS[adventureEventId]
    : undefined;
}

export function listAdventureEvents(): AdventureEvent[] {
  return Object.values(ADVENTURE_EVENTS);
}
