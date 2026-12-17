import type { Character } from "./character";
import type { CharacterAbility } from "./characterAbilities";
import { findCharacterAbilityForCharacter } from "./characterAbilityLookup";
import { gainExperience } from "./characterExperience";
import { characterSkillValue } from "./characterSkills";
import type { CampRoster } from "./campRoster";
import type { ChooseRandomIndex } from "./chooseRandomIndex";
import type {
  AdventureBestProperty,
  AdventureDwarfTarget,
  AdventureEnemyTarget,
  AdventureOption,
  AdventureOutcome,
  AdventureStat,
} from "./adventureEvents";
import type { AdventureOptionRoll } from "./adventureOdds";

// Applying an adventure option's outcomes (Phase 17). Pure: the state in,
// the next state and a report out. The server applies them when the player
// chooses; the screen shows the report.

// A battle effect the adventure leaves for the coming battle. A player
// stat change names the dwarf it was resolved to; enemy damage keeps its
// target, resolved at the start of the battle (the enemies don't exist
// yet).
export type AdventureBattleModifier =
  | {
      modifierKind: "playerStat";
      characterId: string;
      stat: AdventureStat;
      amount: number;
    }
  | {
      modifierKind: "enemyDamage";
      target: AdventureEnemyTarget;
      amount: number;
    };

// The part of the run an adventure's outcomes change. pendingGold may go
// below 0: it is added to the next camp's starting gold, which can't.
export interface AdventureOutcomeState {
  campRoster: CampRoster;
  pendingGold: number;
  enemyPointsChange: number;
  battleModifiers: readonly AdventureBattleModifier[];
}

// Which dwarves each outcome landed on, in order, for the reveal. Empty for
// outcomes without a dwarf target, and for a dwarf outcome with nobody
// standing.
export interface AdventureOutcomeReport {
  outcome: AdventureOutcome;
  affectedCharacterIds: string[];
}

// Downed (for the coming battle) is hp 0; the next camp heals.
export function isCharacterDowned(character: Character): boolean {
  return character.hp <= 0;
}

// Success outcomes for a certain option or a successful roll; failure
// outcomes otherwise.
export function adventureOutcomesForRoll(
  adventureOption: AdventureOption,
  optionRoll: AdventureOptionRoll,
): readonly AdventureOutcome[] {
  return optionRoll.rollKind === "certain" || optionRoll.succeeded
    ? adventureOption.successOutcomes
    : adventureOption.failureOutcomes;
}

function bestPropertyValue(
  character: Character,
  bestProperty: AdventureBestProperty,
  findAbility: (character: Character) => CharacterAbility | undefined,
): number {
  return bestProperty.kind === "skill"
    ? characterSkillValue(character, bestProperty.skillId, findAbility)
    : character[bestProperty.stat];
}

interface StandingDwarf {
  slotIndex: number;
  character: Character;
}

// The standing dwarves the target lands on, front first.
function resolveDwarfTarget(
  campRoster: CampRoster,
  target: AdventureDwarfTarget,
  chooseRandomIndex: ChooseRandomIndex,
  findAbility: (character: Character) => CharacterAbility | undefined,
): StandingDwarf[] {
  const standingDwarves = campRoster.flatMap(
    (character, slotIndex): StandingDwarf[] =>
      character !== null && !isCharacterDowned(character)
        ? [{ slotIndex, character }]
        : [],
  );

  if (standingDwarves.length === 0) {
    return [];
  }

  switch (target.kind) {
    case "frontDwarf":
      return [standingDwarves[0]];
    case "randomDwarf":
      return [standingDwarves[chooseRandomIndex(standingDwarves.length)]];
    case "wholeParty":
      return standingDwarves;
    case "bestDwarf": {
      let bestDwarf = standingDwarves[0];
      for (const standingDwarf of standingDwarves) {
        // strictly greater, so a tie keeps the one nearer the front
        if (
          bestPropertyValue(
            standingDwarf.character,
            target.property,
            findAbility,
          ) >
          bestPropertyValue(bestDwarf.character, target.property, findAbility)
        ) {
          bestDwarf = standingDwarf;
        }
      }
      return [bestDwarf];
    }
    default: {
      const unreachableTarget: never = target;
      throw new Error(
        `Unknown adventure dwarf target: ${(unreachableTarget as AdventureDwarfTarget).kind}`,
      );
    }
  }
}

// Applies the outcomes in order, each seeing the state the previous ones
// left (so a dwarf downed by one outcome is skipped by the next).
export function applyAdventureOutcomes(
  outcomeState: AdventureOutcomeState,
  outcomes: readonly AdventureOutcome[],
  chooseRandomIndex: ChooseRandomIndex,
  findAbility: (
    character: Character,
  ) => CharacterAbility | undefined = findCharacterAbilityForCharacter,
): {
  nextOutcomeState: AdventureOutcomeState;
  outcomeReports: AdventureOutcomeReport[];
} {
  let currentOutcomeState = outcomeState;
  const outcomeReports: AdventureOutcomeReport[] = [];

  for (const outcome of outcomes) {
    switch (outcome.kind) {
      case "gold":
        currentOutcomeState = {
          ...currentOutcomeState,
          pendingGold: currentOutcomeState.pendingGold + outcome.amount,
        };
        outcomeReports.push({ outcome, affectedCharacterIds: [] });
        break;
      case "enemyPoints":
        currentOutcomeState = {
          ...currentOutcomeState,
          enemyPointsChange:
            currentOutcomeState.enemyPointsChange + outcome.amount,
        };
        outcomeReports.push({ outcome, affectedCharacterIds: [] });
        break;
      case "enemyDamage":
        currentOutcomeState = {
          ...currentOutcomeState,
          battleModifiers: [
            ...currentOutcomeState.battleModifiers,
            {
              modifierKind: "enemyDamage",
              target: outcome.target,
              amount: outcome.amount,
            },
          ],
        };
        outcomeReports.push({ outcome, affectedCharacterIds: [] });
        break;
      case "experience":
      case "damage":
      case "heal":
      case "battleStat": {
        const targetedDwarves = resolveDwarfTarget(
          currentOutcomeState.campRoster,
          outcome.target,
          chooseRandomIndex,
          findAbility,
        );
        const affectedCharacterIds = targetedDwarves.map(
          (targetedDwarf) => targetedDwarf.character.id,
        );

        if (outcome.kind === "battleStat") {
          currentOutcomeState = {
            ...currentOutcomeState,
            battleModifiers: [
              ...currentOutcomeState.battleModifiers,
              ...affectedCharacterIds.map(
                (characterId): AdventureBattleModifier => ({
                  modifierKind: "playerStat",
                  characterId,
                  stat: outcome.stat,
                  amount: outcome.amount,
                }),
              ),
            ],
          };
        } else {
          const nextCampRoster = [...currentOutcomeState.campRoster];
          for (const { slotIndex, character } of targetedDwarves) {
            if (outcome.kind === "experience") {
              nextCampRoster[slotIndex] = gainExperience(
                character,
                outcome.amount,
                findAbility,
              );
            } else if (outcome.kind === "damage") {
              nextCampRoster[slotIndex] = {
                ...character,
                hp: Math.max(0, character.hp - outcome.amount),
              };
            } else {
              nextCampRoster[slotIndex] = {
                ...character,
                hp: Math.min(character.maxHp, character.hp + outcome.amount),
              };
            }
          }
          currentOutcomeState = {
            ...currentOutcomeState,
            campRoster: nextCampRoster,
          };
        }

        outcomeReports.push({ outcome, affectedCharacterIds });
        break;
      }
      default: {
        const unreachableOutcome: never = outcome;
        throw new Error(
          `Unknown adventure outcome: ${(unreachableOutcome as AdventureOutcome).kind}`,
        );
      }
    }
  }

  return { nextOutcomeState: currentOutcomeState, outcomeReports };
}
