// All sound is synthesized with WebAudio — no audio files, no network.
// A low engine hum that rises with speed, countdown beeps, a scrape when
// the car slides, and a short fanfare at the finish.
export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let noiseGain = null;
  let unlocked = false;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 60;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(filter).connect(engineGain).connect(ctx.destination);
      engineOsc.start();

      // Looping filtered noise for tyre scrape.
      const len = ctx.sampleRate * 1;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 900;
      band.Q.value = 0.8;
      noiseGain = ctx.createGain();
      noiseGain.gain.value = 0;
      noise.connect(band).connect(noiseGain).connect(ctx.destination);
      noise.start();
      return true;
    } catch {
      ctx = null;
      return false;
    }
  }

  function unlock() {
    if (unlocked) return;
    if (ensure() && ctx.state === 'suspended') void ctx.resume();
    unlocked = true;
  }

  function beep(freq, when, dur, vol = 0.16) {
    if (!ensure()) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  return {
    unlock,
    /** Engine hum follows speed; scrape follows the slide. */
    update(speed01, drifting, racing) {
      if (!ensure() || !ctx) return;
      const target = racing ? 0.05 + speed01 * 0.05 : 0;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
      engineOsc.frequency.setTargetAtTime(55 + speed01 * 165, ctx.currentTime, 0.1);
      noiseGain.gain.setTargetAtTime(drifting && racing ? 0.05 : 0, ctx.currentTime, 0.06);
    },
    countBeep(final) {
      beep(final ? 880 : 440, 0, final ? 0.5 : 0.18);
    },
    finishFanfare() {
      beep(523, 0, 0.22);
      beep(659, 0.18, 0.22);
      beep(784, 0.36, 0.22);
      beep(1047, 0.54, 0.5, 0.2);
    },
  };
}
