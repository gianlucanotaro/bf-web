// Adventure scripts (content/event/*.txt, AdventureSystem::addObject): a list of commands "*,type=T,[id=N,]param=P,#" where
//   PARAM id=N param=...   set / show / move / hide something (see PARAM_IDS)
//   STOP                    barrier: wait until the animations started so far have finished
//   PLAYWAIT param=secs     timed wait
//   MSGDRAW msg=text        draw a message (tags <wait=N> <speed=N> <size=N> <br> <color=rrggbb> <anchor=center> <rep_handlename>)
//   MSGWAIT                 wait for a tap once the message is fully drawn
export type Command =
  | { type: 'PARAM'; id: number; param: string }
  | { type: 'STOP' }
  | { type: 'PLAYWAIT'; seconds: number }
  | { type: 'MSGDRAW'; msg: string }
  | { type: 'MSGWAIT' };

/** Meaning of the PARAM ids as far as they are used (the rest are accepted and ignored). */
export const PARAM_IDS = {
  define: 1, show: 2, hide: 3, move: 5, preload: 6, fadeOut: 7, fadeIn: 8, windowStyle: 15, titleStyle: 16,
  bgm: 33, se: 34, shake: 36, name: 39, sam: 42, samStop: 43, bgm2: 51,
} as const;

/** A token ends in ",#" (a few lose the comma) and the next starts with "*,"; a message may contain "#" or ",", so split only before "*,type=". */
export function parseScript(text: string): Command[] {
  const out: Command[] = [];
  // A few scripts carry an empty "*,type=" line (a data glitch): drop it so it cannot swallow the next command.
  const body = text.replace(/^\uFEFF/, '').replace(/^\*,type=[ \t]*(?:\r\n|\r|\n)/gm, '');
  for (const raw of body.split(/,?#\s*(?=\*,type=|$)/)) {
    const tok = raw.trim().replace(/^\*,/, '');
    if (!tok) continue;
    const type = /^type=(\w+)/.exec(tok)?.[1];
    if (type === 'STOP') out.push({ type: 'STOP' });
    else if (type === 'MSGWAIT') out.push({ type: 'MSGWAIT' });
    else if (type === 'MSGDRAW') out.push({ type: 'MSGDRAW', msg: /,msg=([\s\S]*)$/.exec(tok)?.[1] ?? '' });
    else if (type === 'PLAYWAIT') out.push({ type: 'PLAYWAIT', seconds: Number(/param=([^,]*)/.exec(tok)?.[1]) || 0 });
    else if (type === 'PARAM') {
      const m = /^type=PARAM,id=(-?\d+),param=([\s\S]*)$/.exec(tok);
      if (m) out.push({ type: 'PARAM', id: Number(m[1]), param: m[2]! });
    }
  }
  return out;
}

export type Span = { text: string; size?: number; color?: string; wait?: number; br?: boolean };
export interface Message { spans: Span[]; center: boolean; speed: number }

/** Message markup -> spans. `speed` = frames per character (default 3 when absent); `wait` = frames to pause after the preceding text. */
export function parseMessage(msg: string, handleName = 'Summoner'): Message {
  const spans: Span[] = [];
  let size: number | undefined, color: string | undefined, center = false, speed = 3;
  let text = '';
  const flush = () => { if (text) { spans.push({ text, size, color }); text = ''; } };
  const re = /<(\/?)([A-Za-z_]+)(?:=([^>]*))?>/g;
  let last = 0;
  for (let m = re.exec(msg); m; m = re.exec(msg)) {
    text += msg.slice(last, m.index);
    last = m.index + m[0].length;
    const [, , name, value] = m;
    if (name === 'wait') { flush(); spans.push({ text: '', wait: Number(value) || 0 }); }
    else if (name === 'br') { flush(); spans.push({ text: '', br: true }); }
    else if (name === 'size') { flush(); size = Number(value) || undefined; }
    else if (name === 'color') { flush(); color = value ? `#${value.replace(/^#/, '')}` : undefined; }
    else if (name === 'speed') speed = Number(value) || speed;
    else if (name === 'anchor') center = value === 'center';
    else if (name === 'rep_handlename' || name === 'rep_handle') text += handleName;
    else text += m[0]; // an unknown tag is literal text (e.g. "<Estia>" names)
  }
  text += msg.slice(last);
  flush();
  return { spans, center, speed };
}
