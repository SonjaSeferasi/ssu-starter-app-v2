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
  expect(text).toContain('Customize your avatar and track your participation streak.');
 });
 it('puts the World Explorer launcher before avatar customization and participation',()=>{
  const explorer=html.indexOf('id="world-explorer-title"'),avatar=html.indexOf('id="avatar-title"'),streak=html.indexOf('id="participation-title"');
  expect(explorer).toBeGreaterThan(-1);expect(avatar).toBeGreaterThan(explorer);expect(streak).toBeGreaterThan(avatar);
 });
 it('keeps the World Explorer and DormSpace launchers and omits Jumpyland',()=>{
  expect(html.match(/href="\/world-explorer"/g)).toHaveLength(1);
  expect(text).toContain('Explore the World');
  expect(html.match(/href="\/game-room\/dormspace"/g)).toHaveLength(1);
  expect(text).toContain('Enter DormSpace');
  expect(html).not.toMatch(/href="\/(game-1|wordle)"/);
 });
 it('keeps the five avatar categories and the explanation of how they save',()=>{
  for(const tab of ['Hair','Face','Skin','Body','Outfit'])expect(text).toContain(tab);
  expect(text).toContain('Outfit and default-face choices save automatically.');
 });
 it('shows nothing SocialU does not have',()=>{
  expect(text).not.toMatch(/Wordle|Quiz Clash|Study Sprint|Puzzle Quest|\bXP\b|Lv\.|Weekly Leaderboard|Friends Online/);
 });
});
