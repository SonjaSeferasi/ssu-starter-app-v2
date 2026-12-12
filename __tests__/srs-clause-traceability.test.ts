import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The approved SRS and the code must agree about which LP clauses exist.
//
// Everything this guards went wrong at least once on 11 December 2026: SRS-201.21 reached the requirement
// text in a feature commit that updated neither the coverage index nor the revision log; three clauses lived
// on their cards and in code while appearing in no document at all; and the UR-201 coverage row claimed one
// clause fewer than the document held. Each was found by hand. This finds them.
//
// It does not check that a clause is implemented -- only that a number used in the code is a number the
// approved document defines, and that the coverage index agrees with the clauses underneath it.

const ROOT = process.cwd().replace(/\\/g, '/');
const SRS = readFileSync(`${ROOT}/documentation/SocialU_SRS_Editable.md`, 'utf8');

/** SRS-215's six absorbed numbers: cited in code as history, deliberately not clauses. */
const ABSORBED = ['215.3', '215.6', '215.9', '215.14', '215.16', '215.17'];

// The range ends at 216 because UR-216 is the last LP requirement in the document. Widen it when the next
// one is folded in -- this test is why a new requirement cannot quietly arrive uncovered, and it only
// works if it can see the clause numbers.
const CLAUSE_HEADING = /^#{3,6} SRS-(2(?:0\d|1[0-6])\.\d+), LP — /gm;

function clauseIds(): string[] {
  return [...SRS.matchAll(CLAUSE_HEADING)].map((m) => m[1]);
}

const ids = clauseIds();
const idSet = new Set(ids);

function highest(ur: string): number {
  return Math.max(...ids.filter((id) => id.startsWith(`${ur}.`)).map((id) => Number(id.split('.')[1])));
}

/** Every LP clause number mentioned anywhere in the code or tests. */
function citedInCode(): Set<string> {
  const exts = ['.ts', '.tsx', '.sql', '.css'];
  const out = new Set<string>();
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      if (entry === 'node_modules' || entry === '.next') continue;
      const full = `${dir}/${entry}`;
      if (statSync(full).isDirectory()) walk(full);
      else if (exts.some((ext) => entry.endsWith(ext))) {
        for (const m of readFileSync(full, 'utf8').matchAll(/SRS-(2(?:0\d|1[0-6])\.\d+)(?![0-9.])/g)) out.add(m[1]);
      }
    }
  };
  for (const dir of ['app', 'lib', 'components', 'supabase', '__tests__']) walk(`${ROOT}/${dir}`);
  return out;
}

describe('the SRS defines every LP clause the code claims', () => {
  it('has no clause number twice', () => {
    expect(ids.length).toBe(idSet.size);
  });

  it('defines every clause cited in the repository, bar the six absorbed numbers', () => {
    const unexplained = [...citedInCode()].filter((id) => !idSet.has(id) && !ABSORBED.includes(id)).sort();
    // A number here means code cites a clause the approved document does not define: either the clause needs
    // folding in, or the citation is wrong.
    expect(unexplained).toEqual([]);
  });

  it('does not define the absorbed numbers as clauses, and says why they are missing', () => {
    for (const id of ABSORBED) {
      expect(idSet.has(id)).toBe(false);
      expect(SRS).toContain(`SRS-${id}`); // named in UR-215's note on the gaps
    }
  });

  it('leaves no accidental gap in any other LP requirement', () => {
    const urs = [...new Set(ids.map((id) => id.split('.')[0]))];
    for (const ur of urs) {
      const nums = ids.filter((id) => id.startsWith(`${ur}.`)).map((id) => Number(id.split('.')[1]));
      const gaps: number[] = [];
      for (let n = 1; n <= Math.max(...nums); n += 1) if (!nums.includes(n)) gaps.push(n);
      expect(gaps, `UR-${ur} has unexplained gaps`).toEqual(
        ur === '215' ? ABSORBED.map((id) => Number(id.split('.')[1])).sort((a, b) => a - b) : [],
      );
    }
  });
});

describe('Appendix E agrees with the clauses underneath it', () => {
  // The same "### Loens Paul (LP)" heading appears in the NFR section, so scope this to the appendix.
  const lp = SRS.split('## Appendix E.')[1].split('### Loens Paul (LP)')[1].split('\n### ')[0];
  const rows = new Map(
    [...lp.matchAll(/^\| (UR-2\d\d) \| SRS-\d{3}\.1 through SRS-(\d{3}\.\d+)/gm)].map((m) => [m[1], m[2]]),
  );

  it('has one row per LP requirement', () => {
    const urs = [...new Set(ids.map((id) => id.split('.')[0]))].map((ur) => `UR-${ur}`).sort();
    expect([...rows.keys()].sort()).toEqual(urs);
  });

  it.each([
    '200', '201', '202', '203', '204', '205', '206', '207', '208', '209', '210', '211', '212', '213', '214',
  ])('the UR-%s row stops where its clauses do', (ur) => {
    expect(rows.get(`UR-${ur}`)).toBe(`${ur}.${highest(ur)}`);
  });

  it('the UR-215 row names the nominal range, because six numbers inside it were absorbed', () => {
    expect(rows.get('UR-215')).toBe('215.18');
    expect(highest('215')).toBe(18);
    expect(ids.filter((id) => id.startsWith('215.')).length).toBe(12);
  });
});

describe('the fold-in is recorded, not silent', () => {
  it('Appendix C carries an entry for it', () => {
    expect(SRS).toContain('| LP Chat, 11 December 2026 (addenda folded in) |');
  });

  it('the functional-area guide lists the area the two new requirements live in', () => {
    expect(SRS).toContain('| Presence and Voice in Chat | LP | UR-214 to UR-215 | [See section](#area-214) |');
    for (const anchor of ['area-214', 'ur-214', 'ur-215']) {
      expect(SRS).toContain(`<a id="${anchor}"></a>`);
    }
  });

  it('the addenda say they were folded in rather than still proposing it', () => {
    for (const name of ['srs-ur-214-addendum', 'srs-ur-215-addendum', 'srs-ur-201-211-212-addendum']) {
      const text = readFileSync(`${ROOT}/documentation/${name}.md`, 'utf8');
      expect(text).toContain('**Status: FOLDED IN on 11 December 2026.**');
      // The old status line is kept, quoted, so the sequence stays legible.
      expect(text).toMatch(/^> \*\*Status: PROPOSED\./m);
    }
  });
});
