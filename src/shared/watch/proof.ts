/** Where the owner puts their code. Any one of these is enough. */
export const RECORD = '_founder-security';
export const FILE = '/.well-known/founder-security.txt';
export const TAG = 'founder-security';

export const recordValue = (code: string) => `founder-security=${code}`;
export const metaTag = (code: string) => `<meta name="${TAG}" content="${code}">`;
/** For people whose website was made by asking for it. */
export const askForTag = (code: string) => `Add this line inside the <head> of my home page, exactly as it is, so that it’s there in the page’s HTML when it first arrives: ${metaTag(code)} Don’t change anything else, then publish the site.`;

/** Why we couldn't find it, as closely as we can tell. */
const CLUES = {
  nothing: 'We looked in every place it could be, and your code isn’t there yet. If you’ve only just added it, wait a few minutes and try again. A new record can take up to an hour to reach everybody.',
  other_code: 'We found a code, but it isn’t this one. Copy this one again, and put it in place of the one that’s there.',
  too_low: 'The line is on your home page, but it isn’t inside the <head>. We only look there, because visitors can sometimes write further down. Move it up, then try again.',
  turned_away: 'Your website turned our checker away, so we couldn’t read your home page.',
  moved: 'This address only sends people somewhere else. Check the address your website really lives at.',
  silent: 'Your website didn’t answer us, so we couldn’t read your home page.',
  unread: 'We couldn’t read your domain’s records just now. Wait a few minutes, then try again.',
  keep_out: 'Your robots.txt file asks our checker to stay away, so we stopped there. Take out the two lines about FounderSecurityCheck, then try again.',
  no_record: 'The record isn’t on your domain yet. If you’ve only just added it, wait a while and try again. A new one can take up to an hour to reach everybody.',
} as const;
export type Clue = keyof typeof CLUES;
/** An address that belongs to somebody else has no records of its own to use instead. */
export const clueWords = (clue: Clue, borrowed: boolean) => (borrowed || !['turned_away', 'silent'].includes(clue) ? CLUES[clue] : `${CLUES[clue]} Use the record on your domain instead.`);
