// Shared chrome adapters for screens that still mount without a SceneContext.
import { header, footer as drawFooter } from '../ui/chrome.ts';
import { stackRouter } from '../ui/router.ts';
import type { Router } from '../ui/scene.ts';
import { openHome, openPlaceholder, openUnits } from './routes.ts';

export { header };

export function footer(root: HTMLElement): Promise<HTMLElement> {
  return footerWith(root, stackRouter());
}

export function footerWith(root: HTMLElement, router: Router, currentPlaceholder?: string): Promise<HTMLElement> {
  const soon = (title: string) => {
    if (title !== currentPlaceholder) void openPlaceholder(router, title, currentPlaceholder !== undefined);
  };
  return drawFooter(root, [
    { id: 'footer_home', frame: 'btn_home', go: () => void openHome(router) },
    { id: 'footer_unit', frame: 'btn_unit', go: () => void openUnits(router, true) },
    { id: 'footer_dungeon', frame: 'btn_village', go: () => soon('Town') },
    { id: 'footer_raid', frame: 'btn_Summon', go: () => soon('Summon') },
    { id: 'footer_friend', frame: 'btn_friend', go: () => soon('Friends') },
    { id: 'footer_shop', frame: 'btn_shop', go: () => soon('Shop') },
  ]);
}
