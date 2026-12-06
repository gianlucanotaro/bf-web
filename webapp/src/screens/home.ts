// Shared navigation for the menu footer.
import { header, footer as drawFooter } from '../ui/chrome.ts';
import type { Router } from '../ui/scene.ts';
import { openFriends, openHome, openPlaceholder, openTown, openSummon, openUnits } from './routes.ts';

export { header };

export function footerWith(root: HTMLElement, router: Router, currentPlaceholder?: string): Promise<HTMLElement> {
  const soon = (title: string) => {
    if (title !== currentPlaceholder) void openPlaceholder(router, title, currentPlaceholder !== undefined);
  };
  return drawFooter(root, [
    { id: 'footer_home', frame: 'btn_home', go: () => void openHome(router) },
    { id: 'footer_unit', frame: 'btn_unit', go: () => void openUnits(router, true) },
    { id: 'footer_dungeon', frame: 'btn_village', go: () => void openTown(router, true) },
    { id: 'footer_raid', frame: 'btn_Summon', go: () => void openSummon(router) },
    { id: 'footer_friend', frame: 'btn_friend', go: () => void openFriends(router) },
    { id: 'footer_shop', frame: 'btn_shop', go: () => soon('Shop') },
  ]);
}
