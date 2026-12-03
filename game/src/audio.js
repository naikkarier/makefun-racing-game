// WebAudio synths only: engine hum, skid noise, countdown beeps, an apex chime,
// a lap bell and a finish jingle. No audio files, nothing loaded. Every call is
// guarded so a browser without audio permission stays silent instead of failing.

export function createAudioEngine() {
  let ctx = null;
  let masterGain = null;
  let engineOsc = null;
  let engineGain = null;
  let skidSource = null;
  let skidGain = null;
  let muted = false;
  let started = false;

  function ensureContext() {
    if (ctx) return true;
    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return false;
      ctx = new AudioCtor();
      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : 0.5;
      masterGain.connect(ctx.destination);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      engineOsc.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(masterGain);
      engineOsc.start();
      const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      skidSource = ctx.createBufferSource();
      skidSource.buffer = noiseBuffer;
      skidSource.loop = true;
      const skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 1400;
      skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      skidSource.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(masterGain);
      skidSource.start();
      started = true;
      return true;
    } catch (err) {
      return false;
    }
  }

  function resumeOnGesture() {
    if (!ensureContext()) return;
    try {
      if (ctx.state === 'suspended') ctx.resume();
    } catch (err) { /* silent */ }
  }

  function setMuted(value) {
    muted = value;
    if (masterGain) masterGain.gain.value = muted ? 0 : 0.5;
  }

  function updateEngineSound(speedRatio, drifting, scraping) {
    if (!started || !ctx) return;
    try {
      const t = ctx.currentTime;
      engineOsc.frequency.setTargetAtTime(55 + speedRatio * 165, t, 0.05);
      engineGain.gain.setTargetAtTime(0.02 + speedRatio * 0.06, t, 0.08);
      skidGain.gain.setTargetAtTime(drifting ? 0.11 : scraping ? 0.05 : 0, t, 0.05);
    } catch (err) { /* silent */ }
  }

  function playTone(freq, seconds, type, volume, delay) {
    if (!ensureContext()) return;
    try {
      const t = ctx.currentTime + (delay || 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(volume || 0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(t);
      osc.stop(t + seconds + 0.02);
    } catch (err) { /* silent */ }
  }

  function playCountdownBeep(isGo) {
    playTone(isGo ? 880 : 440, isGo ? 0.42 : 0.18, 'square', 0.13, 0);
  }

  function playApexChime() {
    playTone(1174, 0.16, 'sine', 0.15, 0);
    playTone(1568, 0.22, 'sine', 0.12, 0.07);
  }

  function playLapBell() {
    playTone(1046, 0.25, 'triangle', 0.16, 0);
  }

  function playFinishJingle() {
    playTone(523, 0.18, 'triangle', 0.16, 0);
    playTone(659, 0.18, 'triangle', 0.16, 0.14);
    playTone(784, 0.2, 'triangle', 0.16, 0.28);
    playTone(1046, 0.42, 'triangle', 0.18, 0.42);
  }

  return { resumeOnGesture, setMuted, updateEngineSound, playCountdownBeep, playApexChime, playLapBell, playFinishJingle };
}
