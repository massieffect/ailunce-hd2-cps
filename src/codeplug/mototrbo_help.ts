// ── MOTOTRBO context help (1:1 with the OEM CPS) ────────────────────────────────
// The real Motorola CPS docks a context-help pane at the bottom of its window; the text for
// every field lives in `resources/help_en-us.xml` inside the CPS install (MOTOTRBO 2.9.0:
// ~1800 field topics keyed by the SAME field names Massi's tables use — RC_PRVCYSVCTP,
// ENHPRI_PKEY, …). To show that 1:1 help, Massi PARSES the user's own installed OEM XML at
// runtime (see main.ts `mototrbo:help`). This file contains ONLY the parser + path discovery —
// NO Motorola text — so the public repo redistributes none of Motorola's copyrighted help prose
// (same rule as never committing decompiled vendor source / CPS binaries). If the OEM CPS is not
// installed, the help dock simply shows a one-line "install the CPS for field help" note.

export interface MototrboHelpTopic {
  title: string;
  description: string;
  options?: Array<{ label: string; description: string }>;
  notes?: string[];
}
export type MototrboHelpMap = Record<string, MototrboHelpTopic>;

function unent(s: string): string {
  return (s || '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(+n));
}
function txt(s: string | undefined): string {
  return unent((s || '').replace(/\s+/g, ' ').trim());
}

/**
 * Parse the OEM `help_en-us.xml` into a {FIELDKEY: {title, description, options, notes}} map.
 * The file is well-structured but not strictly validatable XML (HTML entities, stray whitespace),
 * so this walks the top-level `<KEY>…</KEY>` blocks directly rather than using a strict parser.
 * Treat the input as untrusted data (it is a vendor file read from disk): parsing only, no eval.
 */
export function parseMototrboHelp(xml: string): MototrboHelpMap {
  const noComment = xml.replace(/<!--[\s\S]*?-->/, '');
  const root = noComment
    .replace(/^[\s\S]*?<matrix_olh>/, '')
    .replace(/<\/matrix_olh>[\s\S]*$/, '');
  const out: MototrboHelpMap = {};
  const re = /<([A-Z][A-Z0-9_]*)>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(root))) {
    const key = m[1];
    const open = `<${key}>`;
    const close = `</${key}>`;
    const ce = root.indexOf(close, m.index);
    if (ce < 0) continue;                       // malformed block → skip; lastIndex already advanced
    const inner = root.slice(m.index + open.length, ce);
    re.lastIndex = ce + close.length;           // jump past the whole block (skip its children)
    const title = txt((inner.match(/<title>([\s\S]*?)<\/title>/) || [])[1]);
    const descPart = inner.split(/<options>|<notes>/)[0];
    const description = txt((descPart.match(/<description>([\s\S]*?)<\/description>/) || [])[1]);
    const rec: MototrboHelpTopic = { title, description };
    const optBlock = (inner.match(/<options>([\s\S]*?)<\/options>/) || [])[1];
    if (optBlock) {
      const opts: Array<{ label: string; description: string }> = [];
      const or = /<([A-Z0-9_]+)>\s*<option>([\s\S]*?)<\/option>\s*<description>([\s\S]*?)<\/description>/g;
      let om: RegExpExecArray | null;
      while ((om = or.exec(optBlock))) opts.push({ label: txt(om[2]), description: txt(om[3]) });
      if (opts.length) rec.options = opts;
    }
    const notesBlock = (inner.match(/<notes>([\s\S]*?)<\/notes>/) || [])[1];
    if (notesBlock) {
      const notes: string[] = [];
      const nr = /<note>([\s\S]*?)<\/note>/g;
      let nm: RegExpExecArray | null;
      while ((nm = nr.exec(notesBlock))) notes.push(txt(nm[1]));
      if (notes.length) rec.notes = notes;
    }
    out[key] = rec;
  }
  return out;
}

/** Candidate on-disk locations of the OEM CPS help XML, most specific first. */
export function oemHelpCandidates(home: string): string[] {
  const rel = 'resources/help_en-us.xml';
  return [
    `${home}/.massi/mototrbo_help_en-us.xml`,   // a local copy of the user's own CPS help file (never shipped; Massi-only setups)
    `${home}/Desktop/Motorola/MOTOTRBO CPS/${rel}`,
    `${home}/Desktop/MOTOTRBO CPS/${rel}`,
    'C:/Program Files (x86)/Motorola/MOTOTRBO CPS/' + rel,
    'C:/Program Files/Motorola/MOTOTRBO CPS/' + rel,
    'C:/Program Files (x86)/Motorola Solutions/MOTOTRBO CPS/' + rel,
  ];
}
