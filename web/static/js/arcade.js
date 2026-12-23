// Living inside the arcade launcher (github.com/rom/arcadelauncher). The game
// also runs fine on its own; then all of this stays out of the way.
export class Arcade {
  constructor(id = 'rollinrollinrollin') {
    this.id = id; this.framed = false; this.origin = null; try { this.framed = window.parent !== window; } catch { this.framed = true; }
    if (!this.framed) return; addEventListener('message', (e) => { if (e.source === window.parent && e.data && e.data.source === 'arcade-launcher') this.origin = e.origin; });
  }
  launcher() { if (this.origin) return this.origin; const a = location.ancestorOrigins; if (a && a.length) return a[0]; try { return document.referrer ? new URL(document.referrer).origin : null; } catch { return null; } }
  exit() { const o = this.launcher(); if (o && o !== 'null') window.parent.postMessage({ source: 'arcade-bridge', type: 'exit', game: this.id }, o); }
}
