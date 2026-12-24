// makes the demo scene in the running app: park at dusk + Max walking spot; returns nothing
module.exports = async (p, th="day") => {
  await p.goto("http://localhost:5200/");await p.waitForFunction(()=>window.__t2&&window.__t2.useApp.getState().modeReady,null,{timeout:60000});
  await p.keyboard.press("Escape");await p.selectOption(".quick-theme",th).catch(()=>{});await p.click('[data-quick="park"]');await p.waitForTimeout(1500);
  await p.evaluate(async()=>{const B=await import("/src/modes/baseChars.ts"),D=await B.loadBaseChar("max"),A=window.__t2.useApp,s=A.getState();const r=B.addBaseChar(s.doc.scene,D,760,1010);let sc=r.scene;const n=sc.nodes[r.id];sc={...sc,nodes:{...sc.nodes,[r.id]:{...n,name:"Max",t:{...n.t,sx:n.t.sx*0.85,sy:n.t.sy*0.85}}}};s.setScene(sc,"max");A.setState({selection:[]});window.__max=r.id;});
};
