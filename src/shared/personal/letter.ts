import { z } from 'zod';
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

/** The page has to be one somebody can open. We don't look at it, so its address only has to make sense. */
export const letterInput = z.object({
  name: z.string().trim().min(1, 'Enter your name, the way the page shows it.').max(80),
  page: z.string().trim().max(1000).refine((s) => /^https?:\/\/[^\s/]+\.[^\s/]+/i.test(s) && URL.canParse(s), 'Paste the page’s full address, starting with https://.'),
  shown: z.array(z.enum(Object.keys(SHOWN) as [Shown, ...Shown[]])).min(1, 'Choose at least one.'),
});
export type LetterInput = z.output<typeof letterInput>;

/**
 * Asks a website to delete what it shows, under Articles 17 and 21 of the UK GDPR, with the month to answer from
 * Article 12A. It gives away nothing new: whoever reads it already has the page.
 */
export function removalLetter({ name, page, shown }: LetterInput): { subject: string; text: string } {
  return {
    subject: 'Please delete my personal details',
    text: [
      'Hello,',
      `This page on your website is about me: ${page}`,
      `It shows ${listOf((Object.keys(SHOWN) as Shown[]).filter((s) => shown.includes(s)).map((s) => SHOWN[s]))}.`,
      'Please delete my details from the page and from your records. I’m asking under Article 17 of the UK GDPR. I also object to you using them, under Article 21, because they help other people find me or pretend to be me.',
      'If you’ve passed them on, please tell those people that I’ve asked for them to be deleted, and tell me who they are.',
      'You have one month from the day you get this to answer. If you won’t do it, please tell me why. If you need to check who I am first, tell me the least I can send you.',
      `Thank you,\n${name}`,
    ].join('\n\n'),
  };
}
