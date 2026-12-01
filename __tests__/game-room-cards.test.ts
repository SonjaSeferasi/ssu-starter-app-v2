import { createElement, type ReactNode } from 'react';
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import { WorldExplorerCard } from '../components/game-room/game-card';

const { renderToStaticMarkup } = createRequire(import.meta.url)('react-dom/server') as {
  renderToStaticMarkup(node: ReactNode): string;
};

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) =>
    createElement('a', { href, ...rest }, children),
}));

describe('SRS-629.2: Feature World Explorer', () => {
  it('renders the artwork, accessible heading, description and one game launch link', () => {
    const html = renderToStaticMarkup(createElement(WorldExplorerCard));

    expect(html).toContain('aria-labelledby="world-explorer-title"');
    expect(html).toContain('<h2 id="world-explorer-title">World Explorer</h2>');
    expect(html).toContain('collect stamps in your passport');
    expect(html).toContain('src="/game-room/world-explorer-card.jpg"');
    expect(html).toContain('alt=""');
    expect(html).toContain('href="/world-explorer"');
    expect(html).toContain('Explore the World');
    expect(html.match(/<a /g)).toHaveLength(1);
  });
});
