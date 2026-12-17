import type { ChooseRandomIndex } from "./chooseRandomIndex";
import { findAdventureEvent, type AdventureEvent } from "./adventureEvents";

// Which events a day's adventure can be (Phase 17, the human's rules): a
// depth table picks a pool, like the enemy lists; within it the pick is
// weighted by each event's weight; and an event doesn't come up again in a
// run until the whole pool has been seen. The pools and the table are the
// human's to set; the ones marked PLACEHOLDER are stand-ins until then.

export interface AdventureEventPool {
  readonly adventureEventPoolId: string;
  readonly adventureEventIds: readonly string[];
}

// Which pool a depth uses: the last breakpoint whose fromDepth is at or
// below the depth. Ordered by fromDepth ascending, starting at depth 1; the
// last entry is open-ended.
export interface AdventureEventPoolDepthBreakpoint {
  readonly fromDepth: number;
  readonly adventureEventPoolId: string;
}

export const ADVENTURE_EVENT_POOLS: Readonly<
  Record<string, AdventureEventPool>
> = {
  // PLACEHOLDER (Phase 17): every event, at every depth, until the human
  // sets the real pools.
  "placeholder-every-event": {
    adventureEventPoolId: "placeholder-every-event",
    adventureEventIds: [
      "placeholder-collapsed-tunnel",
      "placeholder-toll-bridge",
    ],
  },
};

export const ADVENTURE_EVENT_POOL_DEPTH_BREAKPOINTS: readonly AdventureEventPoolDepthBreakpoint[] =
  [{ fromDepth: 1, adventureEventPoolId: "placeholder-every-event" }];

export function chooseAdventureEventPoolIdForDepth(
  depth: number,
  poolDepthBreakpoints: readonly AdventureEventPoolDepthBreakpoint[],
): string {
  let chosenAdventureEventPoolId: string | undefined;

  for (const poolDepthBreakpoint of poolDepthBreakpoints) {
    if (poolDepthBreakpoint.fromDepth <= depth) {
      chosenAdventureEventPoolId = poolDepthBreakpoint.adventureEventPoolId;
    }
  }

  if (chosenAdventureEventPoolId === undefined) {
    throw new Error(`No adventure event pool covers depth ${depth}.`);
  }

  return chosenAdventureEventPoolId;
}

export interface AdventureEventChoice {
  adventureEventId: string;
  // the run's seen list after this pick: any refill applied, then the
  // chosen event added
  nextSeenAdventureEventIds: string[];
}

// The tables are injected last, defaulting to the real ones, so tests can
// pass fixtures. chooseRandomIndex is called exactly once, with the total
// weight of the eligible events.
export function chooseAdventureEvent(
  depth: number,
  seenAdventureEventIds: readonly string[],
  chooseRandomIndex: ChooseRandomIndex,
  adventureEventPools: Readonly<
    Record<string, AdventureEventPool>
  > = ADVENTURE_EVENT_POOLS,
  poolDepthBreakpoints: readonly AdventureEventPoolDepthBreakpoint[] = ADVENTURE_EVENT_POOL_DEPTH_BREAKPOINTS,
  findEvent: (
    adventureEventId: string,
  ) => AdventureEvent | undefined = findAdventureEvent,
): AdventureEventChoice {
  const adventureEventPoolId = chooseAdventureEventPoolIdForDepth(
    depth,
    poolDepthBreakpoints,
  );
  const adventureEventPool = Object.hasOwn(
    adventureEventPools,
    adventureEventPoolId,
  )
    ? adventureEventPools[adventureEventPoolId]
    : undefined;
  if (adventureEventPool === undefined) {
    throw new Error(`Unknown adventure event pool: ${adventureEventPoolId}`);
  }

  const poolEvents = adventureEventPool.adventureEventIds.map(
    (adventureEventId) => {
      const adventureEvent = findEvent(adventureEventId);
      if (adventureEvent === undefined) {
        throw new Error(`Unknown adventure event: ${adventureEventId}`);
      }
      return adventureEvent;
    },
  );

  const unseenPoolEvents = poolEvents.filter(
    (adventureEvent) => !seenAdventureEventIds.includes(adventureEvent.eventId),
  );

  // The refill: once the whole pool has been seen, its events are cleared
  // from the seen list (other pools' events stay) and the pick is made from
  // the whole pool.
  const poolIsUsedUp = unseenPoolEvents.length === 0;
  const eligibleEvents = poolIsUsedUp ? poolEvents : unseenPoolEvents;
  const seenAfterRefill = poolIsUsedUp
    ? seenAdventureEventIds.filter(
        (seenAdventureEventId) =>
          !adventureEventPool.adventureEventIds.includes(seenAdventureEventId),
      )
    : [...seenAdventureEventIds];

  const totalWeight = eligibleEvents.reduce(
    (weightTotal, adventureEvent) => weightTotal + adventureEvent.weight,
    0,
  );
  let remainingWeightIndex = chooseRandomIndex(totalWeight);
  let chosenEvent = eligibleEvents[eligibleEvents.length - 1];
  for (const adventureEvent of eligibleEvents) {
    if (remainingWeightIndex < adventureEvent.weight) {
      chosenEvent = adventureEvent;
      break;
    }
    remainingWeightIndex -= adventureEvent.weight;
  }

  return {
    adventureEventId: chosenEvent.eventId,
    nextSeenAdventureEventIds: [...seenAfterRefill, chosenEvent.eventId],
  };
}
