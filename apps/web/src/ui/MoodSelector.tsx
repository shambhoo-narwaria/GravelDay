import { MoonStar, CloudRain, Sunrise } from "lucide-react";
import { moods } from "../engine/moodPresets";
import { game, settings } from "../store";
import { t } from "../i18n";
import "./moods.css";

const icons = [MoonStar, CloudRain, Sunrise];
export function MoodSelector({ compact = false }: { compact?: boolean }) {
  return (
    <div
      role="group"
      aria-label={t("Bengaluru mood")}
      className={"moods" + (compact ? " compact" : "")}
    >
      {moods.map((mood, i) => {
        const Icon = icons[i];
        return (
          <button
            key={mood}
            type="button"
            title={t(mood)}
            aria-label={t(mood)}
            aria-pressed={game.settings.mood === mood}
            onClick={() => settings({ mood })}
          >
            <Icon aria-hidden="true" />
            <span>{t(mood)}</span>
          </button>
        );
      })}
    </div>
  );
}
