// All sounds are synthesized with WebAudio: no audio files, no network.
// The context is created on the first user gesture; headless runs stay silent.
export function makeAudio() {
  let ctx = null;
  let muted = false;

  function ensure() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (muted) return;
    const ac = ensure();
    if (!ac || ac.state === 'suspended') return;
    try {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, ac.currentTime);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ac.currentTime + dur);
      gain.gain.setValueAtTime(vol || 0.12, ac.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start();
      osc.stop(ac.currentTime + dur);
    } catch {
      // Sound is garnish: never let it break the game.
    }
  }

  return {
    unlock() {
      const ac = ensure();
      if (ac && ac.state === 'suspended') ac.resume().catch(() => {});
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    isMuted() {
      return muted;
    },
    jump() {
      tone(280, 0.16, 'sine', 0.1, 520);
    },
    slide() {
      tone(500, 0.18, 'sine', 0.07, 180);
    },
    coin() {
      tone(880, 0.09, 'square', 0.06);
      setTimeout(() => tone(1320, 0.12, 'square', 0.06), 70);
    },
    feather() {
      tone(660, 0.1, 'triangle', 0.09);
      setTimeout(() => tone(880, 0.1, 'triangle', 0.09), 80);
      setTimeout(() => tone(1320, 0.16, 'triangle', 0.09), 160);
    },
    hit() {
      tone(140, 0.25, 'sawtooth', 0.16, 60);
    },
    moo() {
      tone(220, 0.5, 'sawtooth', 0.1, 130);
      setTimeout(() => tone(180, 0.4, 'sawtooth', 0.08, 110), 120);
    },
    whistle() {
      tone(1800, 0.5, 'sine', 0.05, 700);
    },
    caught() {
      tone(392, 0.18, 'square', 0.1);
      setTimeout(() => tone(311, 0.18, 'square', 0.1), 160);
      setTimeout(() => tone(233, 0.4, 'square', 0.1), 320);
    },
    escaped() {
      tone(523, 0.14, 'triangle', 0.1);
      setTimeout(() => tone(659, 0.14, 'triangle', 0.1), 130);
      setTimeout(() => tone(784, 0.14, 'triangle', 0.1), 260);
      setTimeout(() => tone(1046, 0.3, 'triangle', 0.1), 390);
    },
    click() {
      tone(700, 0.06, 'square', 0.06);
    },
  };
}
