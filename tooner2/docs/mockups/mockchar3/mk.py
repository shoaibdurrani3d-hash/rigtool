import json
N='/tmp/claude-0/s/484530735844/scratchpad/night/'
D=json.dumps({'f':json.load(open(N+'flat.json')),'d':{k:v for k,v in json.load(open(N+'dexflat.json')).items() if k!='look'}}).replace('</','<\\/')
b=lambda i,t,s,x:f'<div class="b" id="bd{i}"><h1>{i}. {t} <small>{s}</small></h1>{x}</div>'
h='<!doctype html><meta charset=utf-8><style>'+open('css.css').read()+'</style>'
h+=b(1,'The new character path','head and body are two separate systems','<div class="row" id="p1" style="margin:20px 0"></div><div class="card"><table id="t1"></table></div>')
h+=b(2,'Face Creator: choose the style first','then only that style\u2019s settings open','<div class="row" id="s2" style="margin:20px 0"></div><div class="row" id="w2"></div>')
h+=b(3,'Body Creator','one front drawing, real bones, no head','<div class="row" id="b3" style="margin:20px 0"></div><h2>The same creator in each style: its own shapes and its own sliders</h2><div class="row" id="r3"></div>')
h+=b(4,'3D Motion editor gives the views','the bones move, the drawing is not redrawn','<div class="row" id="m4" style="margin-top:20px"></div>')
h+=b(5,'Joining parts, shading and free gradient','everything here is off until you turn it on','<h2 style="margin-top:18px">Six ways to join two parts: the same arm, bent the same amount</h2><div class="row" id="j5" style="margin-bottom:18px"></div><div class="row" id="g5"></div>')
h+='<script>const DATA='+D+'</script><script>'+open('lib.js').read()+'</script><script>'+open('page.js').read()+'</script>'
open('m.html','w').write(h)
