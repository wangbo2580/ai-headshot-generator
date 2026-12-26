// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.
// A new language is then a data change: add its entry below and its pages
// under /{code}/, and no component changes.

/** Every string the site's code uses, in the primary language. */
const primary = {
  // Chrome
  menu: "Menu",
  closeMenu: "Close menu",

  toolLabel: 'AI Headshot Generator', uploadLabel: 'Drop your selfies here', uploadChoose:'Choose photos', add:'Add photos', uploadHint:'JPG, PNG or WebP. First use loads about 32 MB.', uploadOver:'Drop to add photos',
  removePhoto:'Remove {name}', generateWaiting:'Add a photo to generate', generateReady:'Generate headshots', resetLabel:'Start over',
  questions:'Headshot questions', style:'Style', studio:'Studio · soft light', editorial:'Editorial · side light', mono:'Black and white', background:'Background', light:'Light grey', dark:'Charcoal', gradient:'Grey gradient', attire:'Attire', keep:'Keep original attire', darkCloth:'Charcoal clothing finish', lightCloth:'Light grey clothing finish',
  more:'More options', zoom:'Zoom', position:'Vertical framing', compare:'Before and after', brush:'Brush', restore:'Keep subject', erase:'Remove background', undo:'Undo stroke', edit:'Touch up edges', tip:'Paint over the portrait to restore or erase details.',
  before:'Original', after:'Headshot', ready:'Headshot ready', sample:'Try the sample', example:'Sample', sampleAlt:'Sample selfie', sampleResult:'Sample studio headshot',
  download:'Download free headshot', exporting:'Preparing PNG…', errorExport:'Could not save this PNG. Try downloading again.', cancel:'Cancel', checking:'Checking photos…', loading:'Downloading model', making:'Making your headshots', checked:'Photo checked', errorModel:'The portrait models could not load. Check your connection and try again.', errorRender:'Could not finish this portrait. Try generating again.', errorBadFile:'Could not read {name}. Choose a JPG, PNG or WebP photo.', errorSample:'Could not open the sample. Check your connection and try again.', warning:'Try a clearer photo: {issue}. You can still continue.', small:'low resolution', darkPhoto:'low light', bright:'overexposure', blurry:'soft focus', uncertain:'Check the crop. We couldn’t clearly identify one face.', emptyMask:'We couldn’t isolate a subject. Try a clearer selfie or restore details with the brush.',

  // Contact form
  contactEmailLabel: "Your email",
  contactEmailPlaceholder: "you@example.com",
  contactMessageLabel: "Your message",
  contactMessagePlaceholder: "What can I help with?",
  contactSend: "Send message",
  contactSending: "Sending…",
  contactStored: "Thank you — your message is saved. I will reply to {email}.",
  contactError: "That did not go through — please try again in a moment.",

  // Page headings and closings
  faqTitle: "Frequently asked questions",
  softboxCaption: "A soft, even key light against a seamless backdrop — what every style preset imitates.",
  closingHomeTitle: "Ready when your selfies are",
  closingHomeLine: "Your photos stay on your device; the whole render happens in your browser.",
  homeClose: "Make your headshots",
  comingSoon: "Coming soon",
  pricingClose: "Generate headshots free",
  contactClose: "Back to the generator",
  legalClose: "Back to the generator",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.toolErrorTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
