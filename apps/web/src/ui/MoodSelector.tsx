import { save } from "../engine/story/SaveManager";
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
            aria-pressed={!game.roam?.sunrise && game.settings.mood === mood}
            onClick={() => {
              if (game.roam) game.roam.sunrise = false;
              settings({ mood });
            }}
          >
            <Icon aria-hidden="true" />
            <span>{t(mood)}</span>
          </button>
        );
      })}
      {game.roam && !game.roam.story && save.data.story.storyCompleted && (
        <button
          title="Sunrise · Golden Mist"
          aria-label="Sunrise · Golden Mist"
          aria-pressed={game.roam.sunrise}
          onClick={() => {
            if (game.roam) game.roam.sunrise = true;
            game.update();
          }}
        >
          <Sunrise aria-hidden="true" />
          <span>Golden Mist</span>
        </button>
      )}
    </div>
  );
}

export function HeadlightSelector() {
  const s = game.settings;
  return (
    <label>
      {t("Headlights")}
      <select
        value={s.headlights}
        onChange={(e) =>
          settings({ headlights: e.target.value as typeof s.headlights })
        }
      >
        {["Auto", "On", "Off"].map((key) => (
          <option key={key} value={key}>
            {t(key)}
          </option>
        ))}
      </select>
    </label>
  );
}
