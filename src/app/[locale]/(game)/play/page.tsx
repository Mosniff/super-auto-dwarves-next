import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { AdventureScreen } from "@/components/game/AdventureScreen";
import { BattleScreen } from "@/components/game/BattleScreen";
import { CampScreen } from "@/components/game/CampScreen";
import { GameHeader } from "@/components/game/GameHeader";
import { GameOverScreen } from "@/components/game/GameOverScreen";
import { GameScreen } from "@/components/game/GameScreen";
import { readCurrentUserId } from "@/lib/supabase/readCurrentUserId";
import { prismaGameRepository } from "@/lib/persistence/prismaGameRepository";
import { loadSavedGameForUser } from "@/lib/persistence/loadSavedGameForUser";
import { listCharacterTemplates } from "@/lib/game/characterTemplates";
import { resolveCampBattle } from "@/lib/game/resolveCampBattle";
import { storedBattleOutcome } from "@/lib/game/storedBattleOutcome";
import { battleCampRoster } from "@/lib/game/expedition";
import {
  advanceGameAction,
  buyCharacterAction,
  chooseAdventureOptionAction,
  endRunAction,
  mergeCharacterAction,
  repositionCharacterAction,
  sellCharacterAction,
} from "../../gameActions";

// Never signs anyone in. It renders whichever screen the saved phase
// dictates — camp in campPhase, the adventure in adventurePhase (Phase 17),
// battle in battlePhase. The battle is
// resolved here, on the server, from the saved camp roster against the
// stored enemy encounter (Phase 13); it is deterministic, so a reload
// replays the identical battle.
export default async function PlayPage() {
  const userId = await readCurrentUserId();

  if (userId === null) {
    const locale = await getLocale();
    redirect({ href: "/", locale });
    return;
  }

  const savedGame = await loadSavedGameForUser(userId, prismaGameRepository);

  if (savedGame === null) {
    const locale = await getLocale();
    redirect({ href: "/saves", locale });
    return;
  }

  if (savedGame.gameState.phase === "campPhase") {
    return (
      <GameScreen
        phase={savedGame.gameState.phase}
        header={
          <GameHeader
            day={savedGame.gameState.day}
            gamePhase={savedGame.gameState.phase}
            advanceGameAction={advanceGameAction}
          />
        }
      >
        <CampScreen
          playerCampRoster={savedGame.gameState.playerRoster}
          gold={savedGame.gameState.gold}
          characterShopSlots={savedGame.gameState.characterShopSlots}
          characterTemplates={listCharacterTemplates()}
          revision={savedGame.revision}
          buyCharacterAction={buyCharacterAction}
          repositionCharacterAction={repositionCharacterAction}
          mergeCharacterAction={mergeCharacterAction}
          sellCharacterAction={sellCharacterAction}
        />
      </GameScreen>
    );
  }

  if (savedGame.gameState.phase === "adventurePhase") {
    const expedition = savedGame.gameState.expedition;
    if (expedition === null) {
      // the loader's phase invariant makes this unreachable
      throw new Error("An adventurePhase game must have an expedition.");
    }

    return (
      <GameScreen
        phase={savedGame.gameState.phase}
        header={
          <GameHeader
            day={savedGame.gameState.day}
            gamePhase={savedGame.gameState.phase}
            advanceGameAction={advanceGameAction}
          />
        }
      >
        <AdventureScreen
          expeditionRoster={expedition.expeditionRoster}
          adventureEventId={expedition.adventureEventId}
          resolution={expedition.resolution}
          pendingGold={expedition.pendingGold}
          revision={savedGame.revision}
          chooseAdventureOptionAction={chooseAdventureOptionAction}
        />
      </GameScreen>
    );
  }

  // Present in battlePhase: buildGameStateFromLoadedRecord rejects a
  // battlePhase save without one (Phase 13).
  const enemyEncounter = savedGame.gameState.enemyEncounter;

  if (enemyEncounter === null) {
    throw new Error("A battlePhase game has no stored enemy encounter.");
  }

  // The battle fights with the day's expedition roster (Phase 17), the
  // same roster storedBattleOutcome resolves, so the battle shown and the
  // game-over decision can't disagree.
  const expeditionRoster = battleCampRoster(savedGame.gameState);
  const resolvedBattle = resolveCampBattle(expeditionRoster, enemyEncounter);

  // Decided here, on the server, from the stored battle (Phase 13): a lost
  // battle turns the header button into Continue and supplies the
  // game-over screen. The client never decides that the run is over.
  const isRunLost = storedBattleOutcome(savedGame.gameState) === "enemyWin";

  return (
    <GameScreen
      phase={savedGame.gameState.phase}
      header={
        <GameHeader
          day={savedGame.gameState.day}
          gamePhase={savedGame.gameState.phase}
          advanceGameAction={advanceGameAction}
          isRunLost={isRunLost}
        />
      }
      gameOverScreen={
        isRunLost ? (
          <GameOverScreen
            day={savedGame.gameState.day}
            depth={savedGame.gameState.depth}
            endRunAction={endRunAction}
          />
        ) : undefined
      }
    >
      <BattleScreen
        resolvedBattle={resolvedBattle}
        playerCampRoster={expeditionRoster}
      />
    </GameScreen>
  );
}
