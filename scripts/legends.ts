export {};
// One-time extraction from UDO's Super 6 manual 1.4, page 18 (Desktop drawing).
// The screen print sits between the keyboard caption and the first moving part.
const input = Bun.argv[2] ?? 'research/UDO-Super-6-Manual.pdf';
const result = Bun.spawnSync(['pdftocairo','-f','18','-l','18','-svg',input,'-'],{maxBuffer: 10_000_000});
if (result.exitCode) throw new Error(result.stderr.toString());
const svg = result.stdout.toString();
const start = svg.indexOf('<path fill="none" stroke-width="0.094"', svg.indexOf('y="340.071562"'));
const end = svg.indexOf('<path fill="none" stroke-width="0.117"', svg.indexOf('y="473.522384"'));
const print = svg.slice(start, end);
const used = new Set([...print.matchAll(/href="#([^"]+)"/g)].map(m => m[1]));
const glyphs = [...svg.matchAll(/<g id="(glyph-[^"]+)">[\s\S]+?<\/g>/g)].filter(m=>used.has(m[1])).map(m=>m[0]);
if (start < 0 || end <= start || glyphs.length !== 128 || print.split('stroke-width="0.352"').length !== 13)
  throw new Error('Unexpected manual or pdftocairo version. Check the Desktop artwork boundaries.');
const paths = print.replaceAll('rgb(11.372375%, 11.372375%, 10.588074%)','currentColor')
  .replaceAll('fill="rgb(100%, 100%, 100%)"','fill="inherit"')
  .replace(/(<path fill="none" stroke-width="0.352"[^>]+)stroke="currentColor"/g, '$1stroke="#df562e"')
  .replace(/ (?:stroke-linecap="butt"|stroke-linejoin="miter"|stroke-miterlimit="10"|fill-rule="nonzero"|(?:stroke|fill)-opacity="1")/g,'');
const art = `<defs>${glyphs.join('')}<g id="legends" transform="translate(-1800 -2686) scale(7.127)">${paths}</g></defs>`;
await Bun.write('public/desktop-print.svg', art.replace(/\d+\.\d{4,}/g, s => String(+Number(s).toFixed(4))).replaceAll('\n',''));
console.log('Extracted Desktop legends and',glyphs.length,'glyphs.');
