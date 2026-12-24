// Player settings and progress. Everything lives in localStorage, and works
// without it too (private windows, locked-down kiosks).
export const DEFAULT_KEYS = {
  up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
  jump: ['Space', 'ShiftRight'], camera: ['KeyC', 'Tab'], retry: ['KeyR', 'Backspace'], pause: ['Escape', 'KeyP'],
};
export const DEFAULTS = {
  lang: '', theme: 'candy', accent: '', quality: 'auto', scale: 1, stereo: 'off', eye: 0.07, bloom: true,
  camera: 'chase', cameraFollow: 1, fov: 58, tilt: 1, motion: true, showFps: false, hud: 1, minimap: true, uiScale: 1,
  master: 0.9, music: 0.55, sfx: 0.8, voice: 0.8,
  keys: DEFAULT_KEYS, sens: 1, invertY: false, touch: 'stick', vibrate: true, demo: true,
  char: 'bosse', ballA: '', ballB: '', pattern: 0, difficulty: 'normal', rules: 'classic', mods: {}, name: '',
};
const S = 'rrr.settings', P = 'rrr.progress';
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage may be blocked */ } };
const stored = read(S);
export const hasSettings = 'theme' in stored;
export const settings = { ...structuredClone(DEFAULTS), ...stored };
settings.keys = { ...DEFAULT_KEYS, ...settings.keys };
// A language taken from the browser is not saved, so the browser keeps deciding.
export const autoLang = { on: false, unknown: false };
export const save = () => write(S, autoLang.on ? { ...settings, lang: '' } : settings);
export const resetSettings = () => { for (const k in DEFAULTS) settings[k] = structuredClone(DEFAULTS[k]); save(); };
export const progress = { story: 0, best: {}, ghosts: {}, stars: {}, buns: 0, falls: 0, goals: 0, seen: {}, local: {}, ...read(P) };
export const saveProgress = () => write(P, progress);
export const resetProgress = () => { Object.assign(progress, { story: 0, best: {}, ghosts: {}, stars: {}, buns: 0, falls: 0, goals: 0, seen: {}, local: {} }); saveProgress(); };
