// Page: sliders -> 3D base model -> front preview while dragging -> one click: 5 views as SVG.
const $=q=>document.querySelector(q); let P=Object.fromEntries(COMIC.sliders.map(s=>[s[0],s[4]])), det="Smooth", views=null, timer=0;
const model=(d)=>buildComic(P,d||det);
function preview(){ const M=model(det==="Smooth"?"Medium":det), v=viewSvg(M,+$("#ang").value,{S:3}); $("#pv").innerHTML=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${v.w} ${v.h}">${v.svg}</svg>`; $("#info").textContent=`${COMIC.name} · ${det} · ${(M.T.length/3).toLocaleString()} triangles`; }
function make(){ $("#go").disabled=true; $("#go").textContent="Drawing 5 views..."; setTimeout(()=>{ const M=model(); views=VIEWS.map(a=>({a,...viewSvg(M,a,{S:4})})); $("#sheet").innerHTML=views.map(v=>`<figure><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${v.w} ${v.h}">${v.svg}</svg><figcaption>${v.a}°</figcaption></figure>`).join(""); $("#go").disabled=false; $("#go").textContent="Make 5 views"; $("#save").disabled=$("#save1").disabled=false; },30); }
const dl=(name,text)=>{ const a=document.createElement("a"); a.href=URL.createObjectURL(new Blob([text],{type:"image/svg+xml"})); a.download=name; a.click(); };
$("#sl").innerHTML=COMIC.sliders.map(([k,n,a,b,d])=>`<label><span>${n}</span><input type="range" data-k="${k}" min="${a}" max="${b}" step=".01" value="${d}"><output>${d.toFixed(2)}</output></label>`).join("");
document.querySelectorAll("[data-k]").forEach(e=>e.oninput=()=>{ P[e.dataset.k]=+e.value; e.nextElementSibling.textContent=(+e.value).toFixed(2); preview(); });
$("#det").innerHTML=Object.keys(DETAIL).map(d=>`<button data-d="${d}" class="${d===det?"on":""}">${d}</button>`).join(""); document.querySelectorAll("[data-d]").forEach(b=>b.onclick=()=>{ det=b.dataset.d; document.querySelectorAll("[data-d]").forEach(x=>x.classList.toggle("on",x===b)); preview(); });
$("#ang").oninput=()=>{ $("#angv").textContent=$("#ang").value+"°"; preview(); }; $("#go").onclick=make;
$("#save").onclick=()=>{ const M=model(); dl("character_5_views.svg",sheet(M,{S:4,zoom:2})); }; $("#save1").onclick=()=>views.forEach((v,i)=>setTimeout(()=>dl(`character_${String(v.a).padStart(3,"0")}.svg`,`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${v.w} ${v.h}" width="${v.w*3}" height="${v.h*3}">${v.svg}</svg>`),i*250));
$("#rnd").onclick=()=>{ for(const [k,n,a,b] of COMIC.sliders){ P[k]=a+Math.random()*(b-a); const e=document.querySelector(`[data-k="${k}"]`); e.value=P[k]; e.nextElementSibling.textContent=P[k].toFixed(2); } preview(); };
preview(); window.__b3={P,make,get views(){return views;}};
