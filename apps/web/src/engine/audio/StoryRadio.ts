import type { Settings } from "../InputManager";

export type RadioLine = { speaker: string; text: string };

export type SpeakerProfile = {
  chirpHz: [number, number];
  pitch: number;
  rate: number;
  preferFemale: boolean;
  squelchHz: number;
};

export const SPEAKER_PROFILES: Record<string, SpeakerProfile> = {
  ROHAN: {
    chirpHz: [1280, 1680],
    pitch: 1.06,
    rate: 1.12,
    preferFemale: false,
    squelchHz: 2250,
  },
  MEERA: {
    chirpHz: [1560, 2080],
    pitch: 1.24,
    rate: 1.08,
    preferFemale: true,
    squelchHz: 2650,
  },
  VIKRAM: {
    chirpHz: [740, 560],
    pitch: 0.78,
    rate: 0.96,
    preferFemale: false,
    squelchHz: 1650,
  },
  KIRAN: {
    chirpHz: [1040, 1420],
    pitch: 0.92,
    rate: 1.08,
    preferFemale: false,
    squelchHz: 2050,
  },
  KABIR: {
    chirpHz: [920, 1080],
    pitch: 0.96,
    rate: 1.04,
    preferFemale: false,
    squelchHz: 1900,
  },
  UNKNOWN: {
    chirpHz: [1420, 980],
    pitch: 1.14,
    rate: 1.14,
    preferFemale: true,
    squelchHz: 2800,
  },
};

export function speakerProfile(speaker: string): SpeakerProfile {
  return SPEAKER_PROFILES[speaker.toUpperCase()] ?? SPEAKER_PROFILES.ROHAN;
}

const FEMALE_HINT =
  /\b(female|woman|zira|samantha|victoria|karen|veena|heera|neerja|priya|aditi|aria|jenny|sonia|natasha|susan|hazel|linda|google uk english female)\b/i;
const MALE_HINT =
  /\b(male|man|david|mark|alex|daniel|rishi|prabhat|ravi|george|ryan|guy|james|google uk english male)\b/i;

export function pickSpeechVoice(
  voices: readonly SpeechSynthesisVoice[],
  preferFemale: boolean,
): SpeechSynthesisVoice | undefined {
  const english = voices.filter((v) => /^en\b/i.test(v.lang));
  if (!english.length) return voices[0];

  const hint = preferFemale ? FEMALE_HINT : MALE_HINT;
  const opposite = preferFemale ? MALE_HINT : FEMALE_HINT;

  // Prefer Indian English if matching gender hint, then any English matching gender hint, then Indian English, then default English.
  const indian = english.filter((v) => /en[-_]IN/i.test(v.lang));
  return (
    indian.find((v) => hint.test(v.name)) ??
    english.find((v) => hint.test(v.name)) ??
    indian.find((v) => !opposite.test(v.name)) ??
    english.find((v) => !opposite.test(v.name)) ??
    indian[0] ??
    english.find((v) => v.default) ??
    english[0]
  );
}

function makeStaticBuffer(ctx: AudioContext) {
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.14));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 1337;
  for (let i = 0; i < length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed / 2147483648 - 1;
  }
  return buffer;
}

export class StoryRadio {
  private staticBuf?: AudioBuffer;
  private duckUntilMs = 0;
  private speaking = false;

  private get synth(): SpeechSynthesis | undefined {
    try {
      return typeof globalThis !== "undefined" && "speechSynthesis" in globalThis
        ? globalThis.speechSynthesis
        : undefined;
    } catch {
      return undefined;
    }
  }

  isDucking(nowMs = Date.now()) {
    return this.speaking || nowMs < this.duckUntilMs;
  }

  playChirp(
    ctx: AudioContext | undefined,
    output: AudioNode | undefined,
    speaker: string,
    kind: "open" | "close",
  ) {
    if (!ctx || !output) return;
    try {
      const profile = speakerProfile(speaker);
      const t = ctx.currentTime;

      // Subtle band-pass radio static squelch burst
      if (!this.staticBuf || this.staticBuf.sampleRate !== ctx.sampleRate)
        this.staticBuf = makeStaticBuffer(ctx);
      const noise = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const ng = ctx.createGain();
      const squelchLen = kind === "open" ? 0.08 : 0.055;
      noise.buffer = this.staticBuf;
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(profile.squelchHz, t);
      filter.Q.value = 3.2;
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.linearRampToValueAtTime(kind === "open" ? 0.065 : 0.038, t + 0.008);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + squelchLen);
      noise.connect(filter).connect(ng).connect(output);
      noise.start(t);
      noise.stop(t + squelchLen);

      if (kind === "close") {
        // Tiny muted "over" click
        const click = ctx.createOscillator();
        const cg = ctx.createGain();
        click.type = "triangle";
        click.frequency.setValueAtTime(profile.chirpHz[0] * 0.72, t);
        click.frequency.exponentialRampToValueAtTime(
          profile.chirpHz[0] * 0.48,
          t + 0.038,
        );
        cg.gain.setValueAtTime(0.0001, t);
        cg.gain.linearRampToValueAtTime(0.04, t + 0.004);
        cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.038);
        click.connect(cg).connect(output);
        click.start(t);
        click.stop(t + 0.04);
        return;
      }

      // Dual-tone walkie-talkie key-in chirp
      const tones =
        speaker.toUpperCase() === "UNKNOWN"
          ? [profile.chirpHz[0], profile.chirpHz[1], 1760]
          : profile.chirpHz;
      tones.forEach((hz, idx) => {
        const start = t + idx * 0.034;
        const dur = idx === tones.length - 1 ? 0.044 : 0.03;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = speaker.toUpperCase() === "VIKRAM" ? "triangle" : "sine";
        osc.frequency.setValueAtTime(hz, start);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(0.09, start + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        osc.connect(g).connect(output);
        osc.start(start);
        osc.stop(start + dur + 0.004);
      });
    } catch {}
  }

  transmit(
    line: RadioLine,
    options: Pick<Settings, "muted" | "master" | "sfx" | "voiceRadio">,
    ctx?: AudioContext,
    output?: AudioNode,
  ) {
    if (options.muted || options.master <= 0 || options.sfx <= 0) return;
    this.playChirp(ctx, output, line.speaker, "open");

    if (!options.voiceRadio) return;
    const synth = this.synth;
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") return;

    try {
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(line.text);
      const profile = speakerProfile(line.speaker);
      const voices = synth.getVoices?.() ?? [];
      const voice = pickSpeechVoice(voices, profile.preferFemale);
      if (voice) utterance.voice = voice;
      utterance.lang = voice?.lang || "en-IN";
      utterance.pitch = profile.pitch;
      utterance.rate = profile.rate;
      utterance.volume = Math.max(
        0,
        Math.min(1, options.master * options.sfx * 1.45),
      );

      // Estimate duration fallback in case a browser doesn't fire onend reliably
      const estMs = Math.min(4800, Math.max(1600, line.text.length * 52));
      this.speaking = true;
      this.duckUntilMs = Date.now() + estMs;

      const clear = () => {
        this.speaking = false;
        this.duckUntilMs = 0;
      };
      utterance.onend = clear;
      utterance.onerror = clear;

      synth.speak(utterance);
    } catch {
      this.speaking = false;
      this.duckUntilMs = 0;
    }
  }

  endLine(
    speaker: string,
    options: Pick<Settings, "muted" | "master" | "sfx">,
    ctx?: AudioContext,
    output?: AudioNode,
  ) {
    if (options.muted || options.master <= 0 || options.sfx <= 0) return;
    this.playChirp(ctx, output, speaker, "close");
  }

  stop() {
    this.speaking = false;
    this.duckUntilMs = 0;
    try {
      this.synth?.cancel();
    } catch {}
  }
}
