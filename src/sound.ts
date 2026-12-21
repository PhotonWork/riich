// Original modal synthesis for the short double impact of a hard tile landing on felt.
let audio: AudioContext | undefined;
const clips = new Map<string, AudioBuffer>();
export function unlock() {
  if (!window.AudioContext) return;
  audio ??= new AudioContext();
  if (audio.state === 'suspended') void audio.resume().catch(() => {});
}
export function play(kind: 'draw' | 'drop' | 'call' | 'reach' | 'win', volume: number, side = 0) {
  if (!audio || !volume || audio.state !== 'running') return;
  const ctx = audio,
    sr = ctx.sampleRate;
  const variation = Math.floor(Math.random() * 4);
  const id = kind + variation;
  let clip = clips.get(id);
  if (!clip) {
    clip = ctx.createBuffer(1, Math.floor(sr * (kind === 'win' ? 0.95 : 0.42)), sr);
    const out = clip.getChannelData(0);
    function hit(at: number, level: number, base: number, ring = false) {
      const start = Math.round(sr * at);
      const tones = ring ? [1, 2.004, 3.01, 4.09] : [1, 2.73, 4.88, 7.2, 10.1];
      let noise = 0;
      for (let i = start; i < out.length; i++) {
        const t = (i - start) / sr;
        noise = 0.48 * noise + 0.52 * (2 * Math.random() - 1);
        let v = ring ? 0 : noise * 1.55 * Math.exp(-t * 290);
        for (let k = 0; k < tones.length; k++)
          v +=
            (Math.sin(2 * Math.PI * t * base * tones[k] + 0.18 * k) *
              Math.exp(-t * (ring ? 6 + k * 2 : 55 + k * 13))) /
            (1 + 0.6 * k);
        out[i] += v * level * Math.min(1, t * 6000) * 0.31;
      }
    }
    const f = 418 + variation * 15;
    if (kind === 'win') [659, 831, 988, 1318].forEach((pitch, i) => hit(i * 0.089, 0.26, pitch, true));
    else if (kind === 'draw') {
      hit(0, 0.27, f * 1.65);
      hit(0.024, 0.16, f * 1.35);
    } else {
      hit(0, 0.86, f);
      hit(0.007 + variation * 0.001, 0.56, f * 1.63);
      hit(0.024, 0.24, f * 0.67);
      if (kind === 'call' || kind === 'reach') hit(0.085, 0.78, f * 1.38);
      if (kind === 'reach') hit(0.115, 0.36, 1190, true);
    }
    clips.set(id, clip);
  }
  const src = ctx.createBufferSource(),
    gain = ctx.createGain(),
    pan = ctx.createStereoPanner();
  src.buffer = clip;
  gain.gain.value = volume / 100;
  pan.pan.value = [0, 0.38, 0, -0.38][side] ?? 0;
  src.connect(gain).connect(pan).connect(ctx.destination);
  src.start();
}
