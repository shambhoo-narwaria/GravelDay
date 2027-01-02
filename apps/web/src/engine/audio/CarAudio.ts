import {sounds,voiceRpm,type VoiceId} from "./EngineVoices";
import type { CarTelemetry } from "@gravelday/shared";

// All continuous voices share one graph. Only short transients schedule a new source.
export class CarAudio {
  private current:VoiceId="hero";
  private profiles=new Map<VoiceId,PeriodicWave[]>();
  private airCharged=false;
  setVoice(id:VoiceId){
    if(this.current===id)return;
    const v=sounds[id];
    let waves=this.profiles.get(id);
    if(!waves){
      const exhaust=[0,...v.partials];
      const intake=exhaust.map((a,i)=>a*(i%2?.8:.32)*(i>v.firing?1.6:1));
      waves=[exhaust,intake].map(bank=>this.ctx.createPeriodicWave(new Float32Array(bank.length),Float32Array.from(bank)));
      this.profiles.set(id,waves);
    }
    this.voices[0].setPeriodicWave(waves[0]);
    this.voices[1].setPeriodicWave(waves[1]);
    this.current=id;
    this.airCharged=this.loaded=false;
    this.cutUntil=0;
  }
  private engine: GainNode;
  private intake: GainNode;
  private resonance: BiquadFilterNode;
  private road: GainNode;
  private roadTone: BiquadFilterNode;
  private rumble: OscillatorNode;
  private cutUntil = 0;
  private loaded = false;
  private lastStart = -1;
  private tone: BiquadFilterNode;
  private tires: GainNode;
  private scrub: BiquadFilterNode;
  private wind: GainNode;
  private curb: GainNode;
  private noise: AudioBuffer;
  private voices: OscillatorNode[] = [];
  private sources: AudioScheduledSourceNode[] = [];
  private lastHit = -1;
  private lastMetal=-1;

  collision(power:number,slide:number,kind:string,side:number,glass:boolean){
    const now=this.ctx.currentTime;
    if(now-this.lastMetal<0.11)return;
    this.lastMetal=now;
    const weight=kind==="bus"?0.7:kind==="bike"?1.45:1;
    if(slide>3)this.burst(2300*weight,Math.min(.36,slide*.012),.235,true,side);
    if(power<.06)return;
    this.thump(104*weight,.22*power,.24);
    this.burst(980*weight,.44*power,.12,false,side);
    if(power>.27)this.burst(2150*weight,.36*power,.34,true,side);
    if(glass){
      this.burst(8600,.54*power,.18,true,side);
      this.burst(5900,.32*power,.46,true,-side*.4);
    }
  }
  pass(strength:number,side:number,bus:boolean){
    this.burst(bus?680:1600,.17+strength*.31,bus?.49:.32,true,side);
  }
  bump(speed:number){this.thump(122,Math.min(.11,speed*.005),.12);}

  private lastPop = -1;
  private lastLift = -1;
  constructor(
    private ctx: AudioContext,
    private output: AudioNode,
  ) {
    const c = ctx;
    const level = () => {
      const g = c.createGain();
      g.gain.value = 0;
      g.connect(output);
      return g;
    };
    this.engine = level();
    this.intake = level();
    this.road = level();
    this.tires = level();
    this.wind = level();
    this.curb = level();
    this.tone = c.createBiquadFilter();
    this.tone.type = "lowpass";
    this.tone.Q.value = 0.64;
    const sat = c.createWaveShaper();
    sat.curve = Float32Array.from({ length: 257 }, (_, i) =>
      Math.tanh((i - 128) * 0.013),
    );
    this.tone.connect(sat).connect(this.engine);
    // Harmonics of the complete two-revolution cycle. Strong fourth and
    // eighth orders carry the exhaust note on smaller speakers.
    const banks = [
      [
        0, 0.04, 0.34, 0.13, 0.72, 0.13, 0.17, 0.18, 1, 0.08, 0.1, 0.13, 0.38,
        0.03, 0.08, 0.06, 0.25,
      ],
      [
        0, 0.08, 0.15, 0.05, 0.43, 0.19, 0.28, 0.07, 0.57, 0.15, 0.3, 0.04,
        0.11, 0.09, 0.03, 0.06, 0.13,
      ],
      [0, 0.9, 0.25, 0.17, 0.08, 0.05],
    ];
    for (const [n, partials] of banks.entries()) {
      const v = c.createOscillator(),
        g = c.createGain();
      const wave=c.createPeriodicWave(new Float32Array(partials.length),Float32Array.from(partials));
      v.setPeriodicWave(wave);
      if(n<2){
        if(!n)this.profiles.set("hero",[]);
        this.profiles.get("hero")!.push(wave);
      }
      v.detune.value = [-2, 3, 0][n];
      g.gain.value = [0.77, 0.48, 0.18][n];
      v.connect(g).connect(this.tone);
      v.start();
      this.voices.push(v);
      this.sources.push(v);
    }
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const samples = this.noise.getChannelData(0);
    let seed = 473;
    for (let j = 0; j < samples.length; j++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      samples[j] = seed / 2147483648 - 1;
    }
    const loop = (to: GainNode, hz: number, type: BiquadFilterType) => {
      const f = c.createBiquadFilter(),
        n = c.createBufferSource();
      f.type = type;
      f.frequency.value = hz;
      n.buffer = this.noise;
      n.loop = true;
      n.connect(f).connect(to);
      n.start();
      this.sources.push(n);
      return f;
    };
    this.resonance = loop(this.intake, 430, "bandpass");
    this.resonance.Q.value = 1.4;
    this.roadTone = loop(this.road, 165, "lowpass");
    this.roadTone.Q.value = 1.8;
    this.scrub = loop(this.tires, 1200, "bandpass");
    loop(this.wind, 650, "lowpass");
    const rumble = c.createOscillator();
    this.rumble = rumble;
    rumble.frequency.value = 61;
    rumble.connect(this.curb);
    rumble.start();
    this.sources.push(rumble);
  }
  private burst(hz: number, volume: number, length: number, air = false, side=0) {
    const c = this.ctx,
      now = c.currentTime;
    const f = c.createBiquadFilter(),
      g = c.createGain(),
      n = c.createBufferSource();
    f.type = air ? "bandpass" : "lowpass";
    f.Q.value = air ? 5 : 1.2;
    f.frequency.setValueAtTime(hz, now);
    f.frequency.exponentialRampToValueAtTime(hz * 0.34, now + length);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(volume, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + length);
    n.buffer = this.noise;
    n.connect(f).connect(g);
    if(side && c.createStereoPanner){
      const pan=c.createStereoPanner();
      pan.pan.value=Math.max(-1,Math.min(1,side*.72));
      g.connect(pan).connect(this.output);
    }else g.connect(this.output);
    n.start(now);
    n.stop(now + length);
  }
  private thump(hz: number, level: number, duration: number) {
    const c = this.ctx,
      t = c.currentTime,
      o = c.createOscillator(),
      g = c.createGain();
    o.frequency.setValueAtTime(hz, t);
    o.frequency.exponentialRampToValueAtTime(hz * 0.41, t + duration);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    o.connect(g).connect(this.output);
    o.start(t);
    o.stop(t + duration);
  }
  event(s: CarTelemetry) {
    const t = this.ctx.currentTime;
    const profile=sounds[this.current];
    if(this.current==="bus"){
      if(s.isBraking && s.speedMs>4)this.airCharged=true;
      if(this.airCharged && (!s.isBraking || s.speedMs<.6)){
        this.burst(3350,.19,.44,true);
        this.airCharged=false;
      }
    }
    const load = s.gas > 0.55 && !s.isBraking;
    if (load && !this.loaded && s.speedMs < 4 && t - this.lastStart > 0.55) {
      this.thump(68+profile.tone*80, 0.094, 0.17);
      this.burst(620*profile.tone, 0.12, 0.115, true);
      this.lastStart = t;
    }
    this.loaded = load;
    if (s.impactIntensity > 0.035 && t - this.lastHit > 0.17) {
      this.thump(116, 0.12 * s.impactIntensity, 0.21);
      this.burst(195, 0.15 + 1.5 * s.impactIntensity, 0.27);
      this.lastHit = t;
    }
    if (s.justShifted && s.speedMs > 2 && t - this.lastPop > 0.115) {
      const up = s.justShifted === "up";
      this.cutUntil = t + (up ? 0.084 : 0.042);
      this.thump((up ? 164 : 202)*profile.tone, 0.054 + 0.067 * s.gas, 0.105);
      this.burst(up ? 410 : 740, 0.12 + 0.19 * s.gas, 0.088);
      this.lastPop = t;
    }
    if (profile.tone>=1 && s.offThrottleLift && s.rpm > 4150 && t - this.lastLift > 0.42) {
      this.burst(350, 0.175, 0.105);
      this.thump(136, 0.055, 0.086);
    }
    if (
      s.boosted &&
      s.offThrottleLift &&
      s.rpm > 3200 &&
      t - this.lastLift > 0.42
    ) {
      this.burst(2900, 0.075, 0.27, true);
    }
    if (s.offThrottleLift && t - this.lastLift > 0.42) this.lastLift = t;
  }
  draft=0;
  update(s?: CarTelemetry, stone = false, cockpit = false) {
    const t = this.ctx.currentTime;
    const fade = (g: GainNode, value: number) =>
      g.gain.setTargetAtTime(value, t, 0.042);
    if (!s) {
      this.loaded = false;
      this.cutUntil = 0;
      for (const g of [
        this.engine,
        this.wind,
        this.tires,
        this.curb,
        this.intake,
        this.road,
      ])
        fade(g, 0);
      return;
    }
    const v=sounds[this.current];
    const rpm=voiceRpm(this.current,s.rpm,s.gas,s.speedMs);
    const rev=rpm/v.redline;
    const load = t < this.cutUntil ? 0.06 : s.gas;
    const flutter =
      1 +
      (0.004 + v.flutter * (1 - rev)) * Math.sin(t * 27) +
      0.004 * Math.sin(t * 43);
    for (let j = 0; j < this.voices.length; j++) {
      this.voices[j].frequency.setTargetAtTime(
        (rpm*flutter/120)*(j===2?Math.max(2,v.firing*.5):1),
        t,
        0.019,
      );
    }
    this.tone.frequency.setTargetAtTime(
      v.tone*(260 + rev * 870 + load * 1460) * (cockpit ? 0.63 : 1),
      t,
      0.031,
    );
    this.engine.gain.setTargetAtTime(
      (0.077 + 0.091 * load + 0.041 * rev) * (t < this.cutUntil ? 0.4 : 1),
      t,
      0.018,
    );
    this.resonance.frequency.setTargetAtTime(v.tone*(260 + rev * 970), t, 0.026);
    fade(this.intake, (0.025 + 0.2 * rev) * load * (cockpit ? 0.64 : 1));
    const wet = s.surface === "asphalt_wet",
      loose = s.surface === "gravel" || s.surface === "grass",
      slip = s.tireSlip;
    this.scrub.Q.setTargetAtTime(loose ? 0.7 : wet ? 1 : 3 + slip * 3, t, 0.05);
    this.scrub.frequency.setTargetAtTime(
      (wet ? 2400 : loose ? 540 : 1040) + slip * 625,
      t,
      0.05,
    );
    const roll = Math.min(1, Math.abs(s.speedMs) / 16);
    fade(
      this.tires,
      roll *
        ((wet ? 0.024 : loose ? 0.034 : 0.002) +
          (wet ? 0.11 : loose ? 0.18 : 0.28) * slip +
          (s.absActive ? 0.05 : 0)),
    );
    const speed = Math.abs(s.speedMs);
    fade(this.wind, (cockpit ? 0.075 : 0.14) * Math.min(1, speed / 62) ** 1.7 + this.draft*.09);
    this.roadTone.frequency.setTargetAtTime(
      (stone ? 166 : loose ? 240 : 110) + speed * 4,
      t,
      0.06,
    );
    fade(
      this.road,
      roll * (stone ? 0.115 : loose ? 0.095 : wet ? 0.06 : 0.033),
    );
    this.rumble.frequency.setTargetAtTime(
      Math.min(120, 27 + speed * (stone ? 3.6 : 2.2)),
      t,
      0.035,
    );
    fade(
      this.curb,
      roll *
        (s.surface === "curb"
          ? 0.066 * (0.62 + 0.38 * s.rumble)
          : stone
            ? 0.024
            : s.absActive
              ? 0.037
              : 0),
    );
  }
  dispose() {
    for (const node of this.sources) {
      node.stop();
      node.disconnect();
    }
  }
}
