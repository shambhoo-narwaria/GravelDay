import { save } from "./SaveManager";
export const UNLOCK_ALL_STORY_MISSIONS = false;
export class GameModeManager {
  mode: "FREE_DRIVE" | "STORY" = "FREE_DRIVE";
  selected?: number;
  open() {
    this.mode = "STORY";
    this.selected = undefined;
  }
  free() {
    this.mode = "FREE_DRIVE";
  }
  unlocked(id: number) {
    return (
      UNLOCK_ALL_STORY_MISSIONS || id <= save.data.story.highestUnlockedMission
    );
  }
}
export const modes = new GameModeManager();
