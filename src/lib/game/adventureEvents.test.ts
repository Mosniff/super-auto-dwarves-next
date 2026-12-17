import { describe, it, expect } from "vitest";
import {
  ADVENTURE_EVENTS,
  findAdventureEvent,
  listAdventureEvents,
} from "./adventureEvents";

const KEBAB_CASE_ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// AE1-AE5 are guards over hand-written event data (like the template
// guards): they grow in value as the human adds events.
describe("adventureEvents", () => {
  it("AE1: every event is keyed by its own eventId", () => {
    expect(
      Object.entries(ADVENTURE_EVENTS)
        .filter(
          ([eventKey, adventureEvent]) => eventKey !== adventureEvent.eventId,
        )
        .map(([eventKey]) => eventKey),
    ).toEqual([]);
  });

  it("AE2: every event id and option id is lowercase kebab-case", () => {
    expect(
      listAdventureEvents().flatMap((adventureEvent) =>
        [
          adventureEvent.eventId,
          ...adventureEvent.options.map(
            (adventureOption) => adventureOption.optionId,
          ),
        ].filter((adventureId) => !KEBAB_CASE_ID_PATTERN.test(adventureId)),
      ),
    ).toEqual([]);
  });

  it("AE3: every event has at least one option, and its option ids are distinct", () => {
    expect(
      listAdventureEvents()
        .filter((adventureEvent) => {
          const optionIds = adventureEvent.options.map(
            (adventureOption) => adventureOption.optionId,
          );
          return (
            optionIds.length === 0 ||
            new Set(optionIds).size !== optionIds.length
          );
        })
        .map((adventureEvent) => adventureEvent.eventId),
    ).toEqual([]);
  });

  it("AE4: every event's weight is a positive integer", () => {
    expect(
      listAdventureEvents()
        .filter(
          (adventureEvent) =>
            !Number.isInteger(adventureEvent.weight) ||
            adventureEvent.weight <= 0,
        )
        .map((adventureEvent) => adventureEvent.eventId),
    ).toEqual([]);
  });

  it("AE5: every check has an integer base from 0 to 100 and non-zero integer bonuses", () => {
    expect(
      listAdventureEvents().flatMap((adventureEvent) =>
        adventureEvent.options
          .filter((adventureOption) => {
            const check = adventureOption.check;
            if (check === undefined) {
              return false;
            }
            return (
              !Number.isInteger(check.baseChancePercent) ||
              check.baseChancePercent < 0 ||
              check.baseChancePercent > 100 ||
              check.bonuses.some(
                (checkBonus) =>
                  !Number.isInteger(checkBonus.percentPerPoint) ||
                  checkBonus.percentPerPoint === 0,
              )
            );
          })
          .map(
            (adventureOption) =>
              `${adventureEvent.eventId}/${adventureOption.optionId}`,
          ),
      ),
    ).toEqual([]);
  });

  it("AE6: findAdventureEvent finds an event by id, and nothing for unknown or prototype ids", () => {
    expect([
      findAdventureEvent("placeholder-collapsed-tunnel")?.eventId,
      findAdventureEvent("no-such-event"),
      findAdventureEvent("toString"),
    ]).toEqual(["placeholder-collapsed-tunnel", undefined, undefined]);
  });

  it("AE7: listAdventureEvents lists every event", () => {
    expect(
      listAdventureEvents().map((adventureEvent) => adventureEvent.eventId),
    ).toEqual(Object.keys(ADVENTURE_EVENTS));
  });

  // deliberate assertion rewrite: the enemyDamage outcome is gone, so it leaves the positive-amount kinds (before: experience, damage, heal and enemyDamage; after: experience, damage and heal) — Phase 17 A4 (enemy damage removed)
  it("AE8: every outcome amount is an integer: positive for experience, damage and heal; non-zero for gold, battleStat and enemyPoints", () => {
    expect(
      listAdventureEvents().flatMap((adventureEvent) =>
        adventureEvent.options.flatMap((adventureOption) =>
          [
            ...adventureOption.successOutcomes,
            ...adventureOption.failureOutcomes,
          ]
            .filter((outcome) => {
              const mustBePositive =
                outcome.kind === "experience" ||
                outcome.kind === "damage" ||
                outcome.kind === "heal";
              return (
                !Number.isInteger(outcome.amount) ||
                (mustBePositive ? outcome.amount <= 0 : outcome.amount === 0)
              );
            })
            .map(
              (outcome) =>
                `${adventureEvent.eventId}/${adventureOption.optionId}/${outcome.kind}`,
            ),
        ),
      ),
    ).toEqual([]);
  });

  it("AE9: an option without a check has no failure outcomes (it always succeeds)", () => {
    expect(
      listAdventureEvents().flatMap((adventureEvent) =>
        adventureEvent.options
          .filter(
            (adventureOption) =>
              adventureOption.check === undefined &&
              adventureOption.failureOutcomes.length > 0,
          )
          .map(
            (adventureOption) =>
              `${adventureEvent.eventId}/${adventureOption.optionId}`,
          ),
      ),
    ).toEqual([]);
  });
});
