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

function renderAdventure(
  resolution: AdventureResolution | null,
  chooseAdventureOptionAction: (
    formData: FormData,
  ) => Promise<void> = async () => {},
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
        expeditionRoster={expeditionRoster}
        adventureEventId="placeholder-collapsed-tunnel"
        resolution={resolution}
        revision={8}
        chooseAdventureOptionAction={chooseAdventureOptionAction}
      />
    </GameScreen>,
  );
}

describe("AdventureScreen (the stand-in)", () => {
  it("AS1: shows the event's title and text, and one button per option with its odds (none for an option without a check)", () => {
    renderAdventure(null);

    expect({
      title: screen.getByRole("heading", { level: 2 }).textContent,
      body: screen.queryByText("Rubble blocks the tunnel ahead.") !== null,
      options: Array.from(
        document.querySelectorAll("[data-adventure-option]"),
      ).map((optionButton) => [
        optionButton.getAttribute("data-adventure-option"),
        optionButton.getAttribute("data-adventure-option-odds"),
        optionButton.textContent,
      ]),
    }).toEqual({
      title: "[Placeholder] A collapsed tunnel",
      body: true,
      options: [
        ["dig-through", "30", "Dig through (30% chance)"],
        ["go-around", "certain", "Go around"],
      ],
    });
  });

  it("AS2: choosing an option sends its id and the revision", async () => {
    const sentFormDatas: FormData[] = [];
    const chooseAdventureOptionAction = vi.fn(async (formData: FormData) => {
      sentFormDatas.push(formData);
    });
    renderAdventure(null, chooseAdventureOptionAction);

    fireEvent.click(screen.getByRole("button", { name: "Go around" }));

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
});
