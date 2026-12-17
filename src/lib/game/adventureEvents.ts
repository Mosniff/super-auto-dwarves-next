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
// What happens is each option's outcomes, applied in order by
// applyAdventureOutcomes (adventureOutcomes.ts).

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

// Who a dwarf outcome lands on (the human's list). Only dwarves standing
// in the expedition roster (hp above 0) are ever targeted: a dwarf downed by an earlier outcome of
// the same option is skipped, and with nobody standing the outcome does
// nothing. Targets are resolved when the player chooses, from the
// adventure's seed.
export type AdventureDwarfTarget =
  // the first standing dwarf from the front
  | { readonly kind: "frontDwarf" }
  // a standing dwarf picked at random
  | { readonly kind: "randomDwarf" }
  // every standing dwarf, each getting the full amount
  | { readonly kind: "wholeParty" }
  // the standing dwarf with the most of a skill (passives included) or a
  // stat; ties go to the one nearest the front
  | { readonly kind: "bestDwarf"; readonly property: AdventureBestProperty };

export type AdventureBestProperty =
  | { readonly kind: "skill"; readonly skillId: CharacterSkillId }
  | { readonly kind: "stat"; readonly stat: AdventureStat };

// Who enemy damage lands on (the human's list). The enemies don't exist
// until the battle, so this is resolved at the start of the battle, from
// the battle seed.
export type AdventureEnemyTarget =
  | { readonly kind: "frontEnemy" }
  | { readonly kind: "randomEnemy" }
  | { readonly kind: "wholeEnemyParty" };

// What an option does (Phase 17 rulings). Amounts are integers: positive
// for experience, damage, heal and enemyDamage; non-zero (either sign) for
// gold, battleStat and enemyPoints.
export type AdventureOutcome =
  // experience through gainExperience (stats and abilities as in camp).
  // Permanent: it lands on both the camp roster and the expedition roster.
  | {
      readonly kind: "experience";
      readonly target: AdventureDwarfTarget;
      readonly amount: number;
    }
  // pending gold, added to (or taken from) the next camp's starting gold
  | { readonly kind: "gold"; readonly amount: number }
  // a hit on the expedition roster. As in battle, armour takes it first:
  // while armour is above 0 the hit only breaks armour (the rest is lost);
  // otherwise hp drops, stopping at 0. A dwarf at 0 hp is downed and sits
  // out the coming battle. The copy is discarded at the next camp.
  | {
      readonly kind: "damage";
      readonly target: AdventureDwarfTarget;
      readonly amount: number;
    }
  // hp restored up to max hp on the expedition roster (in the format; no
  // launch event uses it)
  | {
      readonly kind: "heal";
      readonly target: AdventureDwarfTarget;
      readonly amount: number;
    }
  // a stat change on the expedition roster, so it lasts for the coming
  // battle only. Attack and armour stop at 0; +hp raises hp and max hp;
  // -hp lowers hp only (armour plays no part), stopping at 0 (downed).
  | {
      readonly kind: "battleStat";
      readonly target: AdventureDwarfTarget;
      readonly stat: AdventureStat;
      readonly amount: number;
    }
  // the coming enemy's points (day x depth) raised or lowered
  | { readonly kind: "enemyPoints"; readonly amount: number }
  // damage to the enemy at the start of the coming battle
  | {
      readonly kind: "enemyDamage";
      readonly target: AdventureEnemyTarget;
      readonly amount: number;
    };

// An option without a check always succeeds and shows no odds, so its
// failureOutcomes are always empty. Empty outcomes mean "nothing happens".
export interface AdventureOption {
  readonly optionId: string;
  readonly check?: AdventureOptionCheck;
  readonly successOutcomes: readonly AdventureOutcome[];
  readonly failureOutcomes: readonly AdventureOutcome[];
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
  // events. Shows a skill bonus plus a class bonus, a "best dwarf" reward,
  // and a safe option where nothing happens.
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
        successOutcomes: [
          {
            kind: "experience",
            target: {
              kind: "bestDwarf",
              property: { kind: "skill", skillId: "mining" },
            },
            amount: 1,
          },
          { kind: "gold", amount: 2 },
        ],
        failureOutcomes: [
          { kind: "damage", target: { kind: "randomDwarf" }, amount: 2 },
        ],
      },
      { optionId: "go-around", successOutcomes: [], failureOutcomes: [] },
    ],
  },
  // PLACEHOLDER (Phase 17): a stand-in until the human writes the real
  // events. Shows a stat bonus and a negative bonus, battle effects on both
  // sides, lost gold, and no safe option.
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
        successOutcomes: [
          {
            kind: "battleStat",
            target: { kind: "wholeParty" },
            stat: "attack",
            amount: 1,
          },
        ],
        failureOutcomes: [{ kind: "gold", amount: -2 }],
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
        successOutcomes: [
          {
            kind: "enemyDamage",
            target: { kind: "wholeEnemyParty" },
            amount: 1,
          },
        ],
        failureOutcomes: [
          { kind: "damage", target: { kind: "frontDwarf" }, amount: 3 },
        ],
      },
      {
        optionId: "sneak-across",
        check: {
          baseChancePercent: 80,
          bonuses: [{ property: { kind: "partySize" }, percentPerPoint: -10 }],
        },
        successOutcomes: [{ kind: "enemyPoints", amount: -2 }],
        failureOutcomes: [{ kind: "enemyPoints", amount: 2 }],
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
