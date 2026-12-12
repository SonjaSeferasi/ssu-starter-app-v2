// SRS-216.5 (#1660, task #1677): what a conversation is drawn on.
//
// The backgrounds are not Chat's own. They are the nine "Customize Your Screen" themes the student already
// chooses from for their home screen -- lib/screen-themes.ts is the single source of truth, and this file
// imports it rather than inventing a second set. Six invented presets shipped here first; they were wrong
// to exist, because a student who has chosen Sunset Gradient for their screen should see Sunset Gradient
// offered in Chat, under the same name, as the same picture.
//
// So the default is **Follow my screen**: a conversation looks like the rest of the app until the student
// decides otherwise, and changing the screen theme changes Chat with it. None is the plain panel, and any
// of the nine can be pinned to one conversation or to all of them.
//
// What this file adds to a theme is the pair of colours a time or a status is drawn with. A picture has no
// single contrast -- measured in the running app, one gradient gave 11.09:1 against its dark end and 3.03:1
// against its light end with the same text -- so that text sits on an opaque chip, and the chip is chosen
// from the theme's own isDark. The ratio is then something this code can promise, and
// __tests__/chat-backgrounds.test.ts computes it rather than trusting the comment.
import { SCREEN_THEMES, getScreenTheme, type ScreenThemeId } from './screen-themes';

/** Drawn on a dark picture. */
export const DARK_CHIP = '#10231c';
export const DARK_INK = '#f2faf5';
/** Drawn on a light one. */
export const LIGHT_CHIP = '#ffffff';
export const LIGHT_INK = '#17352a';

export type ChatBackgroundId = 'follow' | 'none' | 'upload' | ScreenThemeId;

export type ChatBackground = {
  id: ChatBackgroundId;
  label: string;
  description: string;
  /** The artwork, when there is one. */
  image: string | null;
  /** Shown while the artwork loads, or if it never does. */
  fallback: string | null;
  /** What a time or a status is drawn on. */
  chip: string;
  /** The colour of that text. */
  ink: string;
};

const FOLLOW: ChatBackground = {
  id: 'follow', label: 'Follow my screen',
  description: 'The background you chose for the rest of SocialU',
  image: null, fallback: null, chip: LIGHT_CHIP, ink: LIGHT_INK,
};

const NONE: ChatBackground = {
  id: 'none', label: 'None',
  description: 'The plain conversation panel',
  image: null, fallback: null, chip: LIGHT_CHIP, ink: LIGHT_INK,
};

/**
 * Chat draws its own artwork, not the home screen's.
 *
 * The screen themes are 546 x 301 raster illustrations, meant for a banner. A conversation is tall and its
 * height is whatever the messages make it, so that file arrives upscaled past anything it was drawn for --
 * blurred, however it is fitted. These are vectors instead: one per theme, in that theme's own colours, at
 * a viewBox that slices to any shape without distorting, and sharp at every size because there is nothing
 * to upscale.
 *
 * What they are not is the same picture: there are no leaves in Leaves and no moon in Night Mode. They are
 * the theme's palette, not its illustration, and they are named after it because that is what a student
 * chose. Cropping the real artwork would have kept the drawing, and needed an image decoder this project
 * does not have -- sharp is in node_modules and will not load.
 */
function chatArtwork(id: ScreenThemeId): string {
  return `/theme-assets/chat/${id}.svg`;
}

function fromTheme(id: ScreenThemeId): ChatBackground {
  const theme = getScreenTheme(id)!;
  return {
    id: theme.id,
    label: theme.label,
    description: theme.description,
    image: chatArtwork(theme.id),
    fallback: theme.background,
    chip: theme.isDark ? DARK_CHIP : LIGHT_CHIP,
    ink: theme.isDark ? DARK_INK : LIGHT_INK,
  };
}

/** Everything a student can choose for a conversation, in the order the picker shows them. */
/**
 * A picture of the student's own.
 *
 * It is listed with the nine so the picker has one place to choose from, and it carries no image here
 * because its image is whatever that student uploaded -- a signed link the route hands over, good for as
 * long as the signature lasts, never a key the browser could keep.
 *
 * The chip is the light one. An arbitrary photograph has no palette to read, and white under dark ink is
 * the pair that survives the most pictures; __tests__/chat-backgrounds.test.ts measures it rather than
 * taking my word, and #1679 is where a photograph's own readability is settled.
 */
const UPLOAD: ChatBackground = {
  id: 'upload', label: 'Your own picture',
  description: 'A photo from this device',
  image: null, fallback: null, chip: LIGHT_CHIP, ink: LIGHT_INK,
};

export const CHAT_BACKGROUNDS: ChatBackground[] = [
  FOLLOW,
  NONE,
  UPLOAD,
  ...SCREEN_THEMES.map((theme) => fromTheme(theme.id)),
];

export const DEFAULT_BACKGROUND: ChatBackgroundId = 'follow';

export function backgroundById(id: string | null | undefined): ChatBackground {
  return CHAT_BACKGROUNDS.find((background) => background.id === id) ?? FOLLOW;
}

// ---- contrast ----------------------------------------------------------------------------------------

function channel(value: number): number {
  const v = value / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

// ---- what the student chose ---------------------------------------------------------------------------

/** One choice: a background id, and for an upload the signed link to the picture. */
export type PickedBackground = { background: string; url?: string };

export type BackgroundChoice = {
  /** Applied to every conversation that has no choice of its own. */
  all?: PickedBackground;
  /** Conversation id to what was chosen for it. */
  byConversation: Record<string, PickedBackground>;
};

export const NO_CHOICE: BackgroundChoice = { byConversation: {} };

/**
 * What the server sends back, shaped for a student who has chosen nothing.
 *
 * A plain string is accepted as well as an object, because that is what the first migration's function
 * returned: a browser loaded before the second one is applied should see its background, not a blank
 * conversation and a console error.
 */
function readOne(value: unknown): PickedBackground | undefined {
  if (typeof value === 'string') return { background: value };
  const picked = value as { background?: unknown; url?: unknown } | null;
  if (!picked || typeof picked.background !== 'string') return undefined;
  return { background: picked.background, url: typeof picked.url === 'string' ? picked.url : undefined };
}

export function readChoice(payload: unknown): BackgroundChoice {
  const parsed = payload as { all?: unknown; byConversation?: unknown } | null;
  const byConversation: Record<string, PickedBackground> = {};
  if (parsed?.byConversation && typeof parsed.byConversation === 'object') {
    for (const [id, value] of Object.entries(parsed.byConversation as Record<string, unknown>)) {
      const one = readOne(value);
      if (one) byConversation[id] = one;
    }
  }
  return { all: readOne(parsed?.all), byConversation };
}
/** What the student picked for this conversation, before Follow my screen is resolved. */
export function pickedFor(choice: BackgroundChoice, conversationId: string): ChatBackground {
  const picked = choice.byConversation[conversationId] ?? choice.all;
  const background = backgroundById(picked?.background ?? DEFAULT_BACKGROUND);
  // An upload's picture is the link that came with the choice. Without one there is nothing to draw, so it
  // falls back to the plain panel rather than to a broken image.
  if (background.id !== 'upload') return background;
  return picked?.url ? { ...background, image: picked.url } : NONE;
}

/**
 * What the conversation is actually drawn on.
 *
 * Follow my screen resolves to the student's own screen theme, and to None when they have not chosen one --
 * so Chat matches the rest of SocialU by default and follows it when it changes.
 */
export function chosenFor(
  choice: BackgroundChoice,
  conversationId: string,
  screenTheme: ScreenThemeId | null | undefined,
): ChatBackground {
  const picked = pickedFor(choice, conversationId);
  if (picked.id !== 'follow') return picked;
  return screenTheme && getScreenTheme(screenTheme) ? fromTheme(screenTheme) : NONE;
}

/**
 * Apply `id` to one conversation, or to all of them.
 *
 * Applying to all must not disturb a background already set for a particular conversation -- that is the
 * clause's own wording, and it is why this keeps byConversation rather than clearing it.
 */
export function applyChoice(
  choice: BackgroundChoice,
  id: string,
  scope: 'conversation' | 'all',
  conversationId: string,
  url?: string,
): BackgroundChoice {
  const picked: PickedBackground = url ? { background: id, url } : { background: id };
  if (scope === 'all') return { all: picked, byConversation: { ...choice.byConversation } };
  return { all: choice.all, byConversation: { ...choice.byConversation, [conversationId]: picked } };
}
