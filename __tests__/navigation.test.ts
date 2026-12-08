import { createElement } from 'react';
import { createRequire } from 'node:module';
import type { ReactNode } from 'react';
// Keep this server-render smoke test independent of optional react-dom type packages.
const { renderToStaticMarkup } = createRequire(import.meta.url)('react-dom/server') as { renderToStaticMarkup(node: ReactNode): string };
import { describe, expect, it, vi } from 'vitest';
import { SocialNavigation, NavigationFrame } from '../components/navigation/social-navigation';
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
import { SectionContent } from '../components/navigation/section-page';
import { isCurrentDestination, isStandalonePage } from '../lib/navigation';

describe('UR-600 navigation', () => {
  it('provides an enabled header search form and a mobile search link', () => {
    const html = renderToStaticMarkup(createElement(NavigationFrame, { pathname: '/', children: null }));
    expect(html).toContain('action="/search"');
    expect(html).toContain('name="q"');
    expect(html).toContain('type="submit"');
    expect(html).toContain('aria-label="Search your campus"');
    expect(html).not.toContain("Search isn&#x27;t built yet");
    expect(html.match(/<input\b[^>]*type="search"[^>]*>/)?.[0]).not.toContain('disabled');
  });
  it('renders five live, clickable destinations, Invitations between Game Room and Events', () => {
    const html = renderToStaticMarkup(createElement(SocialNavigation, { pathname: '/game-room' }));
    const destinations = html.match(/<ul\b[^>]*>[\s\S]*?<\/ul>/)?.[0] ?? '';
    const links = [...destinations.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)]
      .map(([, href, body]) => ({ href, text: body.replace(/<[^>]+>/g, '') }));
    expect(links.map((l) => l.href)).toEqual(['/', '/messages', '/game-room', '/events/invitations', '/events']);
    expect(links[3].text).toContain('Invitations');
    expect(links[0].text).toBe('Campus Feed');
  });

  it('provides the SRS-604 creation choices using the existing workflows', () => {
    const html = renderToStaticMarkup(createElement(SocialNavigation, { pathname: '/profile' }));
    expect(html).toContain('aria-haspopup="dialog"');
    const dialog = html.match(/<dialog\b[^>]*>[\s\S]*?<\/dialog>/)?.[0] ?? '';
    expect(dialog).toContain('href="/#create-text-post"');
    expect(dialog).toContain('href="/#create-photo-post"');
    expect(dialog).toContain('href="/events/create"');
    expect(dialog).toContain('Cancel');
    expect(dialog).not.toMatch(/<dialog\b[^>]*\sopen(?:[\s=>])/);
  });

  it('tags teammates\' already-working features as "Soon" without disabling them', () => {
    const html = renderToStaticMarkup(createElement(SocialNavigation, { pathname: '/game-room' }));
    for (const href of ['/messages', '/game-room', '/events']) {
      const tag = html.match(new RegExp(`<a\\b[^>]*href="${href}"[^>]*>([\\s\\S]*?)<\\/a>`))?.[1] ?? '';
      expect(tag.replace(/<[^>]+>/g, ' ')).toMatch(/\bSoon\b/);
    }
  });

  it('links Invitations, between Game Room and Events, to the Invitations page', () => {
    const html = renderToStaticMarkup(createElement(SocialNavigation, { pathname: '/game-room' }));
    expect(html).toMatch(/<a\b[^>]*href="\/events\/invitations"[^>]*>[\s\S]*?Invitations[\s\S]*?<\/a>/);
    const destinations = html.match(/<ul\b[^>]*>[\s\S]*?<\/ul>/)?.[0] ?? '';
    expect(destinations).not.toContain('aria-disabled="true"');
    expect(html).not.toContain('Study Hub');
    expect(html).not.toMatch(/<a\b[^>]*href="#"/);
  });

  it('selects Invitations, not Events, on the Invitations page; Events stays selected on its other pages', () => {
    const selected = (pathname: string) => renderToStaticMarkup(createElement(SocialNavigation, { pathname }))
      .match(/<a\b[^>]*aria-current="page"[^>]*>/g) ?? [];
    expect(selected('/events/invitations')).toHaveLength(1);
    expect(selected('/events/invitations')[0]).toContain('href="/events/invitations"');
    for (const pathname of ['/events', '/events/create', '/events/42']) {
      expect(selected(pathname)).toHaveLength(1);
      expect(selected(pathname)[0]).toContain('href="/events"');
    }
  });

  // Snipe is a group-chat game, so it never appears as a navbar destination.
  it.each(['side', 'bottom'] as const)('has no Snipe destination with %s placement', (position) => {
    const html = renderToStaticMarkup(createElement(NavigationFrame, { pathname: '/', position, children: null }));
    const nav = html.match(/<nav\b[^>]*aria-label="Main navigation"[^>]*>[\s\S]*?<\/nav>/)?.[0] ?? '';
    expect(nav).not.toBe('');
    expect(nav).not.toMatch(/snip/i);
    expect(nav).toContain('Invitations');
  });

  it.each(['/', '/messages', '/game-room', '/events', '/messages/conversation-123'])
    ('selects exactly one sidebar item on %s', (pathname) => {
      const html = renderToStaticMarkup(createElement(SocialNavigation, { pathname }));
      expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    });

  it('moves selection from Campus Feed to Events and Trending without matching similar route names', () => {
    expect(isCurrentDestination('/events', '/')).toBe(false);
    expect(isCurrentDestination('/events', '/events')).toBe(true);
    expect(isCurrentDestination('/events-other', '/events')).toBe(false);
    expect(isCurrentDestination('/profile-other', '/profile')).toBe(false);
  });

  it('highlights the header profile link only on /profile', () => {
    function profileLinkTag(pathname: string) {
      const html = renderToStaticMarkup(createElement(NavigationFrame, { pathname, children: null }));
      return html.match(/<a\b[^>]*aria-label="Your profile"[^>]*>/)?.[0] ?? '';
    }
    expect(profileLinkTag('/profile')).toContain('aria-current="page"');
    expect(profileLinkTag('/')).not.toContain('aria-current="page"');
  });

  it.each(['/login', '/register', '/game-1', '/game-1/levels/1', '/wordle', '/wordle/results', '/game-room/game-1/pause', '/game-room/wordle'])
    ('excludes shared navigation on %s', (pathname) => {
      expect(isStandalonePage(pathname)).toBe(true);
    });

  it('keeps Events and Trending selected on the create-event page', () => {
    expect(isCurrentDestination('/events/create', '/events')).toBe(true);
  });

  it('links the Events and Trending page to event creation', () => {
    const html = renderToStaticMarkup(createElement(SectionContent, { title: 'Events and Trending', description: '', pending: '', action: { href: '/events/create', label: 'Create an event' } }));
    expect(html).toContain('href="/events/create"');
    expect(html).toContain('Create an event');
  });

  it.each(['/', '/game-room', '/profile', '/messages', '/events'])
    ('allows shared navigation on %s', (pathname) => {
      expect(isStandalonePage(pathname)).toBe(false);
    });
});
