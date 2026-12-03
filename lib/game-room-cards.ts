// The games the Game Room presents (SRS-629.2). Only games SocialU really
// offers are listed; availability of DormSpace follows the
// account's activity list.
export type GameCard = {
  key: 'dormspace' | 'explorer';
  /** The account activity that must be included, or null when always offered. */
  activityCode: 'dormspace' | null;
  name: string;
  description: string;
  action: string;
  href: string;
  /** A real image of the game, or null to use the drawn artwork. */
  image: string | null;
  accent: 'dorm' | 'explorer';
};

export const gameCards: GameCard[] = [
  { key: 'dormspace', activityCode: 'dormspace', name: 'DormSpace 3D', description: 'Create your own campus corner. Decorate your room and explore DormSpace.',
    action: 'Enter DormSpace', href: '/game-room/dormspace', image: '/game-room/dormspace-twilight.webp', accent: 'dorm' },
  { key: 'explorer', activityCode: null, name: 'World Explorer', description: 'Travel through country adventures, discover landmarks, and fill your passport.',
    action: 'Explore the World', href: '/world-explorer', image: '/game-room/world-explorer-global.webp', accent: 'explorer' },
];

export function availableGameCards(activities: { code: string; included: boolean }[] | undefined): GameCard[] {
  const included = new Set((activities ?? []).filter(activity => activity.included).map(activity => activity.code));
  return gameCards.filter(card => card.activityCode === null || included.has(card.activityCode));
}
