import {bundledPatches, catalog} from './catalog.ts';
import {Library, type Bundled} from '../src/library.ts';
import {printedLegends} from './print.ts';
import {stage, startPanel, setup} from '../src/panel.ts';
import {mkdir} from 'node:fs/promises';
import {resolve, join} from 'node:path';
const root = resolve(import.meta.dir, '..');
await mkdir(join(root, 'dist'), {recursive: true});
const result = await Bun.build({entrypoints: [join(root, 'src/app.ts')], outdir: join(root, 'dist'), target: 'browser', format: 'iife', minify: true});
if (!result.success) throw new Error(result.logs.join('\n'));

const publicBuild=Bun.argv.includes('--public');
const library = new Library();
const resultSet = await library.add(publicBuild ? bundledPatches() : await catalog());
if (resultSet.errors.length) throw new Error(resultSet.errors.join('\n'));
const files: Bundled[] = library.entries.map(({pack,path,init,example,patch})=>({
  pack, path, init, example, data:Buffer.from(patch.bytes).toString('base64'),
}));
const diagram = Bun.file(join(root, 'public/desktop-init.png'));
const image = !publicBuild && library.init && await diagram.exists()
  ? 'data:image/png;base64,' + Buffer.from(await diagram.arrayBuffer()).toString('base64') : '';
const favicon = await Bun.file(join(root, 'public/favicon.svg')).text();
const css = await Bun.file(join(root, 'public/style.css')).text();
const js = await Bun.file(join(root, 'dist/app.js')).text();
let template = await Bun.file(join(root, 'public/index.html')).text();
// Keep the first frame independent of the bundled and saved libraries.
template=new HTMLRewriter()
  .on('#diagram',{element(el){if(!image) el.remove();}})
  .on('#main',{element(el){
    el.setAttribute('class','workbench');
    el.setAttribute('data-initial','rest');
    el.setInnerContent(stage(setup,{...startPanel(),resting:true}),{html:true});
  }})
  .on('.toolbar',{element(el){el.setAttribute('aria-busy','true');el.setAttribute('inert','');}})
  .on('#title',{element(el){el.setInnerContent('');}})
  .on('#routes',{element(el){el.removeAttribute('hidden');}})
  .on('[data-mode="panel"]',{element(el){el.setAttribute('aria-pressed','true');}})
  .transform(template);
const localPrint=Bun.file(join(root,'public/desktop-print.svg'));
const print=publicBuild || !await localPrint.exists() ? printedLegends() : await localPrint.text();
const html = template.replace('<!-- desktop-print -->', () => print).replace('<link rel="stylesheet" href="style.css">', () => `<style>${css}</style>`)
  .replace('favicon.svg', () => 'data:image/svg+xml,' + encodeURIComponent(favicon))
  .replace('desktop-init.png', () => image)
  .replace('<script type="module" src="app.js"></script>', () => `<script type="application/json" id="patch-data">${JSON.stringify(files).replaceAll('<','\\u003c')}</script><script>${js.replaceAll('</script','<\\/script')}</script>`);
await Bun.write(join(root, 'dist/index.html'), html);
console.log(`Built dist/index.html with ${resultSet.added} distinct patches from ${library.packs.length} sources.`);
