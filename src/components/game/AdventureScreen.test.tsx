// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import {
  act,
  fireEvent,
  renderWithMessages,
  screen,
  waitFor,
} from "@/test/renderWithMessages";
import type { CampRoster } from "@/lib/game/campRoster";
import type { AdventureResolution } from "@/lib/game/expedition";
import { buildTestCharacter } from "@/test/characterFixtures";
import {
  ADVENTURE_OUTCOME_FINISH_DELAY_MS,
  ADVENTURE_OUTCOME_START_DELAY_MS,
  ADVENTURE_OUTCOME_STEP_MS,
} from "./adventureOutcomeBeats";
import {
  ADVENTURE_REVEAL_START_DELAY_MS,
  ADVENTURE_REVEAL_STAMP_DELAY_MS,
  ADVENTURE_REVEAL_TEXT_DELAY_MS,
  ADVENTURE_REVEAL_TUMBLE_MS,
} from "./adventureReveal";
import { AdventureScreen } from "./AdventureScreen";
import { GameScreen } from "./GameScreen";
import { PhaseAdvanceButton } from "./PhaseAdvanceButton";

// No miners and no Mining: on the placeholder tunnel, "Dig through" is its
// 30% base; "Go around" has no check.
const expeditionRoster: CampRoster = [
  buildTestCharacter({ id: "dwarf-1" }),
  null,
  null,
  null,
  null,
  null,
  null,
];

// deliberate test-helper rewrite: the screen now takes the pending gold, and the roster can be passed (before: resolution and action only; after: also pendingGold, default 0, and the roster, default expeditionRoster) — Phase 17 A6a
// deliberate test-helper rewrite: the element is built by buildAdventureElement, so a test can re-render the screen with new props (before: renderAdventure returned the render result of inline JSX; after: the same JSX from buildAdventureElement, and the render result also carries rerenderAdventure) — Phase 17 A6b
function renderAdventure(
  resolution: AdventureResolution | null,
  chooseAdventureOptionAction: (
    formData: FormData,
  ) => Promise<void> = async () => {},
  pendingGold = 0,
  roster: CampRoster = expeditionRoster,
) {
  const renderResult = renderWithMessages(
    buildAdventureElement(
      resolution,
      chooseAdventureOptionAction,
      pendingGold,
      roster,
    ),
  );

  function rerenderAdventure(nextResolution: AdventureResolution | null) {
    renderResult.rerender(
      buildAdventureElement(
        nextResolution,
        chooseAdventureOptionAction,
        pendingGold,
        roster,
      ),
    );
  }

  return { ...renderResult, rerenderAdventure };
}

function buildAdventureElement(
  resolution: AdventureResolution | null,
  chooseAdventureOptionAction: (formData: FormData) => Promise<void>,
  pendingGold: number,
  roster: CampRoster,
) {
  return (
    <GameScreen
      phase="adventurePhase"
      header={
        <PhaseAdvanceButton
          gamePhase="adventurePhase"
          advanceGameAction={async () => {}}
        />
      }
    >
      <AdventureScreen
        expeditionRoster={roster}
        adventureEventId="placeholder-collapsed-tunnel"
        resolution={resolution}
        pendingGold={pendingGold}
        revision={8}
        chooseAdventureOptionAction={chooseAdventureOptionAction}
      />
    </GameScreen>
  );
}

// What the reveal shows at a moment (Phase 17 A6b).
function observeReveal() {
  const stamp = document.querySelector("[data-adventure-stamp]");
  return {
    stage: document
      .querySelector("[data-adventure-resolution]")
      ?.getAttribute("data-adventure-reveal-stage"),
    optionButtons: document.querySelectorAll("[data-adventure-option]").length,
    diceFaces: Array.from(
      document.querySelectorAll("[data-adventure-die]"),
    ).map((die) => die.getAttribute("data-adventure-die-face")),
    target:
      document.querySelector("[data-adventure-roll-target]")?.textContent ??
      null,
    roll: document.querySelector("[data-adventure-roll]")?.textContent ?? null,
    stamp:
      stamp === null
        ? null
        : [stamp.getAttribute("data-adventure-stamp"), stamp.textContent],
    outcomeText:
      document.querySelector("[data-adventure-resolution-text]")?.textContent ??
      null,
    isAdvanceDisabled: screen
      .getByRole("button", { name: "To battle" })
      .hasAttribute("disabled"),
  };
}

describe("AdventureScreen", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  // deliberate assertion rewrite: each option now shows its chance in its own element ("100%" for an option without a check) and chips for what the chance is made of, and is named by its label and chance (before: "Dig through (30% chance)" / "Go around" as button text, data-adventure-option-odds "30" / "certain"; after: data-adventure-option-chance "30" / "100", the chips, and accessible names "Dig through, 30% chance" / "Go around, 100% chance") — Phase 17 A6a
  it("AS1: shows the event's title and text, and one option row per option with its chance and chips (100% and no chips without a check)", () => {
    renderAdventure(null);

    expect({
      title: screen.getByRole("heading", { level: 2 }).textContent,
      body: screen.queryByText("Rubble blocks the tunnel ahead.") !== null,
      options: Array.from(
        document.querySelectorAll("[data-adventure-option]"),
      ).map((optionButton) => [
        optionButton.getAttribute("data-adventure-option"),
        optionButton.getAttribute("data-adventure-option-chance"),
        optionButton.getAttribute("aria-label"),
        optionButton.querySelector("[data-adventure-option-chance-display]")
          ?.textContent,
        Array.from(optionButton.querySelectorAll("[data-adventure-chip]")).map(
          (chip) => [
            chip.getAttribute("data-adventure-chip"),
            chip.textContent,
          ],
        ),
      ]),
    }).toEqual({
      title: "[Placeholder] A collapsed tunnel",
      body: true,
      options: [
        [
          "dig-through",
          "30",
          "Dig through, 30% chance",
          "30%",
          [
            ["base", "base 30"],
            ["none", "Mining 0 +0"],
            ["none", "Miner ×0 +0"],
          ],
        ],
        ["go-around", "100", "Go around, 100% chance", "100%", []],
      ],
    });
  });

  // deliberate assertion rewrite: the option is found by its new accessible name (before: "Go around"; after: "Go around, 100% chance") — Phase 17 A6a
  it("AS2: choosing an option sends its id and the revision", async () => {
    const sentFormDatas: FormData[] = [];
    const chooseAdventureOptionAction = vi.fn(async (formData: FormData) => {
      sentFormDatas.push(formData);
    });
    renderAdventure(null, chooseAdventureOptionAction);

    fireEvent.click(
      screen.getByRole("button", { name: "Go around, 100% chance" }),
    );

    await waitFor(() =>
      expect(chooseAdventureOptionAction).toHaveBeenCalledTimes(1),
    );
    expect([
      sentFormDatas[0].get("optionId"),
      sentFormDatas[0].get("expectedRevision"),
    ]).toEqual(["go-around", "8"]);
  });

  // deliberate assertion rewrite: the advance now also waits for the outcomes to play on the roster after the text (before: the advance was enabled once the text showed; after: still disabled then, enabled once the one damage beat has played and finished) — Phase 17 A6c-2
  // deliberate assertion rewrite: the result is now revealed in stages — the dice at rest, tumbling, landed on the roll beside the target, the stamp, then the outcome text — and the advance waits for the end (before: the roll and the failure text showed at once; after: each stage is observed as fake time passes the reveal's constants) — Phase 17 A6b
  it("AS3: once chosen, the options are gone and the reveal plays: dice at rest, tumbling, landed beside the target, the stamp, then the outcome text, and only then the advance", () => {
    vi.useFakeTimers();
    renderAdventure({
      optionId: "dig-through",
      optionRoll: {
        rollKind: "rolled",
        chancePercent: 30,
        rolledValue: 64,
        succeeded: false,
      },
      affectedCharacterIdsByOutcome: [["dwarf-1"]],
      // deliberate test-data update: the resolution carries the state from before the choice (before: optionId, optionRoll and the targets only; after: also expeditionRosterBeforeChoice and pendingGoldBeforeChoice) — Phase 17 A6c-1
      expeditionRosterBeforeChoice: expeditionRoster,
      pendingGoldBeforeChoice: 0,
    });

    const observations = [observeReveal()];
    for (const stageLengthMs of [
      ADVENTURE_REVEAL_START_DELAY_MS,
      ADVENTURE_REVEAL_TUMBLE_MS,
      ADVENTURE_REVEAL_STAMP_DELAY_MS,
      ADVENTURE_REVEAL_TEXT_DELAY_MS,
      ADVENTURE_OUTCOME_START_DELAY_MS + ADVENTURE_OUTCOME_FINISH_DELAY_MS,
    ]) {
      act(() => {
        vi.advanceTimersByTime(stageLengthMs);
      });
      observations.push(observeReveal());
    }

    const landed = {
      optionButtons: 0,
      diceFaces: ["60", "4"],
      target: "Needs 30 or less",
      roll: "Rolled 64: 30 or less succeeds",
    };
    expect(observations).toEqual([
      {
        stage: "waiting",
        optionButtons: 0,
        diceFaces: ["", ""],
        target: null,
        roll: "",
        stamp: null,
        outcomeText: null,
        isAdvanceDisabled: true,
      },
      {
        stage: "tumbling",
        optionButtons: 0,
        diceFaces: ["30", "5"],
        target: null,
        roll: "",
        stamp: null,
        outcomeText: null,
        isAdvanceDisabled: true,
      },
      {
        ...landed,
        stage: "landed",
        stamp: null,
        outcomeText: null,
        isAdvanceDisabled: true,
      },
      {
        ...landed,
        stage: "stamped",
        stamp: ["failure", "Failed"],
        outcomeText: null,
        isAdvanceDisabled: true,
      },
      {
        ...landed,
        stage: "settled",
        stamp: ["failure", "Failed"],
        outcomeText: "The rubble won't budge.",
        isAdvanceDisabled: true,
      },
      {
        ...landed,
        stage: "settled",
        stamp: ["failure", "Failed"],
        outcomeText: "The rubble won't budge.",
        isAdvanceDisabled: false,
      },
    ]);
  });

  it("AS4: a certain option shows its success text and no roll", () => {
    renderAdventure({
      optionId: "go-around",
      optionRoll: { rollKind: "certain" },
      affectedCharacterIdsByOutcome: [],
      // deliberate test-data update: the resolution carries the state from before the choice (before: optionId, optionRoll and the targets only; after: also expeditionRosterBeforeChoice and pendingGoldBeforeChoice) — Phase 17 A6c-1
      expeditionRosterBeforeChoice: expeditionRoster,
      pendingGoldBeforeChoice: 0,
    });

    expect({
      roll: document.querySelector("[data-adventure-roll]"),
      successText: screen.queryByText("You take the long way round.") !== null,
    }).toEqual({ roll: null, successText: true });
  });

  it("AS5: the advance button is enabled only once an option has been chosen (no skipping)", () => {
    const { unmount } = renderAdventure(null);
    const disabledBeforeChoosing = screen
      .getByRole("button", { name: "To battle" })
      .hasAttribute("disabled");
    unmount();

    renderAdventure({
      optionId: "go-around",
      optionRoll: { rollKind: "certain" },
      affectedCharacterIdsByOutcome: [],
      // deliberate test-data update: the resolution carries the state from before the choice (before: optionId, optionRoll and the targets only; after: also expeditionRosterBeforeChoice and pendingGoldBeforeChoice) — Phase 17 A6c-1
      expeditionRosterBeforeChoice: expeditionRoster,
      pendingGoldBeforeChoice: 0,
    });

    expect({
      disabledBeforeChoosing,
      disabledAfterChoosing: screen
        .getByRole("button", { name: "To battle" })
        .hasAttribute("disabled"),
    }).toEqual({ disabledBeforeChoosing: true, disabledAfterChoosing: false });
  });

  it("AS6: the chips show each bonus's party value and change, raising green and lowering red, and the chance sums them (Phase 17 A6a)", () => {
    // a level 3 Urist (Mining 3) and a miner: 30 + 15 × 3 + 5 × 2 = 85
    const minersRoster: CampRoster = [
      buildTestCharacter({
        id: "urist",
        characterTemplateId: "urist",
        experience: 6,
        characterClassIds: ["miner"],
      }),
      buildTestCharacter({ id: "miner", characterClassIds: ["miner"] }),
      null,
      null,
      null,
      null,
      null,
    ];
    renderAdventure(null, undefined, 0, minersRoster);

    const digThrough = document.querySelector(
      '[data-adventure-option="dig-through"]',
    );
    expect({
      chance: digThrough?.getAttribute("data-adventure-option-chance"),
      chips: Array.from(
        digThrough?.querySelectorAll("[data-adventure-chip]") ?? [],
      ).map((chip) => [
        chip.getAttribute("data-adventure-chip"),
        chip.textContent,
      ]),
    }).toEqual({
      chance: "85",
      chips: [
        ["base", "base 30"],
        ["raises", "Mining 3 +45"],
        ["raises", "Miner ×2 +10"],
      ],
    });
  });

  it("AS7: the spoils pouch shows the pending gold, signed, in the slab (Phase 17 A6a)", () => {
    const { unmount } = renderAdventure(null, undefined, 2);
    const gainShown = document.querySelector(
      "[data-spoils-pouch-value]",
    )?.textContent;
    unmount();
    renderAdventure(null, undefined, -3);

    expect({
      gainShown,
      lossShown: document.querySelector("[data-spoils-pouch-value]")
        ?.textContent,
      lossGold: document
        .querySelector("[data-spoils-pouch]")
        ?.getAttribute("data-spoils-pouch-gold"),
    }).toEqual({ gainShown: "+2", lossShown: "−3", lossGold: "-3" });
  });

  // deliberate assertion rewrite: the skill badges are removed (the human: skills will be shown elsewhere later), so the adventure's cards show none (before: Urist showed a Mining 3 badge; after: no card shows a skill badge) — Phase 17 A6b-2
  it("AS8: the roster's cards show no skill badges on the adventure (Phase 17 A6a; badges removed in A6b-2)", () => {
    const skilledRoster: CampRoster = [
      buildTestCharacter({
        id: "urist",
        characterTemplateId: "urist",
        experience: 6,
      }),
      buildTestCharacter({ id: "plain" }),
      null,
      null,
      null,
      null,
      null,
    ];
    renderAdventure(null, undefined, 0, skilledRoster);

    expect(
      Array.from(document.querySelectorAll("[data-character-skill]")).map(
        (skillBadge) => [
          skillBadge.getAttribute("data-character-skill"),
          skillBadge.getAttribute("aria-label"),
        ],
      ),
    ).toEqual([]);
  });

  // deliberate assertion rewrite: the advance now also waits for the outcomes after the text, and this success has two to play (before: settled showed the advance enabled, before and after the re-render; after: still disabled at both moments, as the outcomes haven't finished) — Phase 17 A6c-2
  it("AS9: a choice arriving starts the reveal, a success stamps SUCCESS, and a re-render with the same choice never replays it (Phase 17 A6b)", () => {
    vi.useFakeTimers();
    const successfulDig: AdventureResolution = {
      optionId: "dig-through",
      optionRoll: {
        rollKind: "rolled",
        chancePercent: 30,
        rolledValue: 12,
        succeeded: true,
      },
      // deliberate test-data update: one target list per success outcome — the experience and then the gold (before: [["dwarf-1"]], one list for two outcomes; after: [["dwarf-1"], []]) — Phase 17 A6c-1
      affectedCharacterIdsByOutcome: [["dwarf-1"], []],
      // deliberate test-data update: the resolution carries the state from before the choice (before: optionId, optionRoll and the targets only; after: also expeditionRosterBeforeChoice and pendingGoldBeforeChoice) — Phase 17 A6c-1
      expeditionRosterBeforeChoice: expeditionRoster,
      pendingGoldBeforeChoice: 0,
    };
    const { rerenderAdventure } = renderAdventure(null);

    rerenderAdventure(successfulDig);
    const stageOnArrival = observeReveal().stage;

    act(() => {
      vi.advanceTimersByTime(
        ADVENTURE_REVEAL_START_DELAY_MS +
          ADVENTURE_REVEAL_TUMBLE_MS +
          ADVENTURE_REVEAL_STAMP_DELAY_MS +
          ADVENTURE_REVEAL_TEXT_DELAY_MS,
      );
    });
    const settled = observeReveal();

    rerenderAdventure({ ...successfulDig });
    act(() => {
      vi.advanceTimersByTime(ADVENTURE_REVEAL_START_DELAY_MS);
    });

    expect({
      stageOnArrival,
      settled: [
        settled.stage,
        settled.diceFaces,
        settled.stamp,
        settled.isAdvanceDisabled,
      ],
      afterRerender: [observeReveal().stage, observeReveal().isAdvanceDisabled],
    }).toEqual({
      stageOnArrival: "waiting",
      settled: ["settled", ["10", "2"], ["success", "Success"], true],
      afterRerender: ["settled", true],
    });
  });

  const revealToTextMs =
    ADVENTURE_REVEAL_START_DELAY_MS +
    ADVENTURE_REVEAL_TUMBLE_MS +
    ADVENTURE_REVEAL_STAMP_DELAY_MS +
    ADVENTURE_REVEAL_TEXT_DELAY_MS;

  it("AS10: the roster shows the state from before the choice until the outcome text, then a damage beat lands on the dwarf it hit (Phase 17 A6c-2)", () => {
    vi.useFakeTimers();
    const woundedRoster: CampRoster = [
      buildTestCharacter({ id: "dwarf-1", hp: 5 }),
      null,
      null,
      null,
      null,
      null,
      null,
    ];
    renderAdventure(
      {
        optionId: "dig-through",
        optionRoll: {
          rollKind: "rolled",
          chancePercent: 30,
          rolledValue: 64,
          succeeded: false,
        },
        affectedCharacterIdsByOutcome: [["dwarf-1"]],
        expeditionRosterBeforeChoice: expeditionRoster,
        pendingGoldBeforeChoice: 0,
      },
      undefined,
      0,
      woundedRoster,
    );

    function observeDamage() {
      return {
        hp: document
          .querySelector('[data-character-stat="hp"]')
          ?.getAttribute("data-character-stat-value"),
        hpLossFloater:
          document.querySelector('[data-battle-beat-floater="hpLoss"]')
            ?.textContent ?? null,
        isAdvanceDisabled: screen
          .getByRole("button", { name: "To battle" })
          .hasAttribute("disabled"),
      };
    }

    const observations = [observeDamage()];
    for (const waitMs of [
      revealToTextMs,
      ADVENTURE_OUTCOME_START_DELAY_MS,
      ADVENTURE_OUTCOME_FINISH_DELAY_MS,
    ]) {
      act(() => {
        vi.advanceTimersByTime(waitMs);
      });
      observations.push(observeDamage());
    }

    // the floater's own fade-out (motion's exit) isn't observed: once the
    // beat is over, only the hp and the advance are checked
    const afterFinish = observations[3];
    expect([
      ...observations.slice(0, 3),
      { hp: afterFinish.hp, isAdvanceDisabled: afterFinish.isAdvanceDisabled },
    ]).toEqual([
      { hp: "7", hpLossFloater: null, isAdvanceDisabled: true },
      { hp: "7", hpLossFloater: null, isAdvanceDisabled: true },
      { hp: "5", hpLossFloater: "−2 HP", isAdvanceDisabled: true },
      { hp: "5", isAdvanceDisabled: false },
    ]);
  });

  it("AS11: a success plays its outcomes one beat at a time: the XP floater, then the gold floater as the pouch counts it in (Phase 17 A6c-2)", () => {
    vi.useFakeTimers();
    const experiencedRoster: CampRoster = [
      buildTestCharacter({ id: "dwarf-1", experience: 1 }),
      null,
      null,
      null,
      null,
      null,
      null,
    ];
    renderAdventure(
      {
        optionId: "dig-through",
        optionRoll: {
          rollKind: "rolled",
          chancePercent: 30,
          rolledValue: 12,
          succeeded: true,
        },
        affectedCharacterIdsByOutcome: [["dwarf-1"], []],
        expeditionRosterBeforeChoice: expeditionRoster,
        pendingGoldBeforeChoice: 0,
      },
      undefined,
      2,
      experiencedRoster,
    );

    function observeSpoils() {
      return {
        pouch: document.querySelector("[data-spoils-pouch-value]")?.textContent,
        experienceFloater:
          document.querySelector('[data-roster-slot-floater="experience"]')
            ?.textContent ?? null,
        pouchFloater:
          document.querySelector("[data-spoils-pouch-floater]")?.textContent ??
          null,
        isAdvanceDisabled: screen
          .getByRole("button", { name: "To battle" })
          .hasAttribute("disabled"),
      };
    }

    const observations = [];
    for (const waitMs of [
      revealToTextMs,
      ADVENTURE_OUTCOME_START_DELAY_MS,
      ADVENTURE_OUTCOME_STEP_MS,
      ADVENTURE_OUTCOME_FINISH_DELAY_MS,
    ]) {
      act(() => {
        vi.advanceTimersByTime(waitMs);
      });
      observations.push(observeSpoils());
    }

    expect(observations).toEqual([
      {
        pouch: "0",
        experienceFloater: null,
        pouchFloater: null,
        isAdvanceDisabled: true,
      },
      {
        pouch: "0",
        experienceFloater: "+1 XP",
        pouchFloater: null,
        isAdvanceDisabled: true,
      },
      {
        pouch: "+2",
        experienceFloater: null,
        pouchFloater: "+2",
        isAdvanceDisabled: true,
      },
      {
        pouch: "+2",
        experienceFloater: null,
        pouchFloater: null,
        isAdvanceDisabled: false,
      },
    ]);
  });
});
