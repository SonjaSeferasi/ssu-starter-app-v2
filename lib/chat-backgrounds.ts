// SRS-216.5 (#1660, task #1677): the backgrounds the application provides.
//
// A shipped background is a name, not a file -- the same shape as the GIF library in SRS-201.11 -- so this
// branch needs no storage, no upload context and no signed link. Those arrive with the uploaded image in
// task #1678, and until then the choice lives on the device.
//
// Each preset carries the two colours the clause's last line depends on: `base`, the darkest or lightest
// part of what the messages sit on, and `ink`, the colour of the text that is drawn directly on it -- the
// day divider and the time under a message. A message's own text sits on an opaque bubble and keeps the
// contrast it always had; what a background can ruin is everything around the bubbles.
//
// __tests__/chat-backgrounds.test.ts computes the ratios rather than trusting this comment.

export type ChatBackground = {
  id: string;
  name: string;
  /** What CSS paints behind the messages. */
  css: string;
  /** The flattest colour of that paint, for contrast arithmetic. */
  base: string;
  /** The colour of text drawn on the chip below. */
  ink: string;
  /**
   * What a time or a status is drawn on.
   *
   * Measured first, and this is why it exists: with the text straight on the paint, Night forest gave 11:1
   * against its darkest stop and 3.03:1 against its lightest. A gradient has no single contrast, so the
   * meta text gets an opaque chip of its own and the ratio becomes something this file can promise.
   */
  chip: string;
};

export const DEFAULT_BACKGROUND = 'mint';

export const CHAT_BACKGROUNDS: ChatBackground[] = [
  { id: 'mint', name: 'Campus mint', base: '#dcefe4', chip: '#ffffff', ink: '#17352a',
    css: 'linear-gradient(145deg, #eef8f1 0%, #dcefe4 45%, #e9f3ec 100%)' },
  { id: 'sand', name: 'Sandstone', base: '#e6d3bd', chip: '#fffaf3', ink: '#3b2a17',
    css: 'linear-gradient(145deg, #f7efe4 0%, #e6d3bd 100%)' },
  { id: 'forest', name: 'Night forest', base: '#1b3a2b', chip: '#143024', ink: '#e8f5ec',
    css: 'linear-gradient(150deg, #1b3a2b 0%, #2d6b4a 55%, #3f8158 100%)' },
  { id: 'dusk', name: 'Dusk', base: '#b8a0c9', chip: '#fdf6fb', ink: '#2a1b36',
    css: 'linear-gradient(160deg, #f6d6c8 0%, #b8a0c9 100%)' },
  { id: 'sky', name: 'Overcast', base: '#cfe6f5', chip: '#ffffff', ink: '#13303f',
    css: 'linear-gradient(170deg, #eef5fa 0%, #cfe6f5 100%)' },
  { id: 'aurora', name: 'Aurora', base: '#15291f', chip: '#102219', ink: '#dff5e9',
    css: 'linear-gradient(150deg, #15291f 0%, #2c6b5a 60%, #4f9a6e 100%)' },
];

export function backgroundById(id: string | null | undefined): ChatBackground {
  return CHAT_BACKGROUNDS.find((background) => background.id === id)
    ?? CHAT_BACKGROUNDS.find((background) => background.id === DEFAULT_BACKGROUND)!;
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

export const BACKGROUND_STORE = 'socialu-chat-backgrounds';

export type BackgroundChoice = {
  /** Applied to every conversation that has no choice of its own. */
  all?: string;
  /** Conversation id to background id. */
  byConversation: Record<string, string>;
};

export const NO_CHOICE: BackgroundChoice = { byConversation: {} };

export function readChoice(storage: Pick<Storage, 'getItem'> | null | undefined): BackgroundChoice {
  try {
    const raw = storage?.getItem(BACKGROUND_STORE);
    if (!raw) return NO_CHOICE;
    const parsed = JSON.parse(raw) as BackgroundChoice;
    return {
      all: typeof parsed?.all === 'string' ? parsed.all : undefined,
      byConversation: parsed?.byConversation && typeof parsed.byConversation === 'object' ? parsed.byConversation : {},
    };
  } catch {
    // A student's own storage can hold anything, including what another tab half-wrote.
    return NO_CHOICE;
  }
}

export function writeChoice(storage: Pick<Storage, 'setItem'> | null | undefined, choice: BackgroundChoice): void {
  try {
    storage?.setItem(BACKGROUND_STORE, JSON.stringify(choice));
  } catch {
    // Private browsing and a full quota both throw. A background is not worth an error message.
  }
}

/** The background in use for one conversation: its own choice, else the one applied to all, else the default. */
export function chosenFor(choice: BackgroundChoice, conversationId: string): ChatBackground {
  return backgroundById(choice.byConversation[conversationId] ?? choice.all ?? DEFAULT_BACKGROUND);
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
): BackgroundChoice {
  if (scope === 'all') return { all: id, byConversation: { ...choice.byConversation } };
  return { all: choice.all, byConversation: { ...choice.byConversation, [conversationId]: id } };
}
