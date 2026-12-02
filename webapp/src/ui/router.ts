// Minimal screen stack: each screen renders into the stage and may clean up on leave.
export interface Screen {
  mount(root: HTMLElement): void | Promise<void>;
  unmount?(): void;
}

let root: HTMLElement;
let current: Screen | undefined;

export function initRouter(stage: HTMLElement) {
  root = stage;
}

export async function go(screen: Screen) {
  current?.unmount?.();
  root.replaceChildren();
  current = screen;
  try {
    await screen.mount(root);
  } catch (e) {
    showError(e);
  }
}

export function showError(e: unknown) {
  console.error(e);
  const box = document.createElement('div');
  box.className = 'error-box';
  box.textContent = e instanceof Error ? e.message : String(e);
  const btn = document.createElement('button');
  btn.textContent = 'Retry';
  btn.onclick = () => location.reload();
  box.appendChild(btn);
  root.appendChild(box);
}
