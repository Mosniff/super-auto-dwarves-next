// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import {
  fireEvent,
  renderWithMessages,
  screen,
  waitFor,
} from "@/test/renderWithMessages";
import type { CampRoster } from "@/lib/game/campRoster";
import type { AdventureResolution } from "@/lib/game/expedition";
import { buildTestCharacter } from "@/test/characterFixtures";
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
function renderAdventure(
  resolution: AdventureResolution | null,
  chooseAdventureOptionAction: (
    formData: FormData,
  ) => Promise<void> = async () => {},
  pendingGold = 0,
  roster: CampRoster = expeditionRoster,
) {
  return renderWithMessages(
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
    </GameScreen>,
  );
}

describe("AdventureScreen", () => {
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

  it("AS3: once chosen, the options are gone and the roll and the outcome text show", () => {
    renderAdventure({
      optionId: "dig-through",
      optionRoll: {
        rollKind: "rolled",
        chancePercent: 30,
        rolledValue: 64,
        succeeded: false,
      },
      affectedCharacterIdsByOutcome: [["dwarf-1"]],
    });

    expect({
      optionButtons: document.querySelectorAll("[data-adventure-option]")
        .length,
      roll: document.querySelector("[data-adventure-roll]")?.textContent,
      failureText: screen.queryByText("The rubble won't budge.") !== null,
      succeeded: document
        .querySelector("[data-adventure-resolution]")
        ?.getAttribute("data-adventure-resolution-succeeded"),
    }).toEqual({
      optionButtons: 0,
      roll: "Rolled 64: 30 or less succeeds",
      failureText: true,
      succeeded: "false",
    });
  });

  it("AS4: a certain option shows its success text and no roll", () => {
    renderAdventure({
      optionId: "go-around",
      optionRoll: { rollKind: "certain" },
      affectedCharacterIdsByOutcome: [],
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

  it("AS8: the roster's cards show skill badges on the adventure (Phase 17 A6a)", () => {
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
    ).toEqual([["mining", "Mining 3"]]);
  });
});
