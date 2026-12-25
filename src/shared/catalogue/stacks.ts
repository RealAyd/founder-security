/** Common ways founders build, so a register can be filled in with one choice instead of twenty. */
export const STACKS = [
  { id: 'lovable', label: 'Lovable, Supabase, GitHub and Stripe', services: ['lovable', 'supabase', 'github', 'stripe'] },
  { id: 'replit', label: 'Replit and Stripe', services: ['replit', 'stripe'] },
  { id: 'bolt', label: 'Bolt, Supabase and Netlify', services: ['bolt', 'supabase', 'netlify'] },
  { id: 'cursor-vercel', label: 'Cursor, GitHub, Vercel, Supabase and Stripe', services: ['cursor', 'github', 'vercel', 'supabase', 'stripe'] },
  { id: 'hostless-mongo', label: 'GitHub, Hostless, MongoDB and Stripe', services: ['github', 'hostless', 'mongodb', 'stripe'] },
  { id: 'firebase-mobile', label: 'Mobile app with Firebase and RevenueCat', services: ['github', 'firebase', 'expo', 'revenuecat', 'apple-developer', 'google-play'] },
] as const;
