// audio.js — everything you hear is synthesized here: no samples, no network.
//
// A low room-tone drone that never quite resolves, a heartbeat that answers the
// Tenant's distance, the wet whoosh of your own eyelids, a music-box chime for a
// memory coming back, and the bell. Audio starts on the first user gesture, as
// browsers require; until then every call is a polite no-op.

export class HouseAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.heartbeatTimer = 0;
    this.droneNodes = null;
    this.whisperGain = null;
  }

  // Call from a click or keypress. Safe to call repeatedly.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return false;
    this.ctx = new AudioCtor();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    // A gentle limiter-ish squeeze so stings cannot clip the laptop speakers.
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 8;
    this.master.connect(comp);
    comp.connect(this.ctx.destination);
    this.startDrone();
    return true;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.85, this.ctx.currentTime, 0.05);
    }
    return this.muted;
  }

  toggleMuted() {
    return this.setMuted(!this.muted);
  }

  noiseBuffer(seconds = 2) {
    const rate = this.ctx.sampleRate;
    const buffer = this.ctx.createBuffer(1, rate * seconds, rate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      // Brown-ish noise: the house breathing through the walls.
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    return buffer;
  }

  startDrone() {
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.value = 0.0;
    gain.gain.setTargetAtTime(0.16, ctx.currentTime, 2.5);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 220;
    filter.Q.value = 2.5;

    // Two detuned low strings a tritone apart: home, but wrong.
    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.value = 55; // A1
    const oscB = ctx.createOscillator();
    oscB.type = 'sawtooth';
    oscB.frequency.value = 77.8; // Eb2, the devil's interval against A
    const oscGain = ctx.createGain();
    oscGain.gain.value = 0.24;
    oscA.connect(oscGain);
    oscB.connect(oscGain);
    oscGain.connect(filter);

    const breath = ctx.createBufferSource();
    breath.buffer = this.noiseBuffer(4);
    breath.loop = true;
    const breathGain = ctx.createGain();
    breathGain.gain.value = 0.5;
    breath.connect(breathGain);
    breathGain.connect(filter);

    // The filter slowly opens and closes, like something deciding.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 90;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    filter.connect(gain);
    gain.connect(this.master);
    oscA.start();
    oscB.start();
    breath.start();
    lfo.start();
    this.droneNodes = { gain, filter };
  }

  // Dread level 0..1 opens the drone's filter and lifts its gain: the house gets
  // louder in the frequencies you feel rather than hear.
  setDread(level) {
    if (!this.ctx || !this.droneNodes) return;
    const t = this.ctx.currentTime;
    this.droneNodes.filter.frequency.setTargetAtTime(200 + level * 520, t, 0.4);
    this.droneNodes.gain.gain.setTargetAtTime(0.13 + level * 0.13, t, 0.4);
  }

  tone({ freq, freqEnd, type = 'sine', dur = 0.3, gain = 0.2, delay = 0 }) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), start + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(gain, start + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(env);
    env.connect(this.master);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  noiseHit({ dur = 0.25, gain = 0.2, freq = 900, q = 1, type = 'bandpass', delay = 0 }) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(Math.max(0.5, dur + 0.2));
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(gain, start + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(filter);
    filter.connect(env);
    env.connect(this.master);
    src.start(start);
    src.stop(start + dur + 0.05);
  }

  // Your own eyelids, louder than they have any right to be.
  blink(forced) {
    this.noiseHit({ dur: forced ? 0.42 : 0.3, gain: forced ? 0.32 : 0.2, freq: 480, q: 0.7 });
    if (forced) this.tone({ freq: 196, freqEnd: 147, type: 'triangle', dur: 0.4, gain: 0.1 });
  }

  torchClick(on) {
    this.noiseHit({ dur: 0.05, gain: 0.22, freq: 2600, q: 4 });
    if (on) this.tone({ freq: 1244, dur: 0.08, gain: 0.05, delay: 0.02 });
  }

  batteryPickup() {
    this.tone({ freq: 880, dur: 0.09, type: 'square', gain: 0.05 });
    this.tone({ freq: 1318, dur: 0.14, type: 'square', gain: 0.05, delay: 0.07 });
  }

  // A memory returns as a music box that has forgotten half its teeth.
  shardPickup(index) {
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
    const base = scale[index % scale.length];
    this.tone({ freq: base, dur: 1.4, gain: 0.16 });
    this.tone({ freq: base * 2, dur: 0.9, gain: 0.05 });
    this.tone({ freq: base * 1.5, dur: 1.1, gain: 0.08, delay: 0.16 });
    this.tone({ freq: base * 0.5, dur: 1.8, type: 'triangle', gain: 0.07, delay: 0.05 });
  }

  // It moved while you were not looking. You hear cloth, not feet.
  tenantStep(intensity) {
    this.noiseHit({ dur: 0.34, gain: 0.05 + intensity * 0.16, freq: 340, q: 0.6, type: 'lowpass' });
  }

  sting() {
    for (const freq of [110, 116.5, 220, 233.1, 466.2]) {
      this.tone({ freq, freqEnd: freq * 0.94, type: 'sawtooth', dur: 1.5, gain: 0.09 });
    }
    this.noiseHit({ dur: 0.7, gain: 0.3, freq: 1800, q: 0.5, type: 'highpass' });
  }

  footstep(onBoards) {
    this.noiseHit({
      dur: 0.09, gain: 0.05, freq: onBoards ? 700 : 420, q: 0.8, type: 'lowpass',
    });
  }

  bellToll() {
    for (const [freq, gain, dur] of [[392, 0.22, 3.2], [587.3, 0.1, 2.4], [1174.7, 0.05, 1.4]]) {
      this.tone({ freq, dur, gain, type: 'sine' });
    }
  }

  dawnChoir() {
    for (const [freq, delay] of [[261.6, 0], [329.6, 0.25], [392, 0.5], [523.3, 0.85]]) {
      this.tone({ freq, dur: 2.6, gain: 0.1, type: 'triangle', delay });
    }
  }

  // Call every frame with the Tenant's distance; schedules lub-dub pairs whose
  // rate and weight answer how close it is. Silent beyond earshot.
  updateHeartbeat(dt, tenantDistance) {
    if (!this.ctx) return;
    this.heartbeatTimer -= dt;
    if (tenantDistance > 640) return;
    if (this.heartbeatTimer > 0) return;
    const closeness = 1 - tenantDistance / 640;
    const interval = 1.05 - closeness * 0.55; // 57 bpm calm, 120 bpm cornered
    this.heartbeatTimer = interval;
    const gain = 0.08 + closeness * 0.3;
    this.tone({ freq: 58, freqEnd: 40, dur: 0.16, gain });
    this.tone({ freq: 52, freqEnd: 38, dur: 0.13, gain: gain * 0.7, delay: 0.17 });
  }
}
