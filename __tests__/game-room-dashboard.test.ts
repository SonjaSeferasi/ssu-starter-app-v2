import {createElement} from 'react';
import {createRequire} from 'node:module';
import type {ReactNode} from 'react';
const {renderToStaticMarkup}=createRequire(import.meta.url)('react-dom/server') as {renderToStaticMarkup(node:ReactNode):string};
import {describe,expect,it,vi} from 'vitest';

vi.mock('next/link',()=>({default:({href,children,...rest}:{href:string;children:ReactNode})=>createElement('a',{href,...rest},children)}));
vi.mock('../components/navigation/social-shell',()=>({useNavigationSession:()=>'signed-in'}));
import {GameRoomContent} from '../components/game-room/game-room';

// SRS-629.1 and SRS-629.2: the Game Room dashboard, rendered with the design
// sample data the /dev/game-room route uses.
describe('SRS-629.1: Game Room dashboard',()=>{
 const html=renderToStaticMarkup(createElement(GameRoomContent,{preview:true}));
 const text=html.replace(/<[^>]+>/g,' ');
 it('opens with the welcome banner',()=>{
  expect(html).toMatch(/<h1[^>]*>Game Room<\/h1>/);
  expect(text).toContain('Play, explore, and make your campus adventure your own.');
 });
 it('shows game launchers before the avatar and streak areas',()=>{
  const avatar=html.indexOf('id="avatar-title"'),games=html.indexOf('id="game-launchers"'),streak=html.indexOf('id="participation-title"');
  expect(games).toBeGreaterThan(-1);expect(avatar).toBeGreaterThan(games);expect(streak).toBeGreaterThan(avatar);
 });
 it('lists exactly the two games, each with one action',()=>{
  const order=['World Explorer','DormSpace 3D'].map(name=>html.indexOf(`>${name}</h3>`));
  expect(order.every(position=>position>-1)).toBe(true);expect([...order].sort((a,b)=>a-b)).toEqual(order);
  expect(html.match(/<article/g)).toHaveLength(2);
  for(const [action,href] of [['Enter DormSpace','/game-room/dormspace'],['Explore the World','/world-explorer']])expect(html).toContain(`href="${href}"`),expect(text).toContain(action);
 });
 it('keeps the five avatar categories and automatic saving explanation',()=>{
  for(const tab of ['Hair','Face','Skin','Body','Outfit'])expect(text).toContain(tab);
  expect(text).toContain('Outfit and default-face choices save automatically.');
 });
 it('shows nothing SocialU does not have',()=>{
  expect(text).not.toMatch(/Jumpyland|Wordle|Quiz Clash|Study Sprint|Puzzle Quest|\bXP\b|Lv\.|Weekly Leaderboard|Friends Online/);
 });
});
