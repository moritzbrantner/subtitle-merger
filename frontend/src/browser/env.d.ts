// site/lib reads this one variable; vite.config.ts replaces it at build time.
declare const process: { env: { NEXT_PUBLIC_BASE_PATH?: string } }
