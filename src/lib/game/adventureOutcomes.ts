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
  AdventureOption,
  AdventureOutcome,
} from "./adventureEvents";
import type { AdventureOptionRoll } from "./adventureOdds";

// Applying an adventure option's outcomes (Phase 17). Pure: the state in,
// the next state and a report out. The server applies them when the player
// chooses; the screen shows the report.
//
// The expedition roster (the human's design): at camp -> adventure the
// camp roster is copied, and the adventure and the coming battle use the
// copy, which the next camp discards. So damage, healing and buffs or
// curses change only the copy; experience, being permanent, changes both.

// The part of the run an adventure's outcomes change. Both rosters have the
// same dwarves in the same slots. pendingGold may go below 0: it is added
// to the next camp's starting gold, which can't.
export interface AdventureOutcomeState {
  campRoster: CampRoster;
  expeditionRoster: CampRoster;
  pendingGold: number;
  enemyPointsChange: number;
}

// Which dwarves each outcome landed on, in order, for the reveal. Empty for
// outcomes without a dwarf target, and for a dwarf outcome with nobody
// standing.
export interface AdventureOutcomeReport {
  outcome: AdventureOutcome;
  affectedCharacterIds: string[];
}

// Downed (for the coming battle) is hp 0 in the expedition roster; the next
// camp discards the copy.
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

// The standing dwarves of the expedition roster the target lands on, front
// first.
function resolveDwarfTarget(
  expeditionRoster: CampRoster,
  target: AdventureDwarfTarget,
  chooseRandomIndex: ChooseRandomIndex,
  findAbility: (character: Character) => CharacterAbility | undefined,
): StandingDwarf[] {
  const standingDwarves = expeditionRoster.flatMap(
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

type AdventureDwarfOutcome = Extract<
  AdventureOutcome,
  { target: AdventureDwarfTarget }
>;

// What one dwarf outcome does to a dwarf of the expedition roster.
function expeditionCharacterAfterOutcome(
  character: Character,
  outcome: AdventureDwarfOutcome,
  findAbility: (character: Character) => CharacterAbility | undefined,
): Character {
  switch (outcome.kind) {
    case "experience":
      return gainExperience(character, outcome.amount, findAbility);
    case "damage":
      // armour takes the hit first, as in battle: it breaks and the rest
      // of the hit is lost
      return character.armour > 0
        ? {
            ...character,
            armour: Math.max(0, character.armour - outcome.amount),
          }
        : { ...character, hp: Math.max(0, character.hp - outcome.amount) };
    case "heal":
      return {
        ...character,
        hp: Math.min(character.maxHp, character.hp + outcome.amount),
      };
    case "battleStat":
      if (outcome.stat === "hp") {
        return outcome.amount > 0
          ? {
              ...character,
              hp: character.hp + outcome.amount,
              maxHp: character.maxHp + outcome.amount,
            }
          : { ...character, hp: Math.max(0, character.hp + outcome.amount) };
      }
      return {
        ...character,
        [outcome.stat]: Math.max(0, character[outcome.stat] + outcome.amount),
      };
    default: {
      const unreachableOutcome: never = outcome;
      throw new Error(
        `Unknown adventure dwarf outcome: ${(unreachableOutcome as AdventureOutcome).kind}`,
      );
    }
  }
}

// The part of the run the adventure screen shows (Phase 17 A6c): the
// expedition roster and the pending gold.
export interface AdventureRevealState {
  expeditionRoster: CampRoster;
  pendingGold: number;
}

// One outcome applied to the dwarves already chosen for it (by id, in the
// expedition roster), with no randomness: the server uses it once it has
// resolved the targets, and the screen uses it to fold a stored
// resolution's outcomes one at a time. Gold changes the pending gold;
// enemy points change nothing shown here. A named dwarf missing from the
// roster is a programmer error and throws.
export function applyAdventureOutcomeToNamedDwarves(
  revealState: AdventureRevealState,
  outcome: AdventureOutcome,
  affectedCharacterIds: readonly string[],
  findAbility: (
    character: Character,
  ) => CharacterAbility | undefined = findCharacterAbilityForCharacter,
): AdventureRevealState {
  switch (outcome.kind) {
    case "gold":
      return {
        ...revealState,
        pendingGold: revealState.pendingGold + outcome.amount,
      };
    case "enemyPoints":
      return revealState;
    case "experience":
    case "damage":
    case "heal":
    case "battleStat": {
      const nextExpeditionRoster = [...revealState.expeditionRoster];
      for (const affectedCharacterId of affectedCharacterIds) {
        const slotIndex = nextExpeditionRoster.findIndex(
          (character) => character?.id === affectedCharacterId,
        );
        const affectedCharacter = nextExpeditionRoster[slotIndex];
        if (slotIndex === -1 || !affectedCharacter) {
          throw new Error(
            `No dwarf ${affectedCharacterId} in the expedition roster.`,
          );
        }
        nextExpeditionRoster[slotIndex] = expeditionCharacterAfterOutcome(
          affectedCharacter,
          outcome,
          findAbility,
        );
      }
      return { ...revealState, expeditionRoster: nextExpeditionRoster };
    }
    default: {
      const unreachableOutcome: never = outcome;
      throw new Error(
        `Unknown adventure outcome: ${(unreachableOutcome as AdventureOutcome).kind}`,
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
      case "experience":
      case "damage":
      case "heal":
      case "battleStat": {
        const targetedDwarves = resolveDwarfTarget(
          currentOutcomeState.expeditionRoster,
          outcome.target,
          chooseRandomIndex,
          findAbility,
        );
        const affectedCharacterIds = targetedDwarves.map(
          (targetedDwarf) => targetedDwarf.character.id,
        );
        // the same step the screen folds (applyAdventureOutcomeToNamedDwarves)
        const nextExpeditionRoster = applyAdventureOutcomeToNamedDwarves(
          {
            expeditionRoster: currentOutcomeState.expeditionRoster,
            pendingGold: currentOutcomeState.pendingGold,
          },
          outcome,
          affectedCharacterIds,
          findAbility,
        ).expeditionRoster;
        const nextCampRoster = [...currentOutcomeState.campRoster];

        for (const { slotIndex, character } of targetedDwarves) {
          // Experience is permanent: the camp roster's dwarf in the same
          // slot gains it too.
          if (outcome.kind === "experience") {
            const campCharacter = currentOutcomeState.campRoster[slotIndex];
            if (campCharacter === null || campCharacter.id !== character.id) {
              throw new Error(
                `The camp and expedition rosters differ at slot ${slotIndex}.`,
              );
            }
            nextCampRoster[slotIndex] = gainExperience(
              campCharacter,
              outcome.amount,
              findAbility,
            );
          }
        }

        currentOutcomeState = {
          ...currentOutcomeState,
          campRoster:
            outcome.kind === "experience"
              ? nextCampRoster
              : currentOutcomeState.campRoster,
          expeditionRoster: nextExpeditionRoster,
        };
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
