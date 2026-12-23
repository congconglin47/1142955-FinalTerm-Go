/* 松間聽泉 · Web Audio 原創配樂和棋聲。即時播放與影片共用同一份樂譜。 */
(() => {
  'use strict';
  const beat = 60 / 68;
  const hz = note => 440 * 2 ** ((note - 69) / 12);

  // 24 小節，D 宮五聲。每組為「拍位、MIDI 音高」，第三欄是笛聲的拍數。
  const melody = [
    [[0, 69], [1.5, 71], [2, 74]],
    [[0.5, 76], [1, 74], [2.5, 71]],
    [[0, 69], [1, 66], [2, 64], [3.5, 66]],
    [[0, 69], [2.5, 64]],
    [[0, 66], [1.5, 69], [2, 71], [3, 74]],
    [[0, 78], [1, 76], [1.5, 74], [2, 71]],
    [[0, 69], [1, 71], [2.5, 64]],
    [[0, 62], [3, 66], [3.5, 69]],

    [[0, 71, 2.4], [3, 74, 0.84]],
    [[0, 76, 1.3], [1.5, 74, 1.8]],
    [[0, 69, 1.4], [1.5, 66, 1.1], [3, 64]],
    [[0, 66], [0.5, 69], [1.5, 71], [2.5, 74]],
    [[0, 76, 2], [2.5, 78, 1.3]],
    [[0, 74, 1.8], [2, 71, 1.4]],
    [[0, 69, 1.3], [1.5, 71, 0.8], [2.5, 64, 2.4]],
    [[1.5, 66], [2, 64], [3, 62]],

    [[0, 69], [1, 71], [1.5, 74], [3, 76]],
    [[0, 78], [1, 76], [2, 74], [3.5, 71]],
    [[0, 69, 2.25], [2.5, 66, 1.3]],
    [[0, 64, 2.8], [3, 69], [3.5, 71]],
    [[0, 74], [1.5, 71], [2, 69]],
    [[0, 66], [1, 69], [2, 71], [3, 66]],
    [[0, 64], [1.5, 66], [2, 64]],
    [[0, 62], [0.08, 69], [0.16, 74]]
  ];
  const chords = [
    [38, 45, 54], [35, 42, 50], [42, 49, 57], [33, 40, 52],
    [38, 45, 54], [35, 42, 50], [40, 47, 57], [38, 45, 54]
  ];
  const length = melody.length * 4 * beat;
  const score = [];
  melody.forEach((notes, bar) => {
    const [low, mid, high] = chords[bar % chords.length];
    const add = (offset, note, gain, hold = 0) =>
      score.push({ time: (bar * 4 + offset) * beat, note, gain, hold: hold * beat });
    add(0, low, 0.067);
    add(bar % 2 ? 0.54 : 0.84, mid, 0.041);
    add(bar % 3 ? 2 : 1.52, high, 0.035);
    if (bar >= 8 && bar < 16) add(3, mid + 12, 0.02);
    notes.forEach(([offset, note, hold], i) =>
      add(offset, note, hold ? 0.05 : (i ? 0.061 : 0.07), hold));
  });
  score.sort((a, b) => a.time - b.time);

  function mixer(ctx) {
    function bus(output, level = 1) {
      const node = ctx.createGain();
      node.gain.value = level;
      node.connect(output);
      return node;
    }
    const music = bus(ctx.destination);
    const effects = bus(ctx.destination);
    const strings = bus(music);
    // 左右聲道各自衰減的脈衝響應，讓撥弦有空間感，棋石敲擊仍然清晰。
    const room = ctx.createConvolver();
    const ir = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * 1.85), ctx.sampleRate);
    let seed = 1142955;
    function noise() {
      seed = Math.imul(1664525, seed) + 1013904223 | 0;
      return seed / 2147483648;
    }
    for (let c = 0; c < 2; c++) {
      const wave = ir.getChannelData(c);
      let s = 0;
      for (let i = Math.floor(ctx.sampleRate * 0.02); i < wave.length; i++) {
        s = s * 0.74 + noise() * 0.26;
        wave[i] = s * (1 - i / wave.length) ** 3;
      }
    }
    room.buffer = ir;
    strings.connect(room);
    room.connect(bus(music, 0.53));

    // 一個共鳴峰，起音後以指數方式衰減。
    function tone(out, t, f, level, decay, attack = 0.003, bend = 1) {
      const osc = ctx.createOscillator();
      const env = bus(out, 0);
      const start = t + attack;
      osc.frequency.setValueAtTime(f * bend, t);
      osc.frequency.setTargetAtTime(f, t, 0.014);
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(level, start);
      env.gain.exponentialRampToValueAtTime(level * 0.001, start + decay);
      osc.connect(env);
      osc.start(t);
      osc.stop(start + decay);
    }
    function pluck(out, t, f, g) {
      const d = f < 240 ? 4.5 : 2.8;
      tone(out, t, f, g, d, 0.004, 1.018);
      tone(out, t + 0.003, f * 1.005, g * 0.27, d * 0.78, 0.011, 1.007);
      tone(out, t, f * 2.002, g * 0.56, d * 0.61, 0.004, 1.008);
      tone(out, t, f * 3.011, g * 0.32, d * 0.34);
      tone(out, t, f * 4.07, g * 0.13, 0.17);
      tone(out, t, f * 5.03, g * 0.17, 0.41);
      tone(out, t + 0.002, f * 7.12, g * 0.115, 0.19);
    }
    function perform(t, { note, gain, hold }) {
      const f = hz(note);
      if (!hold) return pluck(strings, t, f, gain);
      const flute = ctx.createOscillator();
      const breath = bus(strings, 0);
      const vibrato = ctx.createOscillator();
      vibrato.frequency.value = 4.9;
      vibrato.connect(bus(flute.detune, 7));
      flute.frequency.setValueAtTime(f * 0.975, t);
      flute.frequency.setTargetAtTime(f, t, 0.065);
      breath.gain.setValueAtTime(0, t);
      breath.gain.linearRampToValueAtTime(gain, t + 0.16);
      breath.gain.linearRampToValueAtTime(gain * 0.72, t + hold - 0.12);
      breath.gain.linearRampToValueAtTime(0, t + hold + 0.13);
      flute.connect(breath);
      for (const oscillator of [flute, vibrato]) {
        oscillator.start(t);
        oscillator.stop(t + hold + 0.15);
      }
      tone(strings, t, f * 2, gain * 0.17, hold, 0.095);
    }

    const tap = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.016), ctx.sampleRate);
    const grain = tap.getChannelData(0);
    for (let j = 0; j < grain.length; j++) grain[j] = noise() * (1 - j / grain.length) ** 6;
    function stone(t, pitch, gain) {
      const click = ctx.createBufferSource();
      click.buffer = tap;
      click.playbackRate.value = pitch;
      click.connect(bus(effects, gain * 0.188));
      click.start(t);
      for (const [f, level, decay] of [
        [238, 0.054, 0.21], [578, 0.115, 0.089], [1283, 0.117, 0.068],
        [1839, 0.128, 0.063], [3170, 0.109, 0.053], [4056, 0.084, 0.029],
        [4879, 0.05, 0.024]
      ]) tone(effects, t, f * pitch, level * gain, decay, 0.0004, 1.026);
    }
    function sound(t, kind, color = 1, count = 1) {
      switch (kind) {
        case 'place':
          stone(t, (color === 2 ? 1.11 : 0.96) + noise() * 0.022, 0.86);
          break;
        case 'capture':
          for (let i = 0; i < Math.min(12, count); i++)
            stone(t + 0.13 + i * 0.061, 1.16 + noise() * 0.12, 0.31);
          break;
        case 'invalid':
          tone(effects, t, 192, 0.17, 0.23, 0.007, 1.22);
          tone(effects, t + 0.105, 144, 0.15, 0.26);
          break;
        case 'pass':
          pluck(effects, t, hz(69), 0.09);
          pluck(effects, t + 0.14, hz(76), 0.065);
          break;
        case 'undo':
          [74, 69, 66].forEach((n, i) => tone(effects, t + i * 0.062, hz(n), 0.1, 0.45));
          break;
        case 'end':
          [50, 57, 66, 69, 74].forEach((n, i) => pluck(effects, t + i * 0.16, hz(n), 0.069));
          break;
      }
    }
    return { music, effects, perform, sound };
  }

  let ctx, live, timer, origin, cursor;
  let musicOn = true, effectsOn = true;
  // 僅預排未來一秒。從背景回到頁面時略過已經錯過的音符。
  function schedule() {
    const now = ctx.currentTime;
    if (now >= origin + length) {
      origin += Math.floor((now - origin) / length) * length;
      cursor = 0;
    }
    while (origin + score[cursor].time < now + 1) {
      const event = score[cursor++];
      const at = origin + event.time;
      if (at >= now - 0.02) live.perform(at, event);
      if (cursor === score.length) {
        cursor = 0;
        origin += length;
      }
    }
  }
  function music(on) {
    musicOn = !!on;
    if (!live) return;
    live.music.gain.setTargetAtTime(musicOn ? 1 : 0, ctx.currentTime, 0.04);
    if (musicOn && !timer) {
      // 快速關閉再開啟時，沿用同一個樂曲進度，避免重疊播放。
      if (origin === undefined) {
        origin = ctx.currentTime + 0.05;
        cursor = 0;
      }
      schedule();
      timer = setInterval(schedule, 250);
    } else if (!musicOn && timer) {
      clearInterval(timer);
      timer = null;
    }
  }
  function effects(on) {
    effectsOn = !!on;
    if (live) live.effects.gain.setTargetAtTime(effectsOn ? 1 : 0, ctx.currentTime, 0.005);
  }
  function unlock() {
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Audio) return;
    if (!ctx) {
      ctx = new Audio();
      live = mixer(ctx);
      music(musicOn);
      effects(effectsOn);
    }
    if (ctx.state !== 'running') return ctx.resume().catch(() => {});
  }
  function play(kind, color = 1, count = 1) {
    if (live && effectsOn) live.sound(ctx.currentTime + 0.005, kind, color, count);
  }
  function render(context, duration, events = []) {
    const track = mixer(context);
    for (let start = 0; start < duration; start += length) {
      for (const event of score) {
        if (start + event.time < duration) track.perform(start + event.time, event);
      }
    }
    for (const { time, kind, color, count } of events) track.sound(time, kind, color, count);
    track.music.gain.setValueAtTime(1, Math.max(0, duration - 2));
    track.music.gain.linearRampToValueAtTime(0, duration);
  }
  globalThis.GoAudio = { unlock, music, effects, play, render };
})();
