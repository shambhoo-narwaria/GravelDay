import { SkipForward, Volume2, VolumeX } from "lucide-react";
import { game as g, settings } from "../store";
import { songs } from "../engine/AudioEngine";
export function Music() {
  const s = g.settings;
  return (
    <div className="music">
      <button
        title="Toggle audio"
        onClick={() => settings({ muted: !s.muted })}
      >
        {s.muted ? <VolumeX /> : <Volume2 />}
        <span>
          {s.song + 1}/6 · {songs[s.song]}
        </span>
      </button>
      <button
        title="Next song"
        onClick={() => settings({ song: (s.song + 1) % 6 })}
      >
        <SkipForward />
      </button>
    </div>
  );
}
