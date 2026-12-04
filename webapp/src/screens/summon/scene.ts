// Summon gate and pull confirmation. Spec and evidence: work/re/SUMMON_SPEC.md#ui-evidence.
//
// Gate (SummonsTopScene, layout_summons_top.csv): setSummonsInfo @0x16dbc74 builds one
// SummonsScrlItem per gate in the selected tile: GachaInfo::getBgImg art (fallback
// gacha_rare_bg_img.png) with the GachaInfo::getBtnImg button over it (SummonsScrlItem::addObject
// @0x16d8c24), ArrowLeft/ArrowRight SAMs at arrow_left/arrow_right, the "n/m" page_counter, and the
// caption (intr_caption) in a system window over desc_area. Tapping the button opens
// SummonsDetailScene (touchEnded @0x16ddaac).
//
// Confirmation (SummonsDetailScene, layout_summons_detail.csv): setGachaInfo @0x16a19a4 draws
// GachaInfo::getDoorImg behind a system window at frame_area, gacha_name, the detail text, the
// SUMMON_BRAVE_COIN_REQUIRED / _AVAILABLE / SUMMON_COUNT lines and the summons_btn.
// touchBegan @0x16a72d4 starts GachaActionScene directly (one GachaActionRequest) or shows
// NOT_RARE_SUMMONS when the balance is short. A rejected pull keeps this screen usable.
import { music } from '../../audio/catalog.ts';
import type { GachaInfoMst } from '../../api/generated.ts';
import type { SummonResult } from '../../game/services/summon.ts';
import type { GachaActionInfo } from '../../api/generated.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { artUrl, button as artImageButton, img, windowFrame } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { Scene } from '../../ui/scene.ts';
import { el } from '../../ui/stage.ts';
import { alertDialog } from '../../ui/widgets/dialog.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import type { Rect } from '../../ui/widgets/geometry.ts';
import { footerWith } from '../home.ts';
import { openSummonDetail, openSummonReveal } from '../routes.ts';
import {
  arrowSams, buttonBase, defaultButtonArt, defaultDoorArt, defaultGateArt, detailAssets, detailLayout, gachaArt,
  gateAssets, gateLayout, menuBackground,
} from './assets.ts';
import { priceLines, richRuns, summonPrice } from './model.ts';
import { loadClip, samCanvas } from './sam.ts';

export interface SummonPuller {
  preparePull(selection: GachaActionInfo): { confirm(): Promise<SummonResult> };
}

/** Client label markup (<center>, <color=r:g:b>, <br>) as DOM text, never as HTML. */
export function richText(parent: HTMLElement, box: Rect, markup: string, size: number, scroll = false): HTMLElement {
  const d = el('div', {
    x: box.x, y: box.y, w: box.w, h: box.h, fontSize: `${size}px`, lineHeight: '1.3',
    overflowY: scroll ? 'auto' : 'hidden', scrollbarWidth: 'none',
  }, parent);
  d.className = 'label wrap';
  let line = el('div', { position: 'relative' }, d);
  for (const run of richRuns(markup)) {
    if (run.br) {
      if (!line.childNodes.length) line.appendChild(document.createElement('br'));
      line = el('div', { position: 'relative' }, d);
      continue;
    }
    if (run.center) line.style.textAlign = 'center';
    const span = document.createElement('span');
    span.textContent = run.text;
    if (run.color) span.style.color = run.color;
    line.appendChild(span);
  }
  return d;
}

const artOr = (file: string, fallback: string) => gachaArt(/^[\w.()-]+\.png$/i.test(file) ? file : fallback);

export function summonGateScene(store: Store, progression: HeaderProgression, gates: readonly GachaInfoMst[]): () => Scene {
  let page = 0;
  return () => ({
    assets: gateAssets,
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal } = ctx;
      const layout = await Layout.load(gateLayout, 'body');
      signal.throwIfAborted();
      img(root, menuBackground, { x: 0, y: 0, w: 320, h: 568 });
      const area = layout.get('scroll_summons_area');
      const btnBox = layout.get('summons_btn');
      const desc = layout.get('desc_area');
      const caption = layout.get('intr_caption');
      const counter = layout.get('page_counter');

      // Gate art is 640x632; drawn at half size, centred on the scrolling area.
      const gate = el('div', { x: 0, y: 0, w: 320, h: 568 }, root);
      const art = img(gate, '', { x: 0, y: area.y + area.h / 2 - 158, w: 320, h: 316 });
      art.style.pointerEvents = 'none';
      const btnSize = { w: 94, h: 40 };
      const btnAt = { x: btnBox.x + (btnBox.w - btnSize.w) / 2, y: btnBox.y + (btnBox.h - btnSize.h) / 2, ...btnSize };
      let summon: HTMLImageElement | undefined;
      windowFrame(root, desc);
      const text = el('div', {}, root);
      const count = textLabel(root, { ...counter, w: counter.w + 20 }, '', { size: counter.font || 11, align: 'center' });

      const show = (index: number) => {
        page = (index + gates.length) % gates.length;
        const g = gates[page]!;
        art.src = artUrl(artOr(g.background, defaultGateArt));
        art.onerror = () => { art.onerror = null; art.src = artUrl(gachaArt(defaultGateArt)); };
        summon?.remove();
        const base = buttonBase(/^[\w.()-]+\.png$/i.test(g.button) ? g.button : defaultButtonArt);
        summon = artImageButton(gate, base, btnAt, () => void openSummonDetail(router, g));
        summon.setAttribute('role', 'button');
        summon.setAttribute('aria-label', `Summon: ${g.name}`);
        text.replaceChildren();
        richText(text, caption, g.caption_msg || g.name, caption.font || 11);
        count.set(gates.length > 1 ? `${page + 1}/${gates.length}` : '');
      };
      show(page);
      subHeader(root, 'Summon', () => void router.back());

      if (gates.length > 1) {
        for (const [i, name] of arrowSams.entries()) {
          const box = layout.get(i === 0 ? 'arrow_left' : 'arrow_right');
          const hit = el('div', { x: box.x, y: box.y, w: box.w, h: box.h, zIndex: '3' }, root);
          hit.className = 'btn';
          hit.setAttribute('role', 'button');
          hit.setAttribute('aria-label', i === 0 ? 'Previous gate' : 'Next gate');
          hit.onclick = () => show(page + (i === 0 ? -1 : 1));
          const canvas = samCanvas(hit, { x: 0, y: 0, w: box.w, h: box.h }, signal);
          void loadClip(name, signal).then(clip => {
            canvas.playThenLoop(clip, { cx: box.w / 2, cy: box.h / 2 });
          }).catch(() => { hit.textContent = i === 0 ? '◀' : '▶'; hit.className = 'btn label'; });
        }
        // Swipe between gates like the paged ScrlObjectList.
        let startX: number | undefined;
        const swipe = el('div', { x: area.x, y: area.y, w: area.w, h: area.h, touchAction: 'pan-y' }, root);
        swipe.style.zIndex = '0';
        gate.style.zIndex = '1';
        swipe.onpointerdown = event => { startX = event.clientX; };
        swipe.onpointerup = event => {
          if (startX === undefined) return;
          const dx = event.clientX - startX;
          startX = undefined;
          if (Math.abs(dx) > 30) show(page + (dx < 0 ? 1 : -1));
        };
      }
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  });
}

export function summonDetailScene(store: Store, progression: HeaderProgression, service: SummonPuller, gate: GachaInfoMst): () => Scene {
  return () => ({
    assets: detailAssets,
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const layout = await Layout.load(detailLayout, 'body');
      signal.throwIfAborted();
      img(root, menuBackground, { x: 0, y: 0, w: 320, h: 568 });
      const frame = layout.get('frame_area');
      // Door art (416x608) behind the window, centred on the frame.
      const door = img(root, artOr(gate.door, defaultDoorArt), {
        x: frame.x + (frame.w - 208) / 2, y: frame.y + (frame.h - 304) / 2, w: 208, h: 304,
      });
      door.onerror = () => { door.onerror = null; door.src = artUrl(gachaArt(defaultDoorArt)); };
      const win = windowFrame(root, frame);
      win.style.opacity = '0.88';
      subHeader(root, 'Summon', () => void router.back());

      const name = layout.get('gacha_name');
      textLabel(root, name, gate.name, { size: Math.min(16, name.font || 16), align: 'center', color: '#ffd76a' });
      const caption = layout.get('detail_caption');
      const need = layout.get('need_elem');
      // The detail text (rates) runs from detail_caption down to need_elem.
      richText(root, { x: caption.x, y: caption.y, w: caption.w, h: need.y - caption.y - 4 }, gate.detail_msg || gate.caption_msg, 9, true);

      const lines = {
        need: el('div', {}, root), have: el('div', {}, root), more: el('div', {}, root),
      };
      const boxes = { need, have: layout.get('have_elem'), more: layout.get('more_times_caption') };
      const btnBox = layout.get('summons_btn');
      const btnAt = { x: btnBox.x + (btnBox.w - 94) / 2, y: btnBox.y + (btnBox.h - 40) / 2, w: 94, h: 40 };
      const base = buttonBase(/^[\w.()-]+\.png$/i.test(gate.button) ? gate.button : defaultButtonArt);
      let pending = false;
      const pull = artImageButton(root, base, btnAt, () => void start());
      pull.setAttribute('role', 'button');
      pull.setAttribute('aria-label', 'Summon');

      const render = () => {
        const price = summonPrice(gate, store.get('team'));
        const text = priceLines(price);
        for (const key of ['need', 'have', 'more'] as const) {
          lines[key].replaceChildren();
          richText(lines[key], { ...boxes[key], h: boxes[key].h }, `<center>${text[key]}</center>`, 11);
        }
        const blocked = price.times < 1 || pending;
        pull.style.filter = price.times < 1 ? 'grayscale(1) brightness(0.6)' : '';
        pull.setAttribute('aria-disabled', String(blocked));
        return price;
      };
      render();
      onDispose(store.subscribe('team', () => render()));

      async function start() {
        if (pending || signal.aborted) return;
        const price = render();
        if (price.times < 1) {
          await alertDialog(root, price.currency === 'gem' ? 'Insufficient Gems.' : 'Insufficient Honor Points.', {
            title: price.currency === 'gem' ? 'Insufficient Gems' : undefined, signal,
          });
          return;
        }
        pending = true;
        render();
        try {
          const result = await service.preparePull({ gacha_id: gate.id, request_count: 1, using_gacha_ticket: 0 }).confirm();
          if (signal.aborted) return;
          await openSummonReveal(router, gate, result);
        } catch {
          if (signal.aborted) return;
          pending = false;
          render();
          // Our message: the original reports server errors through its generic notice.
          await alertDialog(root, 'The Summon could not be completed. Please try again.', { signal });
        }
      }
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  });
}
