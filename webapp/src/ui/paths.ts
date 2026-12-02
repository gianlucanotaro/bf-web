// Game art is served same-origin by the game server (dev: Vite proxy; prod: Caddy).
export const contentUrl = (path: string) => `/content/${path.replace(/^\/+/, '')}`;
