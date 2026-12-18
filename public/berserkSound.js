// "Berserk" sound, made with Web Audio (no sound file to load or license).
// In the spirit of lichess's sounds: soft and woody rather than loud.
//   charge: a low rumble building up while the helmet floats (berserkShow.js)
//   whoosh: a band of noise sweeping down, the charge
//   thump:  a low sine dropping in pitch, the landing
//   knock:  a wooden clack on top of the thump, like a piece set down hard
//   boom:   a longer, deeper tail after the thump, the explosion
//
// Browsers only allow sound after the person has interacted with the page, so the
// duel page calls unlock() on its first tap or key press; play() works after that,
// including for the opponent's berserk.
(() => {
  let ctx = null;
  let noise = null;

  function unlock() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      if (!ctx) ctx = new AudioCtx();
      if (ctx.state === 'suspended') ctx.resume();
      // iOS: playing a silent buffer during the tap is what actually unlocks it
      let src = ctx.createBufferSource();
      src.buffer = ctx.createBuffer(1, 1, 22050);
      src.connect(ctx.destination);
      src.start(0);
    } catch (err) {
      ctx = null; // no sound, the game works the same
    }
  }

  function getNoise() {
    if (noise) return noise;
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    let data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return noise;
  }

  function envelope(gain, t, peak, attack, decay) {
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  function whoosh(out, t, dur) {
    let src = ctx.createBufferSource();
    src.buffer = getNoise();
    let band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 2.5;
    band.frequency.setValueAtTime(2600, t);
    band.frequency.exponentialRampToValueAtTime(320, t + dur);
    let gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.16, t + dur * 0.75);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(band).connect(gain).connect(out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  // Rises for dur seconds, then cuts off as the thump lands
  function charge(out, t, dur) {
    let src = ctx.createBufferSource();
    src.buffer = getNoise();
    src.loop = true;
    let low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.setValueAtTime(90, t);
    low.frequency.exponentialRampToValueAtTime(900, t + dur);
    let gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.2, t + dur);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
    src.connect(low).connect(gain).connect(out);
    src.start(t);
    src.stop(t + dur + 0.07);
  }

  function boom(out, t) {
    let src = ctx.createBufferSource();
    src.buffer = getNoise();
    let low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.setValueAtTime(1100, t);
    low.frequency.exponentialRampToValueAtTime(70, t + 0.6);
    let gain = ctx.createGain();
    envelope(gain, t, 0.4, 0.005, 0.65);
    src.connect(low).connect(gain).connect(out);
    src.start(t);
    src.stop(t + 0.7);
  }

  function thump(out, t) {
    let osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(170, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.18);
    let gain = ctx.createGain();
    envelope(gain, t, 0.55, 0.004, 0.24);
    osc.connect(gain).connect(out);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  // Wood: a couple of inharmonic partials that die almost at once, plus a click
  function knock(out, t, pitch, loudness) {
    [[1, 0.22, 0.07], [2.76, 0.08, 0.035]].forEach(([ratio, peak, decay]) => {
      let osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = pitch * ratio;
      let gain = ctx.createGain();
      envelope(gain, t, peak * loudness, 0.002, decay);
      osc.connect(gain).connect(out);
      osc.start(t);
      osc.stop(t + decay + 0.02);
    });
    let src = ctx.createBufferSource();
    src.buffer = getNoise();
    let band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 2400;
    band.Q.value = 1.2;
    let gain = ctx.createGain();
    envelope(gain, t, 0.12 * loudness, 0.001, 0.015);
    src.connect(band).connect(gain).connect(out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + 0.03);
  }

  // mine: our own berserk is a touch louder than the opponent's
  // impactMs: when the hit lands, to match the explosion on screen; 0 = no build-up
  function play(mine = true, impactMs = 0) {
    if (!ctx || ctx.state !== 'running') return;
    try {
      let out = ctx.createGain();
      out.gain.value = mine ? 0.8 : 0.55;
      let limiter = ctx.createDynamicsCompressor();
      out.connect(limiter).connect(ctx.destination);

      let t = ctx.currentTime + 0.02;
      let hit = t + Math.max(0.14, impactMs / 1000);
      if (impactMs > 400) charge(out, t, hit - t);
      whoosh(out, hit - 0.14, 0.16);
      thump(out, hit);
      boom(out, hit);
      knock(out, hit, 560, 1);
      knock(out, hit + 0.08, 470, 0.45); // a softer bounce
    } catch (err) {
      // no sound, the game works the same
    }
  }

  window.berserkSound = { unlock, play };
})();
