// node build.cjs -> ../character-builder.html (one file, no libraries)
const fs=require('fs'),d=__dirname+'/';
// the hands are the app's own (src/core/bodyMaker/hands.ts), made into data-hands.js here
fs.writeFileSync(d+'data-hands.js','// made by build.cjs from src/core/bodyMaker/hands.ts: change it there\n'+require('esbuild').buildSync({entryPoints:[d+'../../../../src/core/bodyMaker/hands.ts'],bundle:true,write:false,format:'iife',globalName:'HNEW',minifyWhitespace:true,charset:'utf8'}).outputFiles[0].text);
const r=n=>fs.readFileSync(d+n,'utf8');fs.writeFileSync(d+'../character-builder.html',r('index.html').replace('/*CSS*/',()=>r('style.css')).replace('/*JS*/',()=>['core.js','data-face.js','data-body.js','data-hands.js','views.js','turn2.js','sheets.js','draw.js','blend.js','export.js','app.js','ui-blend.js','ui-view.js','ui-sheet.js','prof.js','boot.js'].map(r).join('\n')));console.log('built',fs.statSync(d+'../character-builder.html').size);
