import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { parseMessage, parseScript } from '../src/story/script.ts';

test('commands parse', () => {
  const t = '﻿*,type=PARAM,id=2,param=chr1_ai:60:30:2:0.5,#\n*,type=STOP,id=-1,#\n*,type=PLAYWAIT,param=1.5,#\n*,type=MSGDRAW,msg=Hi, <wait=20>there # you,#\n*,type=MSGWAIT,#';
  assert.deepEqual(parseScript(t), [
    { type: 'PARAM', id: 2, param: 'chr1_ai:60:30:2:0.5' }, { type: 'STOP' }, { type: 'PLAYWAIT', seconds: 1.5 },
    { type: 'MSGDRAW', msg: 'Hi, <wait=20>there # you' }, { type: 'MSGWAIT' },
  ]);
});
test('message markup', () => {
  const m = parseMessage('<anchor=center><speed=13><size=15>Episode 5<br><wait=100><color=fad2ff>Hi <rep_handlename><Estia>');
  assert.equal(m.center, true);
  assert.equal(m.speed, 13);
  assert.deepEqual(m.spans.map(s => s.br ? 'br' : s.wait !== undefined ? `w${s.wait}` : s.text), ['Episode 5', 'br', 'w100', 'Hi Summoner<Estia>']);
  assert.equal(m.spans[0]!.size, 15);
  assert.equal(m.spans[3]!.color, '#fad2ff');
});
test('every shipped script parses into as many commands as it has commands', { skip: !existsSync('../work/assets/content/event') }, () => {
  const dir = '../work/assets/content/event/';
  let files = 0, commands = 0;
  for (const f of readdirSync(dir).filter(n => n.endsWith('.txt'))) {
    const text = readFileSync(dir + f, 'utf8');
    const starts = (text.match(/\*,type=\w/g) ?? []).length; // a few scripts carry an empty "*,type=" line, which is no command
    const got = parseScript(text).length;
    assert.equal(got, starts, `${f}: ${got} commands for ${starts} starts`);
    files++; commands += got;
  }
  assert.ok(files > 1500 && commands > 500000, `${files} scripts, ${commands} commands`);
});
