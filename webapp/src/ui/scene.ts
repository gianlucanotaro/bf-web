export interface Scene {
  readonly assets: readonly AssetRef[];
  readonly bgm?: string;
  mount(ctx: SceneContext): void | Promise<void>;
  unmount?(): void;
  onBack?(): boolean | Promise<boolean>;
}

export interface SceneContext {
  root: HTMLElement;
  signal: AbortSignal;
  router: Router;
  onDispose(cleanup: () => void): void;
}

export interface Router {
  push(scene: () => Scene): Promise<void>;
  replace(scene: () => Scene): Promise<void>;
  reset(scene: () => Scene, parent?: () => Scene): Promise<void>;
  pop(): Promise<void>;
  back(): Promise<void>;
}

export type AssetRef = {
  url: string;
  kind: 'image' | 'text' | 'binary' | 'audio';
  optional?: boolean;
  fallback?: readonly string[];
};

export interface AssetLease { release(): void }

export interface AssetLoader {
  preload(refs: readonly AssetRef[], signal: AbortSignal): Promise<AssetLease>;
  image(url: string): Promise<HTMLImageElement>;
  text(url: string): Promise<string>;
  binary(url: string): Promise<ArrayBuffer>;
}
