import { listOf } from '../dates.ts';

/** What a page might show about somebody. The words finish the sentence "It shows …". */
export const SHOWN = {
  address: 'my home address',
  phone: 'my phone number',
  email: 'my email address',
  birth: 'my date of birth',
  photo: 'a photo of me',
  family: 'who’s in my family',
  work: 'where I work',
  other: 'other details about me',
} as const;
export type Shown = keyof typeof SHOWN;

export type Letter = { name: string; page: string; shown: Shown[] };
const A_PAGE = /^https?:\/\/[^\s/]+\.[^\s/]+/i;
/** What's still missing, by field. We don't look at the page, so its address only has to make sense. */
export function missing({ name, page, shown }: Letter): Partial<Record<keyof Letter, string>> {
  const at = page.trim();
  return {
    ...(name.trim() ? {} : { name: 'Enter your name, the way the page shows it.' }),
    ...(A_PAGE.test(at) && !/\s/.test(at) && URL.canParse(at) ? {} : { page: 'Paste the page’s full address, starting with https://.' }),
    ...(shown.length ? {} : { shown: 'Choose at least one.' }),
  };
}

/**
 * Asks a website to delete what it shows, under Articles 17 and 21 of the UK GDPR, with the month to answer from
 * Article 12A. It gives away nothing new: whoever reads it already has the page.
 */
export function removalLetter({ name, page, shown }: Letter): { subject: string; text: string } {
  return {
    subject: 'Please delete my personal details',
    text: [
      'Hello,',
      `This page on your website is about me: ${page.trim()}`,
      `It shows ${listOf((Object.keys(SHOWN) as Shown[]).filter((s) => shown.includes(s)).map((s) => SHOWN[s]))}.`,
      'Please delete my details from the page and from your records. I’m asking under Article 17 of the UK GDPR. I also object to you using them, under Article 21, because they help other people find me or pretend to be me.',
      'If you’ve passed them on, please tell those people that I’ve asked for them to be deleted, and tell me who they are.',
      'You have one month from the day you get this to answer. If you won’t do it, please tell me why. If you need to check who I am first, tell me the least I can send you.',
      `Thank you,\n${name.trim()}`,
    ].join('\n\n'),
  };
}
