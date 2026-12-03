// Layout CSV parsing and binding (pure parts), with synthetic fixtures only: no shipped layout
// files are read here.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ANCHORS, ANCHOR_DY, Layout, LayoutMissingError, layoutNumber, parseLayoutCsv,
} from '../src/ui/layoutCsv.ts';
import { bindLayout } from '../src/ui/widgets/bind.ts';
import { centerIn, gridCell, gridHeight, inset, relativeTo, splitColumns } from '../src/ui/widgets/geometry.ts';
import {
  applySortFilter, clearFilters, selectSort, toggleFilter, type FilterGroup, type SortFilterState, type SortKey,
} from '../src/ui/widgets/sortFilterModel.ts';

// x,y,w,h,font,id in the 640x960 design space, as in the shipped files.
const FIXTURE = [
  '0,0,640,100,0,frame,',
  '20,40,200,80,24,ok_btn,',
  '420,40,200,80,24,cancel_btn,',
].join('\r\n') + '\r\n';

test('parses design-space rows into stage points (halved, body anchor by default)', () => {
  const p = parseLayoutCsv(FIXTURE, 'layout_fixture');
  assert.equal(p.name, 'layout_fixture.csv');
  assert.deepEqual(p.issues, []);
  assert.deepEqual(p.items, [
    { x: 0, y: 44, w: 320, h: 50, font: 0, id: 'frame' },
    { x: 10, y: 64, w: 100, h: 40, font: 12, id: 'ok_btn' },
    { x: 210, y: 64, w: 100, h: 40, font: 12, id: 'cancel_btn' },
  ]);
});

test('CRLF, LF, lone CR, BOM, blank lines and trailing commas parse identically', () => {
  const rows = ['2,4,6,8,10,a,', '12,14,16,18,20,b'];
  const variants = [
    rows.join('\r\n'),
    rows.join('\n') + '\n\n',
    rows.join('\r'),
    '﻿' + rows.join('\r\n') + '\r\n\r\n',
    `\r\n${rows[0]},,\r\n   \r\n${rows[1]},\r\n,,,\r\n`,
    rows.map((r) => r.replace(/,/g, ' , ')).join('\n'),
  ];
  const expected = parseLayoutCsv(variants[0]!, 'v', 'top');
  assert.deepEqual(expected.items.map((i) => i.id), ['a', 'b']);
  assert.deepEqual(expected.items[0], { x: 1, y: 2, w: 3, h: 4, font: 5, id: 'a' });
  for (const v of variants) {
    const p = parseLayoutCsv(v, 'v', 'top');
    assert.deepEqual(p.items, expected.items, JSON.stringify(v));
    assert.deepEqual(p.issues, [], JSON.stringify(v));
  }
});

test('every anchor shifts y only: top 0, body +44, bottom +88', () => {
  assert.deepEqual(ANCHORS, ['top', 'body', 'bottom']);
  assert.deepEqual(ANCHOR_DY, { top: 0, body: 44, bottom: 88 });
  const row = '100,200,60,40,24,x,';
  for (const anchor of ANCHORS) {
    const [it] = parseLayoutCsv(row, 'a', anchor).items;
    assert.deepEqual(it, { x: 50, y: 100 + ANCHOR_DY[anchor], w: 30, h: 20, font: 12, id: 'x' }, anchor);
  }
  // A footer row at the bottom of the 960-high design lands at the bottom of the 568 stage.
  assert.equal(parseLayoutCsv('0,860,106,100,24,footer_home,', 'f', 'bottom').items[0]!.y, 518);
  assert.throws(() => parseLayoutCsv(row, 'layout_a', 'middle' as never), /layout_a\.csv: unknown anchor middle/);
});

test('duplicate ids keep every occurrence in file order', () => {
  const L = Layout.parse(['0,0,10,10,0,star,', '20,0,10,10,0,star,', '40,0,10,10,0,other,', '60,0,10,10,0,star,'].join('\r\n'), 'layout_dup', 'top');
  assert.equal(L.items.length, 4);
  assert.deepEqual(L.all('star').map((i) => i.x), [0, 10, 30]);
  assert.equal(L.get('star').x, 0);
  assert.equal(L.nth('star', 2).x, 30);
  assert.throws(() => L.nth('star', 3), (e: unknown) =>
    e instanceof LayoutMissingError && e.csv === 'layout_dup.csv' && e.id === 'star' && e.occurrence === 3 &&
    e.message === 'layout_dup.csv: layout id "star" #3 missing');
  assert.deepEqual(L.all('absent'), []);
});

test('malformed coordinates are skipped and reported with line numbers, never NaN', () => {
  const text = [
    '0,0,10,10,0,good,', // 1
    'abc,0,10,10,0,bad_x,', // 2
    '0,,10,10,0,empty_y,', // 3
    '0,0,NaN,10,0,nan_w,', // 4
    '0,0,10,Infinity,0,inf_h,', // 5
    '0,0,10,10,big,bad_font,', // 6
    '0,0,-10,10,0,negative_w,', // 7
    '0,0,10,10,0,', // 8: no id
    '1e3,0,10,10,0,exponent,', // 9
    '0,0,10,10,,empty_font,', // 10
    '0,0,10', // 11: short row
    '0,0,10,10,0,also_good,', // 12
  ].join('\n');
  const p = parseLayoutCsv(text, 'layout_bad', 'top');
  assert.deepEqual(p.items.map((i) => i.id), ['good', 'empty_font', 'also_good']);
  assert.equal(p.items[1]!.font, 0);
  for (const it of p.items) for (const v of [it.x, it.y, it.w, it.h, it.font]) assert(Number.isFinite(v));
  assert.deepEqual(p.issues, [
    { line: 2, reason: 'bad_x: malformed x "abc"' },
    { line: 3, reason: 'empty_y: malformed y ""' },
    { line: 4, reason: 'nan_w: malformed w "NaN"' },
    { line: 5, reason: 'inf_h: malformed h "Infinity"' },
    { line: 6, reason: 'bad_font: malformed font "big"' },
    { line: 7, reason: 'negative_w: negative size -10x10' },
    { line: 8, reason: 'missing id' },
    { line: 9, reason: 'exponent: malformed x "1e3"' },
    { line: 11, reason: 'missing id' },
  ]);
});

test('coordinates written as +/- sums are evaluated (e.g. "724+135")', () => {
  assert.equal(layoutNumber('724+135'), 859);
  assert.equal(layoutNumber('720+110+100+270+135'), 1335);
  assert.equal(layoutNumber('960-100'), 860);
  assert.equal(layoutNumber('100+20-5+1'), 116);
  assert.equal(layoutNumber('-12'), -12);
  assert.equal(layoutNumber(' 7.5 '), 7.5);
  for (const bad of ['', '+', '1+', '1++2', '2*3', '(1+2)', '0x10', '1,2']) assert(Number.isNaN(layoutNumber(bad)), bad);
  const [it] = parseLayoutCsv('79,724+135,200,80,0,skill_disp_on_btn,', 'layout_sum').items;
  assert.deepEqual(it, { x: 39.5, y: 429.5 + 44, w: 100, h: 40, font: 0, id: 'skill_disp_on_btn' });
});

test('missing ids throw with the CSV name; require() lists every absent id', () => {
  const L = Layout.parse(FIXTURE, 'layout_fixture.csv');
  assert.equal(L.name, 'layout_fixture.csv');
  assert(L.has('ok_btn'));
  assert(!L.has('nope'));
  assert.throws(() => L.get('nope'), (e: unknown) =>
    e instanceof LayoutMissingError && e.message === 'layout_fixture.csv: layout id "nope" missing');
  assert.doesNotThrow(() => L.require('frame', 'ok_btn'));
  assert.throws(() => L.require('frame', 'title', 'back_btn'), /layout_fixture\.csv: layout id "title", "back_btn" missing/);
  assert.equal(new Layout([]).name, 'layout.csv');
});

test('bound layout resolves ids and explicit duplicate occurrences before touching the DOM', () => {
  const L = Layout.parse(['0,0,100,50,0,slot,', '200,0,100,50,0,slot,'].join('\r\n'), 'layout_bind', 'top');
  const B = bindLayout(L, {} as HTMLElement);
  assert.equal(B.box('slot').x, 0);
  assert.equal(B.box(['slot', 1]).x, 100);
  assert.throws(() => B.button('ok_btn', { text: 'OK' }, () => {}), /layout_bind\.csv: layout id "ok_btn" missing/);
  assert.throws(() => B.text(['slot', 2], 'x'), /layout_bind\.csv: layout id "slot" #2 missing/);
});

test('widget geometry: centring art in hit boxes, grids and columns', () => {
  const box = { x: 10, y: 20, w: 100, h: 50 };
  assert.deepEqual(centerIn(box, 52.5, 41.5), { x: 33.75, y: 24.25, w: 52.5, h: 41.5 });
  assert.deepEqual(inset(box, 5), { x: 15, y: 25, w: 90, h: 40 });
  assert.deepEqual(inset(box, 60), { x: 70, y: 80, w: 0, h: 0 });
  assert.deepEqual(relativeTo(box, { x: 10, y: 10 }), { x: 0, y: 10, w: 100, h: 50 });
  const g = { cols: 5, pitchX: 60, pitchY: 64, y0: 4 };
  assert.deepEqual(gridCell(0, g), { x: 0, y: 4 });
  assert.deepEqual(gridCell(4, g), { x: 240, y: 4 });
  assert.deepEqual(gridCell(5, g), { x: 0, y: 68 });
  assert.deepEqual(gridCell(12, { cols: 0, pitchX: 1, pitchY: 10 }), { x: 0, y: 120 });
  assert.equal(gridHeight(0, g, 52), 0);
  assert.equal(gridHeight(5, g, 52), 56);
  assert.equal(gridHeight(6, g, 52), 120);
  assert.deepEqual(splitColumns({ x: 0, y: 5, w: 300, h: 20 }, 3).map((c) => [c.x, c.w]), [[0, 100], [100, 100], [200, 100]]);
  assert.deepEqual(splitColumns(box, 0), []);
});

interface Row { id: number; element: number; rarity: number; level: number }
const ROWS: Row[] = [
  { id: 1, element: 1, rarity: 3, level: 10 },
  { id: 2, element: 2, rarity: 4, level: 5 },
  { id: 3, element: 1, rarity: 4, level: 7 },
  { id: 4, element: 3, rarity: 3, level: 10 },
  { id: 5, element: 2, rarity: 5, level: 1 },
];
const KEYS: SortKey<Row>[] = [
  { id: 'level', compare: (a, b) => a.level - b.level },
  { id: 'rarity', compare: (a, b) => a.rarity - b.rarity },
];
const GROUPS: FilterGroup<Row>[] = [
  { id: 'element', options: [1, 2, 3].map((e) => ({ id: `e${e}`, test: (r: Row) => r.element === e })) },
  { id: 'rarity', options: [3, 4, 5].map((n) => ({ id: `r${n}`, test: (r: Row) => r.rarity === n })) },
];
const ids = (rows: Row[]) => rows.map((r) => r.id);

test('sort/filter: OR inside a group, AND across groups, stable sorting', () => {
  const none: SortFilterState = { sort: 'none', descending: false, filters: {} };
  assert.deepEqual(ids(applySortFilter(ROWS, KEYS, GROUPS, none)), [1, 2, 3, 4, 5]);
  const byElement = { ...none, filters: { element: ['e1', 'e3'] } };
  assert.deepEqual(ids(applySortFilter(ROWS, KEYS, GROUPS, byElement)), [1, 3, 4]);
  const both = { ...byElement, filters: { ...byElement.filters, rarity: ['r3'] } };
  assert.deepEqual(ids(applySortFilter(ROWS, KEYS, GROUPS, both)), [1, 4]);
  assert.deepEqual(ids(applySortFilter(ROWS, KEYS, GROUPS, { ...none, filters: { element: [], rarity: ['r9'] } })), [1, 2, 3, 4, 5]);
  const level = { ...none, sort: 'level' };
  assert.deepEqual(ids(applySortFilter(ROWS, KEYS, GROUPS, level)), [5, 2, 3, 1, 4]);
  assert.deepEqual(ids(applySortFilter(ROWS, KEYS, GROUPS, { ...level, descending: true })), [1, 4, 3, 2, 5]);
  assert.deepEqual(ids(applySortFilter(ROWS, KEYS, GROUPS, { ...none, sort: 'rarity' })), [1, 4, 2, 3, 5]);
});

test('sort/filter state transitions are immutable', () => {
  const s0: SortFilterState = { sort: 'level', descending: false, filters: {} };
  const s1 = toggleFilter(s0, 'element', 'e1');
  const s2 = toggleFilter(s1, 'element', 'e2');
  const s3 = toggleFilter(s2, 'element', 'e1');
  assert.deepEqual(s0.filters, {});
  assert.deepEqual(s2.filters, { element: ['e1', 'e2'] });
  assert.deepEqual(s3.filters, { element: ['e2'] });
  assert.deepEqual(selectSort(s0, 'level'), { ...s0, descending: true });
  assert.deepEqual(selectSort(s0, 'rarity'), { ...s0, sort: 'rarity' });
  const s4 = toggleFilter(s2, 'rarity', 'r3');
  assert.deepEqual(clearFilters(s4, 'element').filters, { element: [], rarity: ['r3'] });
  assert.deepEqual(clearFilters(s4).filters, {});
});
