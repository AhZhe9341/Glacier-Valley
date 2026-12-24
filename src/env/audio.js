export function createAudioEngine() {
  let ctx = null;
  let masterGain = null;
  let underwaterFilter = null;
  let windGain = null;
  let windFilter = null;
  let waveGain = null;
  let waveFilter = null;
  let streamGain = null;
  let streamFilter = null;
  let rainGain = null;
  let rainFilter = null;
  let noiseBuf = null;
  let pinkBuf = null;

  let enabled = true;
  let volume = 0.65;
  let initialized = false;

  function makeBuffers(audioCtx) {
    const len = audioCtx.sampleRate * 3;
    const white = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const pink = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const wd = white.getChannelData(0);
    const pd = pink.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      wd[i] = w;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      pd[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
    return { white, pink };
  }

  function createLoop(buffer, filterType, freq, q) {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(underwaterFilter);
    src.start();
    return { src, filter, gain };
  }

  function unlock() {
    if (initialized) {
      if (ctx && ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    ctx = new AudioCtx();
    const bufs = makeBuffers(ctx);
    noiseBuf = bufs.white;
    pinkBuf = bufs.pink;

    masterGain = ctx.createGain();
    masterGain.gain.value = enabled ? volume : 0.0;
    masterGain.connect(ctx.destination);

    // Master underwater lowpass filter (20kHz on air -> 380Hz submerged)
    underwaterFilter = ctx.createBiquadFilter();
    underwaterFilter.type = 'lowpass';
    underwaterFilter.frequency.value = 20000;
    underwaterFilter.Q.value = 0.7;
    underwaterFilter.connect(masterGain);

    // 1. Alpine Wind bed (deep pink noise + slow LFO)
    const wind = createLoop(pinkBuf, 'bandpass', 240, 0.9);
    windFilter = wind.filter;
    windGain = wind.gain;

    // 2. Lakeside lapping waves
    const wave = createLoop(pinkBuf, 'lowpass', 420, 0.6);
    waveFilter = wave.filter;
    waveGain = wave.gain;

    // 3. Glacial mountain stream babble (brighter bandpass)
    const stream = createLoop(noiseBuf, 'bandpass', 1150, 0.75);
    streamFilter = stream.filter;
    streamGain = stream.gain;

    // 4. Rain / storm hiss
    const rain = createLoop(noiseBuf, 'bandpass', 2400, 0.45);
    rainFilter = rain.filter;
    rainGain = rain.gain;

    initialized = true;
  }

  function update(elapsed, { windSpeed, altitude, shoreDist, streamDist, rainIntensity, underwater }) {
    if (!initialized || !ctx) return;
    const now = ctx.currentTime;
    const targetMaster = enabled ? volume : 0.0;
    masterGain.gain.setTargetAtTime(targetMaster, now, 0.08);

    // Underwater acoustic muffling
    const targetCutoff = underwater > 0.05 ? 360 : 20000;
    underwaterFilter.frequency.setTargetAtTime(targetCutoff, now, 0.09);

    // Wind: stronger with wind slider & higher altitude
    const altBoost = Math.max(0, Math.min(1, altitude / 42));
    const gust = 0.78 + 0.22 * Math.sin(elapsed * 0.42) * Math.cos(elapsed * 0.19);
    const wLevel = (0.045 + windSpeed * 0.16 + altBoost * 0.08) * gust;
    windGain.gain.setTargetAtTime(wLevel, now, 0.15);
    windFilter.frequency.setTargetAtTime(180 + windSpeed * 320 + altBoost * 150 + gust * 60, now, 0.2);

    // Lake waves: louder near shoreline
    const shoreFactor = Math.max(0, 1.0 - shoreDist / 38.0);
    const wavePulse = 0.65 + 0.35 * Math.sin(elapsed * 1.15);
    waveGain.gain.setTargetAtTime(shoreFactor * shoreFactor * (0.05 + windSpeed * 0.09) * wavePulse, now, 0.15);
    waveFilter.frequency.setTargetAtTime(340 + windSpeed * 260 + wavePulse * 140, now, 0.15);

    // Mountain stream: spatial distance attenuation
    const streamFactor = Math.max(0, 1.0 - streamDist / 42.0);
    const streamBabble = 0.88 + 0.12 * Math.sin(elapsed * 3.7);
    streamGain.gain.setTargetAtTime(streamFactor * streamFactor * 0.18 * streamBabble, now, 0.12);
    streamFilter.frequency.setTargetAtTime(980 + streamFactor * 680 + Math.sin(elapsed * 2.1) * 140, now, 0.12);

    // Rain ambience
    rainGain.gain.setTargetAtTime(rainIntensity * 0.16, now, 0.25);
    rainFilter.frequency.setTargetAtTime(1800 + rainIntensity * 1200, now, 0.25);
  }

  // Physically delayed multi-stage thunderclap synthesizer
  function playThunder(distanceMeters, intensity = 0.9) {
    if (!initialized || !ctx || !enabled) return;
    const now = ctx.currentTime;
    const distNorm = Math.max(0, Math.min(1, (distanceMeters - 700) / 1800));
    const dur = 3.2 + distNorm * 3.0;
    const amp = Math.max(0.18, intensity * (0.85 - distNorm * 0.45));

    // Layer 1: Initial sharp crack (attenuated by distance)
    const crackSrc = ctx.createBufferSource();
    crackSrc.buffer = noiseBuf;
    const crackFilter = ctx.createBiquadFilter();
    crackFilter.type = 'bandpass';
    crackFilter.frequency.setValueAtTime(620 - distNorm * 340, now);
    crackFilter.Q.value = 0.8;
    const crackGain = ctx.createGain();
    crackGain.gain.setValueAtTime(0.0001, now);
    crackGain.gain.exponentialRampToValueAtTime(amp * (0.55 - distNorm * 0.3), now + 0.04);
    crackGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
    crackSrc.connect(crackFilter).connect(crackGain).connect(underwaterFilter);
    crackSrc.start(now);
    crackSrc.stop(now + 0.72);

    // Layer 2: Deep rolling valley echo rumble
    const rumSrc = ctx.createBufferSource();
    rumSrc.buffer = pinkBuf;
    const rumFilter = ctx.createBiquadFilter();
    rumFilter.type = 'lowpass';
    rumFilter.frequency.setValueAtTime(155 - distNorm * 55, now);
    rumFilter.frequency.exponentialRampToValueAtTime(48, now + dur);
    const rumGain = ctx.createGain();
    rumGain.gain.setValueAtTime(0.0001, now);
    rumGain.gain.linearRampToValueAtTime(amp * 0.95, now + 0.18 + distNorm * 0.25);
    rumGain.gain.linearRampToValueAtTime(amp * 0.52, now + dur * 0.45);
    rumGain.gain.linearRampToValueAtTime(amp * 0.66, now + dur * 0.62); // mountain echo swell
    rumGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    rumSrc.connect(rumFilter).connect(rumGain).connect(underwaterFilter);
    rumSrc.start(now);
    rumSrc.stop(now + dur + 0.1);
  }

  // 6-surface footsteps: wood (pier), water, snow, rock, gravel, grass
  function playFootstep(surface, isRunning = false, isLanding = false) {
    if (!initialized || !ctx || !enabled) return;
    const now = ctx.currentTime;
    const vol = (isLanding ? 0.24 : isRunning ? 0.16 : 0.11) * (0.85 + Math.random() * 0.3);

    if (surface === 'wood') {
      // Hollow weathered timber thud + subtle creak
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      const baseF = 118 + Math.random() * 28;
      osc.frequency.setValueAtTime(baseF, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.085);
      const og = ctx.createGain();
      og.gain.setValueAtTime(vol * 1.15, now);
      og.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
      osc.connect(og).connect(underwaterFilter);
      osc.start(now);
      osc.stop(now + 0.1);

      const tap = ctx.createBufferSource();
      tap.buffer = noiseBuf;
      const tf = ctx.createBiquadFilter();
      tf.type = 'bandpass';
      tf.frequency.value = 540 + Math.random() * 140;
      tf.Q.value = 1.6;
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(vol * 0.65, now);
      tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
      tap.connect(tf).connect(tg).connect(underwaterFilter);
      tap.start(now, Math.random() * 1.5, 0.07);
      return;
    }

    const src = ctx.createBufferSource();
    src.buffer = surface === 'water' || surface === 'gravel' ? noiseBuf : pinkBuf;
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    let dur = 0.09;
    if (surface === 'water') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(920 + Math.random() * 350, now);
      filter.frequency.exponentialRampToValueAtTime(340, now + 0.22);
      filter.Q.value = 1.1;
      dur = 0.23;
    } else if (surface === 'snow') {
      filter.type = 'bandpass';
      filter.frequency.value = 1850 + Math.random() * 450;
      filter.Q.value = 0.9;
      dur = 0.11;
    } else if (surface === 'rock') {
      filter.type = 'bandpass';
      filter.frequency.value = 1280 + Math.random() * 320;
      filter.Q.value = 2.2;
      dur = 0.065;
    } else if (surface === 'gravel') {
      filter.type = 'bandpass';
      filter.frequency.value = 2200 + Math.random() * 600;
      filter.Q.value = 1.3;
      dur = 0.085;
    } else {
      // alpine grass / moss
      filter.type = 'lowpass';
      filter.frequency.value = 680 + Math.random() * 220;
      dur = 0.095;
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter).connect(gain).connect(underwaterFilter);
    src.start(now, Math.random() * 2.0, dur + 0.02);
  }

  return {
    unlock,
    update,
    playThunder,
    playFootstep,
    setEnabled(val) { enabled = !!val; },
    setVolume(val) { volume = Math.max(0, Math.min(1, val)); },
    isEnabled: () => enabled,
  };
}
