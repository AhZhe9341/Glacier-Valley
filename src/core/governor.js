const TIER_ORDER = ['low', 'medium', 'high'];

export function createFrameGovernor({
  initialTier = 'medium',
  minScale = 0.70,
  maxScale = 1.0,
  targetMs = 16.67,
  windowSize = 30,
  evalEvery = 15,
} = {}) {
  const samples = new Float32Array(windowSize);
  let count = 0;
  let cursor = 0;
  let scale = maxScale;
  let smoothedFps = 60;
  let tier = TIER_ORDER.includes(initialTier) ? initialTier : 'medium';
  let autoTier = true;
  let minScaleBound = minScale;
  let slowWindows = 0;
  let fastWindows = 0;

  return {
    getScale: () => scale,
    getFps: () => smoothedFps,
    getTier: () => tier,
    isAutoTier: () => autoTier,
    setTier(nextTier, { auto = false, nextMinScale } = {}) {
      if (TIER_ORDER.includes(nextTier)) {
        tier = nextTier;
        autoTier = auto;
        scale = maxScale;
        slowWindows = 0;
        fastWindows = 0;
        if (typeof nextMinScale === 'number') minScaleBound = nextMinScale;
      }
    },
    setAutoTier(enabled) {
      autoTier = !!enabled;
      slowWindows = 0;
      fastWindows = 0;
    },
    reset() {
      samples.fill(targetMs);
      count = 0;
      cursor = 0;
      slowWindows = 0;
      fastWindows = 0;
    },
    sample(frameMs, { onScaleChange, onTierChange } = {}) {
      const clamped = Math.min(100, Math.max(2, frameMs));
      samples[cursor] = clamped;
      cursor = (cursor + 1) % windowSize;
      count++;
      if (count < windowSize || count % evalEvery !== 0) return;

      let sum = 0;
      for (let i = 0; i < windowSize; i++) sum += samples[i];
      const avgMs = sum / windowSize;
      smoothedFps = Math.round(1000 / Math.max(1, avgMs));

      let next = scale;
      if (avgMs > targetMs * 1.24) {
        next = Math.max(minScaleBound, scale - 0.05);
        slowWindows++;
        fastWindows = 0;
      } else if (avgMs < targetMs * 0.88) {
        next = Math.min(maxScale, scale + 0.03);
        fastWindows++;
        slowWindows = 0;
      } else {
        slowWindows = 0;
        fastWindows = 0;
      }
      next = Math.round(next * 100) / 100;

      if (autoTier) {
        const tierIdx = TIER_ORDER.indexOf(tier);
        if (slowWindows >= 4 && scale <= minScaleBound + 0.02 && tierIdx > 0) {
          tier = TIER_ORDER[tierIdx - 1];
          scale = 0.92;
          slowWindows = 0;
          if (onTierChange) onTierChange(tier);
          if (onScaleChange) onScaleChange(scale);
          return;
        }
        if (fastWindows >= 8 && scale >= maxScale - 0.01 && tierIdx < TIER_ORDER.length - 1) {
          tier = TIER_ORDER[tierIdx + 1];
          scale = 0.90;
          fastWindows = 0;
          if (onTierChange) onTierChange(tier);
          if (onScaleChange) onScaleChange(scale);
          return;
        }
      }

      if (Math.abs(next - scale) >= 0.01) {
        scale = next;
        if (onScaleChange) onScaleChange(scale);
      }
    },
  };
}
