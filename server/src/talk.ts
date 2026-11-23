import { parseActions, type NpcAction } from '@rpg/shared';
import { ACTION_MARKER } from './prompts.ts';

/** Splits a streamed "reply ### {json}" completion: forwards reply tokens, then parses the trailing JSON. */
export class ReplySplitter {
  private buf = '';
  private inJson = false;
  private json = '';
  constructor(private onText: (t: string) => void) {}

  push(chunk: string): void {
    if (this.inJson) { this.json += chunk; return; }
    this.buf += chunk;
    const idx = this.buf.indexOf(ACTION_MARKER);
    if (idx >= 0) {
      this.emit(this.buf.slice(0, idx));
      this.json = this.buf.slice(idx + ACTION_MARKER.length);
      this.inJson = true;
      this.buf = '';
      return;
    }
    const safe = this.buf.length - (ACTION_MARKER.length - 1);
    if (safe > 0) { this.emit(this.buf.slice(0, safe)); this.buf = this.buf.slice(safe); }
  }

  private emitted = '';
  private emit(t: string) {
    if (!t) return;
    const out = this.emitted ? t : t.trimStart();
    if (!out) return;
    this.emitted += out;
    this.onText(out);
  }

  finish(): { actions: NpcAction[]; suggestions: string[]; text: string } {
    if (!this.inJson) this.emit(this.buf);
    let actions: NpcAction[] = [];
    let suggestions: string[] = [];
    const m = this.json.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        const obj = JSON.parse(m[0]);
        actions = parseActions(obj.actions);
        if (Array.isArray(obj.suggestions)) suggestions = obj.suggestions.filter((s: unknown) => typeof s === 'string').slice(0, 3).map((s: string) => s.slice(0, 60));
      } catch { /* model produced invalid JSON: keep the reply, drop actions */ }
    }
    return { actions, suggestions, text: this.emitted.trim() };
  }
}
