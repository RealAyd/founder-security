/**
 * The public address of the live site, without a trailing slash. It's used for
 * links in emails, for passkeys, and in the sitemap. Change it here when you have
 * a domain, or set APP_ORIGIN when you build.
 *
 * It isn't in src/shared/brand.ts because the development server refuses to
 * serve any file that cloudflare.config.ts imports.
 */
export const ADDRESS = 'https://founder-security.example';
