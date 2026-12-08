import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import * as ts from 'typescript';

// Issue #1177 (SRS-622.1): a World Explorer level had no "Back to Game Room"
// control. The pause, result and failure dialogs only led back to the map.
const run=readFileSync('components/world-explorer/country-run.tsx','utf8');
// Read the enclosing JSX fragment, including nested reward/error fragments.
// Stopping at the first </> truncates the completion dialog before its buttons.
const dialogFor=(marker:string,source=run)=>{
 const file=ts.createSourceFile('country-run.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 let dialog:ts.JsxFragment|undefined;
 const visit=(node:ts.Node)=>{
  if(ts.isJsxFragment(node)&&node.getText(file).includes(marker)){
   if(!dialog||node.getWidth(file)<dialog.getWidth(file))dialog=node;
  }
  ts.forEachChild(node,visit);
 };
 visit(file);
 if(!dialog)throw new Error('Dialog not found: '+marker);
 return dialog.getText(file);
};

describe('Issue #1177: Back to Game Room is available from a World Explorer level',()=>{
 it('offers Back to Game Room in the pause dialog, next to the existing controls',()=>{
  const paused=dialogFor('Adventure paused');
  for(const label of ['Continue adventure','Settings','Restart level','Return to world map','Back to Game Room'])expect(paused,label).toContain(label);
 });
 it('offers Back to Game Room on the result and failure dialogs',()=>{
  expect(dialogFor('PASSPORT STAMP EARNED')).toContain('Back to Game Room');
  expect(dialogFor("'The world could not open'")).toContain('Back to Game Room');
 });
 it('detects a missing result button even when the failure dialog still has one',()=>{
  const button='<button className={styles.quietButton} onClick={()=>requestExit(\'game-room\')}>Back to Game Room</button>';
  expect(dialogFor('PASSPORT STAMP EARNED')).toContain(button);
  // Remove only the result button in this in-memory fixture; the failure
  // dialog follows it and must not accidentally satisfy the result check.
  const marker=run.indexOf('PASSPORT STAMP EARNED'),position=run.indexOf(button,marker);
  const missingResultButton=run.slice(0,position)+run.slice(position+button.length);
  expect(dialogFor('PASSPORT STAMP EARNED',missingResultButton)).not.toContain('Back to Game Room');
  expect(dialogFor("'The world could not open'",missingResultButton)).toContain('Back to Game Room');
 });
 it('opens the Game Room route itself, not the world map',()=>{
  expect(run).toContain("router.push('/game-room')");
  expect(run).toContain("import {useRouter} from 'next/navigation';");
 });
});
