import { createElement, type ReactNode } from 'react';
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import { GameCardView } from '../components/game-room/game-card';
import {gameCards,availableGameCards} from '../lib/game-room-cards';
import {renderToStaticMarkup} from 'react-dom/server';

// SRS-629.2: the Game Room presents exactly the two games SocialU offers.
describe('SRS-629.2: the two Game Room games',()=>{
 it('lists DormSpace 3D and World Explorer with the agreed copy and destinations',()=>{
  expect(gameCards.map(card=>[card.name,card.action,card.href])).toEqual([
   ['DormSpace 3D','Enter DormSpace','/game-room/dormspace'],
   ['World Explorer','Explore the World','/world-explorer'],
  ]);
  expect(gameCards[0].description).toBe('Create your own campus corner. Decorate your room and explore DormSpace.');
  expect(gameCards[1].description).toBe('Travel through country adventures, discover landmarks, and fill your passport.');
 });
 it('never offers a game SocialU does not have',()=>{
  expect(JSON.stringify(gameCards)).not.toMatch(/Jumpyland|Wordle|Quiz Clash|Study Sprint|Puzzle Quest/);
 });
 it('offers DormSpace only when the account includes them',()=>{
  const names=(activities?:{code:string;included:boolean}[])=>availableGameCards(activities).map(card=>card.name);
  expect(names(undefined)).toEqual(['World Explorer']);
  expect(names([])).toEqual(['World Explorer']);
  expect(names([{code:'game1',included:true},{code:'dormspace',included:true},{code:'wordle',included:true}])).toEqual(['DormSpace 3D','World Explorer']);
  expect(names([{code:'game1',included:false},{code:'dormspace',included:true}])).toEqual(['DormSpace 3D','World Explorer']);
 });
 it('renders a card with its image, heading, description and one action',()=>{
  const html=renderToStaticMarkup(createElement(GameCardView,{card:gameCards[1]}));
  expect(html).toContain('<h3');expect(html).toContain('World Explorer');
  expect(html).toContain('href="/world-explorer"');expect(html).toContain('Explore the World');
  expect(html).toContain('alt=""');
  expect(html.match(/<a /g)).toHaveLength(1);
 });
});
