import type { Character } from "./character";
import type { CharacterAbility } from "./characterAbilities";
import { findCharacterAbilityForCharacter } from "./characterAbilityLookup";
import type { CampRoster } from "./campRoster";
import { levelFromExperience } from "./characterExperience";
import { characterSkillValue } from "./characterSkills";
import type { ChooseRandomIndex } from "./chooseRandomIndex";
import type {
  AdventureCheckProperty,
  AdventureOption,
} from "./adventureEvents";

// The chance of an option with a check is clamped to this range (the
// human's calls: nothing is ever certain, nothing is ever hopeless).
export const ADVENTURE_MINIMUM_CHANCE_PERCENT = 5;
export const ADVENTURE_MAXIMUM_CHANCE_PERCENT = 95;

// What the player is shown, and what the server rolls against.
export type AdventureOptionOdds =
  { oddsKind: "certain" } | { oddsKind: "roll"; chancePercent: number };

export type AdventureOptionRoll =
  | { rollKind: "certain" }
  | {
      rollKind: "rolled";
      chancePercent: number;
      rolledValue: number;
      succeeded: boolean;
    };

export function adventurePartyPropertyValue(
  property: AdventureCheckProperty,
  campRoster: CampRoster,
  findAbility: (
    character: Character,
  ) => CharacterAbility | undefined = findCharacterAbilityForCharacter,
): number {
  const partyCharacters = campRoster.filter(
    (character): character is Character => character !== null,
  );

  switch (property.kind) {
    case "skill":
      return partyCharacters.reduce(
        (skillTotal, character) =>
          skillTotal +
          characterSkillValue(character, property.skillId, findAbility),
        0,
      );
    case "classCount":
      return partyCharacters.filter((character) =>
        character.characterClassIds.includes(property.classId),
      ).length;
    case "partyStatTotal":
      return partyCharacters.reduce(
        (statTotal, character) => statTotal + character[property.stat],
        0,
      );
    case "frontStat": {
      const frontCharacter = partyCharacters[0];
      return frontCharacter === undefined ? 0 : frontCharacter[property.stat];
    }
    case "highestLevel":
      return partyCharacters.reduce(
        (highestLevel, character) =>
          Math.max(highestLevel, levelFromExperience(character.experience)),
        0,
      );
    case "totalLevels":
      return partyCharacters.reduce(
        (levelTotal, character) =>
          levelTotal + levelFromExperience(character.experience),
        0,
      );
    case "partySize":
      return partyCharacters.length;
    default: {
      const unreachableProperty: never = property;
      throw new Error(
        `Unknown adventure check property: ${(unreachableProperty as AdventureCheckProperty).kind}`,
      );
    }
  }
}

export function adventureOptionOdds(
  adventureOption: AdventureOption,
  campRoster: CampRoster,
  findAbility: (
    character: Character,
  ) => CharacterAbility | undefined = findCharacterAbilityForCharacter,
): AdventureOptionOdds {
  const check = adventureOption.check;
  if (check === undefined) {
    return { oddsKind: "certain" };
  }

  const unclampedChancePercent = check.bonuses.reduce(
    (chancePercent, checkBonus) =>
      chancePercent +
      checkBonus.percentPerPoint *
        adventurePartyPropertyValue(
          checkBonus.property,
          campRoster,
          findAbility,
        ),
    check.baseChancePercent,
  );

  return {
    oddsKind: "roll",
    chancePercent: Math.min(
      ADVENTURE_MAXIMUM_CHANCE_PERCENT,
      Math.max(ADVENTURE_MINIMUM_CHANCE_PERCENT, unclampedChancePercent),
    ),
  };
}

export function rollAdventureOption(
  adventureOption: AdventureOption,
  campRoster: CampRoster,
  chooseRandomIndex: ChooseRandomIndex,
  findAbility: (
    character: Character,
  ) => CharacterAbility | undefined = findCharacterAbilityForCharacter,
): AdventureOptionRoll {
  const optionOdds = adventureOptionOdds(
    adventureOption,
    campRoster,
    findAbility,
  );
  if (optionOdds.oddsKind === "certain") {
    return { rollKind: "certain" };
  }

  // 1 to 100; at or below the chance succeeds
  const rolledValue = chooseRandomIndex(100) + 1;

  return {
    rollKind: "rolled",
    chancePercent: optionOdds.chancePercent,
    rolledValue,
    succeeded: rolledValue <= optionOdds.chancePercent,
  };
}
