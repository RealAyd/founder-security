/** Where the owner puts their code. Any one of these is enough. */
export const RECORD = '_founder-security';
export const FILE = '/.well-known/founder-security.txt';
export const TAG = 'founder-security';

export const recordValue = (code: string) => `founder-security=${code}`;
export const metaTag = (code: string) => `<meta name="${TAG}" content="${code}">`;
/** For people whose website was made by asking for it. */
export const askForTag = (code: string) => `Add this line inside the <head> of my home page, exactly as it is, so that it’s there in the page’s HTML when it first arrives: ${metaTag(code)} Don’t change anything else, then publish the site.`;

export const PROOFS = {
  dns: { label: 'A record on your domain', covers: 'Your whole domain, and every address under it' },
  page: { label: 'A line in your home page', covers: 'This website only' },
} as const;
