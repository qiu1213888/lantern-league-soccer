// All sound is synthesised with WebAudio: no audio files, no network.
// The context is created on the first user gesture (a browser rule), so every
// call below is a no-op until then; the ?shot= screenshot scenes stay silent.
export function createAudio() {
  let ctx = null;
  let master = null;
  let crowd = null;
  let muted = false;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    } catch {
      return false;
    }
    return true;
  }

  /** Resume the context from a user gesture (click or key). */
  function unlock() {
    if (ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (!ensure() || muted || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function noise(dur, vol, filterFreq, type = 'bandpass') {
    if (!ensure() || muted || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter).connect(gain).connect(master);
    src.start(t);
  }

  return {
    unlock,
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },

    /** Short thump when a foot meets the ball. */
    kick(power = 1) {
      tone(150 + power * 60, 0.09, 'sine', 0.5, 60);
      noise(0.06, 0.25 * power, 900, 'lowpass');
    },
    /** Soft tick when the ball hits a post or the boards. */
    bounce() {
      tone(220, 0.05, 'triangle', 0.18, 140);
    },
    /** The referee's whistle: one blast, or two short blasts for full time. */
    whistle(blasts = 1) {
      if (!ensure() || muted) return;
      for (let i = 0; i < blasts; i += 1) {
        const at = ctx.currentTime + i * 0.35;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(2350, at);
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.12, at + 0.02);
        gain.gain.setValueAtTime(0.12, at + 0.22);
        gain.gain.exponentialRampToValueAtTime(0.001, at + 0.3);
        // A whistle wobbles: a slow tremolo on the gain.
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.frequency.value = 28;
        lfoGain.gain.value = 0.05;
        lfo.connect(lfoGain).connect(gain.gain);
        osc.connect(gain).connect(master);
        osc.start(at);
        osc.stop(at + 0.32);
        lfo.start(at);
        lfo.stop(at + 0.32);
      }
    },
    /** Goal: a rising three-note chime over a swell of crowd noise. */
    goal() {
      noise(1.6, 0.35, 1200);
      tone(523, 0.16, 'triangle', 0.3);
      setTimeout(() => tone(659, 0.16, 'triangle', 0.3), 110);
      setTimeout(() => tone(784, 0.4, 'triangle', 0.35), 220);
    },
    /** A click for menu moves. */
    click() {
      tone(660, 0.05, 'sine', 0.2, 880);
    },
    /** A soft loop of crowd murmur under play; started once, at kick-off. */
    startCrowd() {
      if (!ensure() || crowd || muted) return;
      const len = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * 0.35;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      const gain = ctx.createGain();
      gain.gain.value = 0.05;
      src.connect(filter).connect(gain).connect(master);
      src.start();
      crowd = { src, gain };
    },
    stopCrowd() {
      if (crowd) {
        try { crowd.src.stop(); } catch { /* already stopped */ }
        crowd = null;
      }
    },
  };
}
