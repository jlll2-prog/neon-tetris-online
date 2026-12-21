window.PortalAudio = (() => {
  let audioCtx = null;
  let muted = localStorage.getItem('portalMuted') === '1';

  function init() {
    if (audioCtx) {
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AC();
    } catch (e) {}
  }

  function beep(freq, dur = 0.08, type = 'square', vol = 0.05) {
    if (muted) return;
    if (!audioCtx) init();
    if (!audioCtx) return;
    try {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, audioCtx.currentTime);
      g.gain.setValueAtTime(vol, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + dur);
    } catch (e) {}
  }

  function arpeggio(freqs, dur = 0.08, type = 'square', vol = 0.05) {
    freqs.forEach((f, i) => setTimeout(() => beep(f, dur, type, vol), i * dur * 1000));
  }

  return {
    init, beep, arpeggio,
    setMuted(v) { muted = !!v; localStorage.setItem('portalMuted', muted ? '1' : '0'); },
    isMuted: () => muted,
  };
})();
