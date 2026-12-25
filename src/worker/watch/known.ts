import { type CategoryId } from '../../shared/catalogue/categories.ts';
import { serviceById } from '../../shared/catalogue/services.ts';
import type { Found, HOW } from '../../shared/watch/types.ts';

/*
 * How we recognise the services behind a business, from what its records, home page and code already say to
 * everybody. Only signs that mean one thing are used: a wrong guess here becomes a question about an account
 * that doesn't exist. Each list pairs what to look for with a service, by its id in our list or by its name.
 */
type Known = { id: string | null; name: string; category: CategoryId };
type Sign = [sign: RegExp, service: Known];
const ours = (id: string): Known => { const s = serviceById(id)!; return { id: s.id, name: s.name, category: s.category }; };
const other = (name: string, category: CategoryId): Known => ({ id: null, name, category });

const WIX = other('Wix', 'builder');
const SHOPIFY = other('Shopify', 'payments');
const FASTHOSTS = other('Fasthosts', 'domain');
const ZOHO = other('Zoho Mail', 'email');
const HUBSPOT = other('HubSpot', 'marketing');
const BREVO = other('Brevo', 'email');
const MAILGUN = other('Mailgun', 'email');
const MAILERLITE = other('MailerLite', 'email');
const WEBFLOW = other('Webflow', 'builder');
const FRAMER = other('Framer', 'builder');
const FLY = other('Fly.io', 'hosting');
const WORDPRESS = other('WordPress', 'hosting');

const NAMESERVERS: Sign[] = [
  [/\.ns\.cloudflare\.com$/, ours('cloudflare')], [/\.registrar-servers\.com$/, ours('namecheap')], [/\.domaincontrol\.com$/, ours('godaddy')], [/\.awsdns-\d+\./, ours('aws')],
  [/\.vercel-dns\.com$/, ours('vercel')], [/\.squarespacedns\.com$/, ours('squarespace')], [/\.ui-dns\./, ours('ionos')], [/\.dns-parking\.com$/, ours('hostinger')],
  [/\.porkbun\.com$/, ours('porkbun')], [/\.digitalocean\.com$/, ours('digitalocean')], [/\.azure-dns\./, ours('azure')], [/\.wixdns\.net$/, WIX],
  [/\.123-reg\.co\.uk$/, other('123 Reg', 'domain')], [/\.livedns\.co\.uk$/, FASTHOSTS], [/\.gandi\.net$/, other('Gandi', 'domain')], [/\.ovh\.net$/, other('OVHcloud', 'hosting')],
  [/\.siteground\.net$/, other('SiteGround', 'hosting')], [/\.stackdns\.com$/, other('20i', 'hosting')], [/\.wordpress\.com$/, other('WordPress.com', 'hosting')],
];

const MAIL: Sign[] = [
  [/(?:^|\.)(?:google|googlemail)\.com$/, ours('google-workspace')], [/\.mail\.protection\.outlook\.com$|\.mx\.microsoft$/, ours('microsoft-365')], [/\.zoho(?:mail)?\./, ZOHO],
  [/\.secureserver\.net$/, other('GoDaddy email', 'email')], [/\.privateemail\.com$/, other('Namecheap Private Email', 'email')], [/\.registrar-servers\.com$/, ours('namecheap')],
  [/\.mx\.cloudflare\.net$/, ours('cloudflare')], [/\.hostinger\.com$/, ours('hostinger')], [/\.ionos\.|\.kundenserver\.de$/, ours('ionos')], [/\.messagingengine\.com$/, other('Fastmail', 'email')],
  [/\.protonmail\.ch$/, other('Proton Mail', 'email')], [/\.icloud\.com$/, other('iCloud Mail', 'email')], [/^inbound-smtp\..*\.amazonaws\.com$/, ours('aws')], [/\.mailgun\.org$/, MAILGUN],
  [/\.livemail\.co\.uk$/, FASTHOSTS], [/\.titan\.email$/, other('Titan email', 'email')], [/\.improvmx\.com$/, other('ImprovMX', 'email')],
];

/** Read against each text record on its own, so ^ means the start of a record. */
const TEXT: Sign[] = [
  [/_spf\.google\.com|^google-gws-recovery/i, ours('google-workspace')], [/spf\.protection\.outlook\.com|^MS=ms/i, ours('microsoft-365')], [/include:(?:[\w.-]+\.)?sendgrid\.net/i, ours('sendgrid')],
  [/include:(?:[\w.-]+\.)?mailgun\.org/i, MAILGUN], [/servers\.mcsv\.net|spf\.mandrillapp\.com/i, ours('mailchimp')], [/spf\.brevo\.com|spf\.sendinblue\.com|^(?:brevo|sendinblue)-code/i, BREVO], [/include:(?:[\w.-]+\.)?zoho(?:mail)?\./i, ZOHO],
  [/mail\.zendesk\.com/i, other('Zendesk', 'external')], [/_spf\.salesforce\.com/i, other('Salesforce', 'marketing')], [/hubspotemail\.net|^hubspot-/i, HUBSPOT], [/spf\.mailjet\.com/i, other('Mailjet', 'email')],
  [/_spf\.mlsend\.com|^mailerlite-/i, MAILERLITE], [/spf\.mtasv\.net/i, other('Postmark', 'email')], [/shops\.shopify\.com|^shopify-verification/i, SHOPIFY],
  [/^google-site-verification=/i, other('Google Search Console', 'analytics')], [/^facebook-domain-verification=/i, ours('meta')], [/^stripe-verification=/i, ours('stripe')], [/^atlassian-domain-verification=/i, other('Atlassian (Jira and Confluence)', 'documents')],
  [/^openai-domain-verification=/i, ours('openai')], [/^anthropic-domain-verification/i, ours('anthropic')], [/^notion-domain-verification=/i, ours('notion')], [/^slack-domain-verification=/i, ours('slack')], [/^docusign=/i, other('Docusign', 'documents')],
  [/^klaviyo-site-verification=/i, other('Klaviyo', 'marketing')], [/^tiktok-(?:developers-site|domain)-verification=/i, ours('tiktok')], [/^ZOOM_verify_/i, other('Zoom', 'email')], [/^dropbox-domain-verification=/i, ours('dropbox')],
  [/^1password-site-verification=/i, ours('1password')], [/^canva-site-verification=/i, other('Canva', 'documents')], [/^figma-domain-verification=/i, other('Figma', 'documents')], [/^miro-verification=/i, other('Miro', 'documents')],
  [/^pinterest-site-verification=/i, other('Pinterest', 'marketing')], [/^twilio-domain-verification=/i, ours('twilio')], [/^replit-verify=/i, ours('replit')], [/^cursor-domain-verification/i, ours('cursor')],
];

/** Records with a set name that one service asks you to add. */
export const MAIL_KEYS: [name: string, type: 'TXT' | 'CNAME', sign: RegExp, service: Known][] = [
  ['resend._domainkey', 'TXT', /p=[0-9A-Za-z+/]{20}/, ours('resend')],
  ['s1._domainkey', 'CNAME', /\.sendgrid\.net$/, ours('sendgrid')],
  ['k2._domainkey', 'CNAME', /\.mcsv\.net$/, ours('mailchimp')],
];

/** Where a name leads, or the number it leads to. */
const HOSTS: Sign[] = [
  [/\.vercel-dns(?:-\d+)?\.com$|\.vercel\.app$|^76\.76\.21\.\d+$/, ours('vercel')], [/\.netlify\.(?:app|com)$|^75\.2\.60\.5$/, ours('netlify')], [/\.onrender\.com$/, ours('render')], [/\.up\.railway\.app$/, ours('railway')],
  [/\.heroku(?:dns|app|spacedns)\.com$/, ours('heroku')], [/\.web\.app$|\.firebaseapp\.com$|^199\.36\.158\.100$/, ours('firebase')], [/\.github\.io$|^185\.199\.1(?:08|09|10|11)\.153$/, ours('github')],
  [/\.(?:pages|workers)\.dev$/, ours('cloudflare-workers')], [/\.azure(?:websites|fd|staticapps|edge)\.net$/, ours('azure')], [/\.cloudfront\.net$|\.amplifyapp\.com$|\.elasticbeanstalk\.com$|\.amazonaws\.com$/, ours('aws')],
  [/\.squarespace\.com$|^198\.(?:185\.159|49\.23)\.14[45]$/, ours('squarespace')], [/\.wixdns\.net$/, WIX], [/\.myshopify\.com$|^23\.227\.38\.\d+$/, SHOPIFY], [/\.webflow\.(?:io|com)$/, WEBFLOW], [/\.fly\.dev$/, FLY],
  [/\.ondigitalocean\.app$/, ours('digitalocean')], [/\.hostless\.app$/, ours('hostless')], [/\.repl(?:it\.app|\.co)$/, ours('replit')], [/\.lovable\.app$|^185\.158\.133\.1$/, ours('lovable')], [/\.base44\.app$/, ours('base44')], [/\.bolt\.host$/, ours('bolt')],
  [/\.framer\.(?:website|app)$/, FRAMER], [/\.run\.app$|^ghs\.googlehosted\.com$/, ours('google-cloud')],
];

/** A header, and what it has to say. */
const HEADERS: [header: string, sign: RegExp, service: Known][] = [
  ['x-vercel-id', /./, ours('vercel')], ['x-nf-request-id', /./, ours('netlify')], ['cf-ray', /./, ours('cloudflare')], ['x-amz-cf-id', /./, ours('aws')], ['x-amz-request-id', /./, ours('aws')], ['rndr-id', /./, ours('render')], ['server', /^railway/i, ours('railway')],
  ['via', /heroku-router/i, ours('heroku')], ['x-github-request-id', /./, ours('github')], ['x-wix-request-id', /./, WIX], ['server', /^squarespace/i, ours('squarespace')], ['powered-by', /shopify/i, SHOPIFY], ['fly-request-id', /./, FLY],
  ['platform', /hostinger/i, ours('hostinger')], ['server', /^hcdn/i, ours('hostinger')], ['server', /^framer/i, FRAMER], ['x-do-app-origin', /./, ours('digitalocean')],
];

/** Read against an address with its https:// taken off, so ^ means the start of the name. */
const PLACES: Sign[] = [
  [/^(?:js|checkout|buy|api|billing)\.stripe\.com/, ours('stripe')], [/^(?:www\.)?paypal(?:objects)?\.com\/(?:sdk|cgi-bin|checkoutnow)|^(?:www\.)?paypal\.(?:com\/paypalme|me)\//, ours('paypal')], [/^(?:js|api|checkout)\.paystack\.co/, ours('paystack')],
  [/^(?:checkout|api)\.(?:flutterwave|ravepay)\./, ours('flutterwave')], [/^cdn\.paddle\.com/, other('Paddle', 'payments')], [/^(?:[\w-]+\.)?lemonsqueezy\.com/, other('Lemon Squeezy', 'payments')], [/^(?:api\.)?revenuecat\.com/, ours('revenuecat')],
  [/^[a-z0-9]{20}\.supabase\.co/, ours('supabase')], [/^[\w-]+\.firebase(?:app|io)\.com|^[\w-]+\.[\w-]+\.firebasedatabase\.app|^(?:firestore|identitytoolkit)\.googleapis\.com/, ours('firebase')], [/^[\w-]+\.convex\.cloud/, other('Convex', 'database')],
  [/^[\w-]+\.clerk\.accounts\.dev|^clerk\./, ours('clerk')], [/^(?:cdn|[\w-]+\.(?:eu|us|uk|au))\.auth0\.com/, ours('auth0')], [/^accounts\.google\.com\/(?:gsi|o\/oauth2)/, ours('google-sign-in')], [/^appleid\.(?:apple|cdn-apple)\.com/, ours('apple-sign-in')],
  [/^www\.googletagmanager\.com|^www\.google-analytics\.com|^region\d+\.google-analytics\.com/, ours('google-analytics')], [/^(?:googleads\.g\.doubleclick\.net|www\.googleadservices\.com|pagead2\.googlesyndication\.com)/, ours('google-ads')],
  [/^connect\.facebook\.net/, ours('meta')], [/^analytics\.tiktok\.com/, ours('tiktok')], [/^snap\.licdn\.com|^px\.ads\.linkedin\.com/, ours('linkedin')], [/^(?:www\.)?clarity\.ms/, ours('clarity')], [/^(?:[\w-]+\.)?i?\.?posthog\.com|^(?:eu|us)(?:-assets)?\.i\.posthog\.com/, ours('posthog')],
  [/^static\.hotjar\.com/, other('Hotjar', 'analytics')], [/^cdn\.(?:mxpnl|mixpanel)\.com|^api(?:-eu|-js)?\.mixpanel\.com/, other('Mixpanel', 'analytics')], [/^plausible\.io/, other('Plausible', 'analytics')], [/^cdn\.segment\.com/, other('Segment', 'analytics')],
  [/\.ingest\.(?:[a-z]{2}\.)?sentry\.io|^(?:browser|js)(?:-[\w-]+)?\.sentry-cdn\.com/, ours('sentry')], [/^maps\.googleapis\.com|^www\.google\.com\/maps\/embed/, ours('google-maps')], [/^api\.(?:tiles\.)?mapbox\.com/, ours('mapbox')],
  [/^(?:chimpstatic\.com|[\w.-]+\.list-manage\.com)/, ours('mailchimp')], [/^js(?:-[a-z0-9]+)?\.(?:hs-scripts|hsforms|hs-analytics)\.(?:com|net)/, HUBSPOT], [/^static\.klaviyo\.com/, other('Klaviyo', 'marketing')], [/^(?:assets|static)\.mailerlite\.com/, MAILERLITE],
  [/^widget\.intercom\.io/, other('Intercom', 'external')], [/^client\.crisp\.chat/, other('Crisp', 'external')], [/^embed\.tawk\.to/, other('Tawk.to', 'external')], [/^static\.zdassets\.com/, other('Zendesk', 'external')], [/^(?:assets\.)?calendly\.com/, other('Calendly', 'external')],
  [/^(?:embed|form|[\w-]+)\.typeform\.com/, other('Typeform', 'external')], [/^(?:www\.)?google\.com\/recaptcha/, other('Google reCAPTCHA', 'external')], [/^cdn\.onesignal\.com/, other('OneSignal', 'marketing')], [/^res\.cloudinary\.com/, other('Cloudinary', 'external')],
  [/^api\.openai\.com/, ours('openai')], [/^api\.anthropic\.com/, ours('anthropic')], [/^generativelanguage\.googleapis\.com/, ours('gemini')], [/^api\.elevenlabs\.io/, other('ElevenLabs', 'ai')], [/^api\.resend\.com/, ours('resend')], [/^cdn\.gpteng\.co|\/lovable-uploads\//, ours('lovable')],
  [/^cdn\.shopify\.com/, SHOPIFY], [/^static\.wixstatic\.com|^static\.parastorage\.com/, WIX], [/^(?:cdn\.prod\.)?website-files\.com|^assets\.website-files\.com/, WEBFLOW], [/^framerusercontent\.com/, FRAMER], [/^(?:www\.)?trustpilot\.com\/review|^widget\.trustpilot\.com/, other('Trustpilot', 'marketing')],
  [/^(?:apps|itunes)\.apple\.com\/.+\/id\d+/, ours('apple-developer')], [/^play\.google\.com\/store\/apps\/details/, ours('google-play')],
];

/** Pages a business has made for itself on somebody else's website. Buttons for sharing a page look similar, and are left out. */
const PROFILES: Sign[] = [
  [/^(?:www\.)?instagram\.com\/(?!p\/|reel\/|explore|share)[\w.]+/, other('Instagram', 'marketing')], [/^(?:www\.|m\.|web\.)?facebook\.com\/(?!sharer|share|dialog|tr\b|plugins|policies)[\w.-]+/, other('Facebook', 'marketing')], [/^(?:www\.)?tiktok\.com\/@[\w.]+/, other('TikTok', 'marketing')],
  [/^(?:www\.|uk\.)?linkedin\.com\/(?:company|in|school)\/[\w-]+/, ours('linkedin')], [/^(?:www\.)?(?:x|twitter)\.com\/(?!intent|share|home|search)\w+/, other('X (Twitter)', 'marketing')], [/^(?:www\.)?youtube\.com\/(?:@|channel\/|c\/|user\/)[\w.-]+/, other('YouTube', 'marketing')],
  [/^(?:www\.)?threads\.(?:net|com)\/@[\w.]+/, other('Threads', 'marketing')], [/^(?:www\.|uk\.)?pinterest\.(?:co\.uk|com)\/(?!pin\/create)[\w-]+/, other('Pinterest', 'marketing')], [/^(?:www\.)?github\.com\/[\w-]+/, ours('github')],
  [/^(?:wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com)\//, other('WhatsApp Business', 'email')], [/^(?:www\.)?discord\.(?:gg|com\/invite)\//, other('Discord', 'marketing')], [/^linktr\.ee\//, other('Linktree', 'marketing')],
];

const REGISTRARS: Sign[] = [
  [/namecheap/i, ours('namecheap')], [/go ?daddy/i, ours('godaddy')], [/cloudflare/i, ours('cloudflare')], [/squarespace/i, ours('squarespace')], [/ionos|1&1/i, ours('ionos')], [/hostinger/i, ours('hostinger')], [/porkbun/i, ours('porkbun')],
  [/123-?reg/i, other('123 Reg', 'domain')], [/fasthosts/i, FASTHOSTS], [/^wix/i, WIX], [/gandi/i, other('Gandi', 'domain')],
];

type How = keyof typeof HOW;
const match = (signs: Sign[], values: readonly string[], how: How): Found[] => signs.filter(([sign]) => values.some((v) => sign.test(v))).map(([, service]) => ({ ...service, how }));

export const fromNameservers = (names: string[]) => match(NAMESERVERS, names, 'records');
export const fromMail = (hosts: string[]) => match(MAIL, hosts, 'mail');
export const fromText = (records: string[]) => match(TEXT, records, 'named');
export const fromHosts = (names: string[]) => match(HOSTS, names, 'serves');
export const fromHeaders = (headers: Headers) => HEADERS.filter(([name, sign]) => sign.test(headers.get(name) ?? '')).map(([, , service]): Found => ({ ...service, how: 'serves' }));
export const fromAddresses = (urls: string[], how: How) => match(PLACES, urls.map((u) => u.replace(/^(?:https?:)?\/\//i, '')), how);
export const fromLinks = (urls: string[]) => match([...PROFILES, ...PLACES.slice(-2)], urls.map((u) => u.replace(/^(?:https?:)?\/\//i, '')), 'link');
/** What a page says it was made with. */
const MADE_WITH: Sign[] = [[/^wordpress/i, WORDPRESS], [/^wix/i, WIX], [/^webflow/i, WEBFLOW], [/^framer/i, FRAMER], [/^squarespace/i, ours('squarespace')], [/^hostinger/i, ours('hostinger')], [/^shopify/i, SHOPIFY]];
export const fromGenerator = (name: string) => match(MADE_WITH, [name], 'serves');
export const wordpress: Found = { ...WORDPRESS, how: 'serves' };

/** The registry gives the company's full legal name. People know it by a shorter one. */
export function fromRegistrar(name: string): Found {
  const known = REGISTRARS.find(([sign]) => sign.test(name));
  if (known) return { ...known[1], how: 'registrar' };
  const short = name.replace(/\[tag.*?\]/i, '').replace(/,?\s*\b(?:inc|llc|ltd|limited|gmbh|sas|ug|bv|corp|co)\b\.?.*$/i, '').trim();
  return { id: null, name: (short || name).slice(0, 60), category: 'domain', how: 'registrar' };
}

/** One line for each service, keeping the first and strongest reason we had for naming it. */
const STRENGTH: How[] = ['registrar', 'mail', 'serves', 'records', 'code', 'page', 'named', 'link'];
export function together(...lists: Found[][]): Found[] {
  const kept = new Map<string, Found>();
  for (const f of lists.flat().sort((a, b) => STRENGTH.indexOf(a.how) - STRENGTH.indexOf(b.how))) { const key = f.id ?? f.name.toLowerCase(); if (!kept.has(key)) kept.set(key, f); }
  return [...kept.values()].slice(0, 60);
}
