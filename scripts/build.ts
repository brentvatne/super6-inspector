import {catalog} from './catalog.ts';
import {Library, sourceOf, titleOf, unpack, type Bundled} from '../src/library.ts';
import {printedLegends} from './print.ts';
import {routeLabels, stage, startPanel, setup} from '../src/panel.ts';
import {mkdir} from 'node:fs/promises';
import {resolve, join} from 'node:path';
const root = resolve(import.meta.dir, '..');
await mkdir(join(root, 'dist'), {recursive: true});
const result = await Bun.build({entrypoints: [join(root, 'src/app.ts')], outdir: join(root, 'dist'), target: 'browser', format: 'iife', minify: true});
if (!result.success) throw new Error(result.logs.join('\n'));

const files: Bundled[] = [];
const publicBuild=Bun.argv.includes('--public');
for (const {read, ...source} of publicBuild ? [] : await catalog()) {
  files.push({...source, data: Buffer.from(await read()).toString('base64')});
}
const library = new Library();
const resultSet = await library.add(unpack(files));
if (resultSet.errors.length) throw new Error(resultSet.errors.join('\n'));
const diagram = Bun.file(join(root, 'public/desktop-init.png'));
const image = library.init ? 'data:image/png;base64,' + Buffer.from(await diagram.arrayBuffer()).toString('base64') : '';
const css = await Bun.file(join(root, 'public/style.css')).text();
const js = await Bun.file(join(root, 'dist/app.js')).text();
let template = await Bun.file(join(root, 'public/index.html')).text();
// Paint the actual first patch before the browser reaches the embedded library.
const initial=library.init ?? library.current;
if (initial) {
  const {patch}=initial;
  const panel={...startPanel(),manual:false};
  const route=routeLabels(patch,panel.route);
  template=new HTMLRewriter()
    .on('#title',{element(el){el.setInnerContent(titleOf(initial));}})
    .on('#source',{element(el){el.setInnerContent(sourceOf(initial));}})
    .on('[data-mode="panel"]',{element(el){el.setAttribute('aria-pressed','true');}})
    .on('#routes',{element(el){el.removeAttribute('hidden');}})
    .on('#route-toggle',{element(el){if (!patch.amounts.length) el.setAttribute('disabled','');}})
    .on('#route-count',{element(el){el.setInnerContent(route.count);}})
    .on('#route-name',{element(el){el.setInnerContent(route.name);}})
    .on('#main',{element(el){
      el.setAttribute('class','workbench');
      el.setAttribute('data-initial',initial.id);
      el.setInnerContent(stage(patch,panel),{html:true});
    }})
    .transform(template);
}
if(!initial) {
  template=new HTMLRewriter()
    .on('#main',{element(el){
      el.setAttribute('class','workbench');
      el.setAttribute('data-initial','setup');
      el.setInnerContent(stage(setup,startPanel()),{html:true});
    }})
    .on('.toolbar',{element(el){el.setAttribute('aria-busy','true');el.setAttribute('inert','');}})
    .on('#title',{element(el){el.setInnerContent('');}})
    .on('#routes',{element(el){el.removeAttribute('hidden');}})
    .on('[data-mode="panel"]',{element(el){el.setAttribute('aria-pressed','true');}})
    .transform(template);
}
const localPrint=Bun.file(join(root,'public/desktop-print.svg'));
const print=publicBuild || !await localPrint.exists() ? printedLegends() : await localPrint.text();
const html = template.replace('<!-- desktop-print -->', () => print).replace('<link rel="stylesheet" href="style.css">', () => `<style>${css}</style>`)
  .replace('desktop-init.png', () => image)
  .replace('<script type="module" src="app.js"></script>', () => `<script type="application/json" id="patch-data">${JSON.stringify(files).replaceAll('<','\\u003c')}</script><script>${js.replaceAll('</script','<\\/script')}</script>`);
await Bun.write(join(root, 'dist/index.html'), html);
console.log(`Built dist/index.html with ${resultSet.added} distinct patches from ${library.packs.length} sources.`);
