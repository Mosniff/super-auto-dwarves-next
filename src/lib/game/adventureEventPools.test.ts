import { describe, it, expect, vi } from "vitest";
import type { AdventureEvent } from "./adventureEvents";
import { findAdventureEvent, listAdventureEvents } from "./adventureEvents";
import {
  ADVENTURE_EVENT_POOLS,
  ADVENTURE_EVENT_POOL_DEPTH_BREAKPOINTS,
  chooseAdventureEvent,
  chooseAdventureEventPoolIdForDepth,
  type AdventureEventPool,
  type AdventureEventPoolDepthBreakpoint,
} from "./adventureEventPools";

const KEBAB_CASE_ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function buildFixtureEvent(eventId: string, weight: number): AdventureEvent {
  return {
    eventId,
    weight,
    options: [
      { optionId: "walk-on", successOutcomes: [], failureOutcomes: [] },
    ],
  };
}

const fixtureEvents: Record<string, AdventureEvent> = {
  common: buildFixtureEvent("common", 3),
  rare: buildFixtureEvent("rare", 1),
  deep: buildFixtureEvent("deep", 1),
};

function findFixtureEvent(
  adventureEventId: string,
): AdventureEvent | undefined {
  return Object.hasOwn(fixtureEvents, adventureEventId)
    ? fixtureEvents[adventureEventId]
    : undefined;
}

const fixturePools: Record<string, AdventureEventPool> = {
  shallow: {
    adventureEventPoolId: "shallow",
    adventureEventIds: ["rare", "common"],
  },
  deeper: { adventureEventPoolId: "deeper", adventureEventIds: ["deep"] },
};

const fixtureBreakpoints: AdventureEventPoolDepthBreakpoint[] = [
  { fromDepth: 1, adventureEventPoolId: "shallow" },
  { fromDepth: 3, adventureEventPoolId: "deeper" },
];

function chooseFixtureEvent(
  depth: number,
  seenAdventureEventIds: string[],
  chooseRandomIndex: (optionCount: number) => number,
) {
  return chooseAdventureEvent(
    depth,
    seenAdventureEventIds,
    chooseRandomIndex,
    fixturePools,
    fixtureBreakpoints,
    findFixtureEvent,
  );
}

describe("chooseAdventureEventPoolIdForDepth", () => {
  it("EP1: picks the last breakpoint at or below the depth; the last is open-ended", () => {
    expect(
      [1, 2, 3, 40].map((depth) =>
        chooseAdventureEventPoolIdForDepth(depth, fixtureBreakpoints),
      ),
    ).toEqual(["shallow", "shallow", "deeper", "deeper"]);
  });

  it("EP2: throws when no breakpoint covers the depth", () => {
    expect(() =>
      chooseAdventureEventPoolIdForDepth(0, fixtureBreakpoints),
    ).toThrow();
  });
});

describe("chooseAdventureEvent", () => {
  it("EP3: the pick is weighted: one roll over the total weight, walked in pool order", () => {
    // the shallow pool is rare (weight 1) then common (weight 3): index 0 is
    // rare, indexes 1 to 3 are common
    const randomCallArguments: number[] = [];
    const pickedEventIds = [0, 1, 3].map(
      (rolledIndex) =>
        chooseFixtureEvent(1, [], (optionCount) => {
          randomCallArguments.push(optionCount);
          return rolledIndex;
        }).adventureEventId,
    );

    expect({ pickedEventIds, randomCallArguments }).toEqual({
      pickedEventIds: ["rare", "common", "common"],
      randomCallArguments: [4, 4, 4],
    });
  });

  it("EP4: seen events are left out, and the chosen event joins the seen list", () => {
    const chooseRandomIndex = vi.fn(() => 0);

    expect({
      choice: chooseFixtureEvent(1, ["rare"], chooseRandomIndex),
      randomCallArguments: chooseRandomIndex.mock.calls,
    }).toEqual({
      choice: {
        adventureEventId: "common",
        nextSeenAdventureEventIds: ["rare", "common"],
      },
      randomCallArguments: [[3]],
    });
  });

  it("EP5: when the whole pool has been seen, its events are cleared (other pools' stay) and the whole pool is eligible", () => {
    const chooseRandomIndex = vi.fn(() => 0);

    expect({
      choice: chooseFixtureEvent(
        1,
        ["common", "deep", "rare"],
        chooseRandomIndex,
      ),
      randomCallArguments: chooseRandomIndex.mock.calls,
    }).toEqual({
      choice: {
        adventureEventId: "rare",
        nextSeenAdventureEventIds: ["deep", "rare"],
      },
      randomCallArguments: [[4]],
    });
  });

  it("EP6: the depth decides the pool", () => {
    expect(chooseFixtureEvent(3, [], () => 0).adventureEventId).toBe("deep");
  });

  it("EP7: the seen list passed in is not changed", () => {
    const seenAdventureEventIds = ["rare"];

    chooseFixtureEvent(1, seenAdventureEventIds, () => 0);

    expect(seenAdventureEventIds).toEqual(["rare"]);
  });

  it("EP8: throws for a pool or an event that doesn't exist", () => {
    expect(
      [
        () =>
          chooseAdventureEvent(
            1,
            [],
            () => 0,
            fixturePools,
            [{ fromDepth: 1, adventureEventPoolId: "missing" }],
            findFixtureEvent,
          ),
        () =>
          chooseAdventureEvent(
            1,
            [],
            () => 0,
            {
              broken: {
                adventureEventPoolId: "broken",
                adventureEventIds: ["no-such-event"],
              },
            },
            [{ fromDepth: 1, adventureEventPoolId: "broken" }],
            findFixtureEvent,
          ),
      ].map((choose) => {
        try {
          choose();
          return "no error";
        } catch {
          return "threw";
        }
      }),
    ).toEqual(["threw", "threw"]);
  });

  it("EP9: with the real tables, a depth-1 pick is one of the real events", () => {
    const { adventureEventId } = chooseAdventureEvent(1, [], () => 0);

    expect(findAdventureEvent(adventureEventId)?.eventId).toBe(
      adventureEventId,
    );
  });
});

// EP10-EP11 are guards over hand-written data, like the enemy lists'.
describe("the adventure event pools and depth table", () => {
  it("EP10: every pool is keyed by its own kebab-case id and lists at least one real event, each once", () => {
    expect(
      Object.entries(ADVENTURE_EVENT_POOLS)
        .filter(([poolKey, adventureEventPool]) => {
          const eventIds = adventureEventPool.adventureEventIds;
          return (
            poolKey !== adventureEventPool.adventureEventPoolId ||
            !KEBAB_CASE_ID_PATTERN.test(poolKey) ||
            eventIds.length === 0 ||
            new Set(eventIds).size !== eventIds.length ||
            eventIds.some(
              (adventureEventId) =>
                findAdventureEvent(adventureEventId) === undefined,
            )
          );
        })
        .map(([poolKey]) => poolKey),
    ).toEqual([]);
  });

  it("EP11: the depth table starts at depth 1, rises strictly and names real pools", () => {
    const fromDepths = ADVENTURE_EVENT_POOL_DEPTH_BREAKPOINTS.map(
      (poolDepthBreakpoint) => poolDepthBreakpoint.fromDepth,
    );

    expect({
      startsAtDepthOne: fromDepths[0] === 1,
      risesStrictly: fromDepths.every(
        (fromDepth, breakpointIndex) =>
          breakpointIndex === 0 || fromDepth > fromDepths[breakpointIndex - 1],
      ),
      unknownPoolIds: ADVENTURE_EVENT_POOL_DEPTH_BREAKPOINTS.filter(
        (poolDepthBreakpoint) =>
          !Object.hasOwn(
            ADVENTURE_EVENT_POOLS,
            poolDepthBreakpoint.adventureEventPoolId,
          ),
      ).map((poolDepthBreakpoint) => poolDepthBreakpoint.adventureEventPoolId),
    }).toEqual({
      startsAtDepthOne: true,
      risesStrictly: true,
      unknownPoolIds: [],
    });
  });

  it("EP12: every event is in at least one pool, so none is unreachable", () => {
    const pooledEventIds = Object.values(ADVENTURE_EVENT_POOLS).flatMap(
      (adventureEventPool) => adventureEventPool.adventureEventIds,
    );

    expect(
      listAdventureEvents()
        .map((adventureEvent) => adventureEvent.eventId)
        .filter(
          (adventureEventId) => !pooledEventIds.includes(adventureEventId),
        ),
    ).toEqual([]);
  });
});
