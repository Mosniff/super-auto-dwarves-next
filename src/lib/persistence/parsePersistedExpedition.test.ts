import { describe, it, expect } from "vitest";
import { createEmptyCampRoster } from "@/lib/game/campRoster";
import { buildTestCharacter } from "@/test/characterFixtures";
import {
  buildTestAdventureResolution,
  buildTestExpedition,
} from "@/test/expeditionFixtures";
import {
  parsePersistedExpedition,
  parsePersistedSeenAdventureEventIds,
} from "./parsePersistedExpedition";

function doesParseThrow(parse: () => unknown): boolean {
  try {
    parse();
    return false;
  } catch {
    return true;
  }
}

const expeditionRosterWithOneDwarf = createEmptyCampRoster();
expeditionRosterWithOneDwarf[2] = buildTestCharacter({ id: "dwarf-1", hp: 0 });

// deliberate test-data update: the expedition has no battle modifiers any more (before: battleModifiers with one enemyDamage modifier; after: no such field) — Phase 17 A4 (enemy damage removed)
const fullExpedition = buildTestExpedition({
  expeditionRoster: expeditionRosterWithOneDwarf,
  adventureEventId: "placeholder-toll-bridge",
  adventureSeed: 4294967295,
  pendingGold: -3,
  enemyPointsChange: 2,
  resolution: buildTestAdventureResolution({
    optionId: "force-across",
    optionRoll: {
      rollKind: "rolled",
      chancePercent: 30,
      rolledValue: 31,
      succeeded: false,
    },
    affectedCharacterIdsByOutcome: [["dwarf-1"], []],
  }),
});

describe("parsePersistedExpedition", () => {
  it("PX1: null is no expedition", () => {
    expect(parsePersistedExpedition(null)).toBeNull();
  });

  // deliberate assertion rewrite: the name no longer mentions a modifier (before: "…negative pending gold, a modifier, a rolled resolution…"; after: "…negative pending gold, a rolled resolution…") — Phase 17 A4 (enemy damage removed)
  it("PX2: a valid expedition (a downed dwarf, negative pending gold, a rolled resolution) comes back equal", () => {
    expect(
      parsePersistedExpedition(JSON.parse(JSON.stringify(fullExpedition))),
    ).toEqual(fullExpedition);
  });

  it("PX3: an unresolved expedition and a certain resolution are valid", () => {
    expect([
      parsePersistedExpedition(buildTestExpedition())?.resolution,
      parsePersistedExpedition(
        buildTestExpedition({ resolution: buildTestAdventureResolution() }),
      )?.resolution,
    ]).toEqual([null, buildTestAdventureResolution()]);
  });

  // deliberate assertion rewrite: the four malformed-modifier cases go with the modifier list (before: battleModifiers null, a playerStat modifier, an unknown enemy target, a zero amount; after: none of these) — Phase 17 A4 (enemy damage removed)
  it("PX4: throws for anything malformed", () => {
    const malformedExpeditions: unknown[] = [
      "expedition",
      [],
      { ...fullExpedition, expeditionRoster: [null] },
      { ...fullExpedition, adventureEventId: "" },
      { ...fullExpedition, adventureSeed: -1 },
      { ...fullExpedition, adventureSeed: 4294967296 },
      { ...fullExpedition, pendingGold: 1.5 },
      { ...fullExpedition, enemyPointsChange: "2" },
      { ...fullExpedition, resolution: "chosen" },
      {
        ...fullExpedition,
        resolution: { ...fullExpedition.resolution, optionId: "" },
      },
      {
        ...fullExpedition,
        resolution: {
          ...fullExpedition.resolution,
          optionRoll: {
            rollKind: "rolled",
            chancePercent: 30,
            rolledValue: 31,
            succeeded: true,
          },
        },
      },
      {
        ...fullExpedition,
        resolution: {
          ...fullExpedition.resolution,
          optionRoll: {
            rollKind: "rolled",
            chancePercent: 99,
            rolledValue: 10,
            succeeded: true,
          },
        },
      },
      {
        ...fullExpedition,
        resolution: {
          ...fullExpedition.resolution,
          affectedCharacterIdsByOutcome: [[1]],
        },
      },
    ];

    expect(
      malformedExpeditions.map((malformedExpedition) =>
        doesParseThrow(() => parsePersistedExpedition(malformedExpedition)),
      ),
    ).toEqual(malformedExpeditions.map(() => true));
  });

  it("PX7: a resolution needs a valid roster and integer pending gold from before the choice (Phase 17 A6c)", () => {
    const { expeditionRosterBeforeChoice, ...resolutionWithoutRoster } =
      fullExpedition.resolution ?? buildTestAdventureResolution();
    void expeditionRosterBeforeChoice;
    const malformedResolutions: unknown[] = [
      resolutionWithoutRoster,
      { ...fullExpedition.resolution, expeditionRosterBeforeChoice: [null] },
      { ...fullExpedition.resolution, pendingGoldBeforeChoice: undefined },
      { ...fullExpedition.resolution, pendingGoldBeforeChoice: 0.5 },
    ];

    expect({
      malformedThrow: malformedResolutions.map((malformedResolution) =>
        doesParseThrow(() =>
          parsePersistedExpedition({
            ...fullExpedition,
            resolution: malformedResolution,
          }),
        ),
      ),
      validComesBack: parsePersistedExpedition({
        ...fullExpedition,
        resolution: {
          ...fullExpedition.resolution,
          expeditionRosterBeforeChoice: expeditionRosterWithOneDwarf,
          pendingGoldBeforeChoice: -1,
        },
      })?.resolution,
    }).toEqual({
      malformedThrow: [true, true, true, true],
      validComesBack: {
        ...fullExpedition.resolution,
        expeditionRosterBeforeChoice: expeditionRosterWithOneDwarf,
        pendingGoldBeforeChoice: -1,
      },
    });
  });

  it("PX6: a stored expedition from before enemy damage was removed still loads, its leftover battle modifiers dropped", () => {
    expect(
      parsePersistedExpedition({ ...fullExpedition, battleModifiers: [] }),
    ).toEqual(fullExpedition);
  });
});

describe("parsePersistedSeenAdventureEventIds", () => {
  it("PX5: an array of non-empty strings comes back equal; anything else throws", () => {
    expect({
      valid: [
        parsePersistedSeenAdventureEventIds([]),
        parsePersistedSeenAdventureEventIds(["placeholder-toll-bridge"]),
      ],
      throws: [null, "placeholder-toll-bridge", [""], [1]].map(
        (malformedList) =>
          doesParseThrow(() =>
            parsePersistedSeenAdventureEventIds(malformedList),
          ),
      ),
    }).toEqual({
      valid: [[], ["placeholder-toll-bridge"]],
      throws: [true, true, true, true],
    });
  });
});
