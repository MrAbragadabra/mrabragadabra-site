(() => {
  'use strict';
  const TELEGRAM_URL = '';
  const telegram = document.getElementById('telegram');
  if (/^https:\/\/t\.me\/[A-Za-z0-9_]+$/.test(TELEGRAM_URL)) {
    telegram.href = TELEGRAM_URL;
    telegram.target = '_blank';
    telegram.rel = 'noopener noreferrer';
    telegram.removeAttribute('aria-disabled');
    telegram.removeAttribute('title');
  }
  const canvas = document.getElementById('scene');
  const toggle = document.querySelector('.motion');
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = media.matches, frame = 0, last = 0, time = 0;
  let renderer = null;
  const pointer = [0, 0], smooth = [0, 0];
  function syncMotion() {
    document.documentElement.classList.toggle('paused', paused);
    toggle.setAttribute('aria-pressed', String(paused));
    const label = paused ? 'Возобновить анимацию' : 'Приостановить анимацию';
    toggle.setAttribute('aria-label', label);
    toggle.title = label;
    if (!paused) start(); else { stop(); draw(); }
  }
  function stop() { if (frame) cancelAnimationFrame(frame); frame = 0; last = 0; }
  function start() { if (!frame && !paused && !document.hidden && renderer) frame = requestAnimationFrame(tick); }
  function draw() { if (renderer && !document.hidden) renderer.render(time, smooth); }
  function tick(now) {
    frame = 0;
    if (paused || document.hidden || !renderer) return;
    const dt = last ? Math.min((now - last) / 1000, .05) : 0;
    last = now; time += dt;
    for (let i = 0; i < 2; i++) smooth[i] += (pointer[i] - smooth[i]) * (1 - Math.exp(-dt * 3));
    draw(); start();
  }
  toggle.addEventListener('click', () => { paused = !paused; syncMotion(); });
  media.addEventListener?.('change', e => { paused = e.matches; syncMotion(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else { draw(); start(); } });
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { pointer[0] = 2 * e.clientX / innerWidth - 1; pointer[1] = 1 - 2 * e.clientY / innerHeight; } }, { passive: true });
  addEventListener('blur', () => { pointer[0] = pointer[1] = 0; });
  addEventListener('resize', () => { if (renderer) { renderer.resize(); draw(); } }, { passive: true });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); stop(); renderer = null; document.documentElement.classList.remove('webgl-ready'); });
  canvas.addEventListener('webglcontextrestored', init);
  function init() {
    try { renderer = createRenderer(canvas); if (renderer) { renderer.resize(); draw(); document.documentElement.classList.add('webgl-ready'); } }
    catch (error) { renderer = null; document.documentElement.classList.remove('webgl-ready'); console.warn('WebGL недоступен:', error.message); }
    syncMotion();
  }
  function createRenderer(canvas) {
    const gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: false, powerPreference: 'low-power' });
    if (!gl) return null;
    const vertex = `
      attribute vec3 aPosition;
      attribute vec3 aNormal;
      attribute float aEdge;
      uniform vec3 uRotation;
      uniform vec3 uOffset;
      uniform float uScale;
      uniform float uAspect;
      varying vec3 vNormal;
      varying vec3 vPosition;
      varying float vEdge;
      vec3 rotate(vec3 p) {
        float c=cos(uRotation.x),s=sin(uRotation.x);p.yz=mat2(c,s,-s,c)*p.yz;
        c=cos(uRotation.y);s=sin(uRotation.y);p.xz=mat2(c,-s,s,c)*p.xz;
        c=cos(uRotation.z);s=sin(uRotation.z);p.xy=mat2(c,s,-s,c)*p.xy;
        return p;
      }
      void main(){
        vec3 p=rotate(aPosition)*uScale+uOffset;
        vNormal=rotate(aNormal);vPosition=p;vEdge=aEdge;
        float perspective=1.0-p.z*.14;
        gl_Position=vec4(p.x/uAspect,p.y,-p.z*.33,perspective);
      }`;
    const fragment = `
      precision mediump float;
      varying vec3 vNormal;
      varying vec3 vPosition;
      varying float vEdge;
      float band(float x,float center,float width){float t=(x-center)/width;return exp(-t*t);}
      void main(){
        vec3 n=normalize(vNormal);vec3 view=normalize(vec3(-vPosition.xy*.14,3.8-vPosition.z));
        if(dot(n,view)<0.0)n=-n;
        vec3 r=reflect(-view,n);
        float fresnel=pow(1.0-max(dot(n,view),0.0),3.0);
        float studio=band(r.x+r.y*.38,.44,.105)*smoothstep(-.8,.0,r.z);
        float soft=band(r.x-r.y*.6,-.64,.25)*.37;
        float strip=band(r.y+r.x*.19,.73,.047)*.75;
        float dark=band(r.y,-.32,.42)*.045;
        float green=band(r.x+r.y*.57,-.16,.105)*smoothstep(-.9,.35,r.z);
        float rim=pow(1.0-abs(dot(n,view)),5.0);
        vec3 color=vec3(.012,.017,.017)+dark+vec3(.72,.80,.79)*(studio*.93+soft+strip);
        color+=vec3(.005,.62,.41)*(green*.85+vEdge*.27+rim*.18);
        color+=vec3(.39,.66,.58)*fresnel*.14;
        color+=vec3(.08,.14,.12)*max(dot(n,normalize(vec3(-.6,.9,.4))),0.0)*.32;
        color=clamp(color,0.0,1.0);
        gl_FragColor=vec4(color,1.0);
      }`;
    function shader(type, code) {
      const s=gl.createShader(type);gl.shaderSource(s,code);gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){const log=gl.getShaderInfoLog(s);gl.deleteShader(s);throw new Error(log);}
      return s;
    }
    const vs=shader(gl.VERTEX_SHADER,vertex),fs=shader(gl.FRAGMENT_SHADER,fragment),program=gl.createProgram();
    gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);gl.deleteShader(vs);gl.deleteShader(fs);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const position=gl.getAttribLocation(program,'aPosition'),normal=gl.getAttribLocation(program,'aNormal'),edge=gl.getAttribLocation(program,'aEdge');
    const rotation=gl.getUniformLocation(program,'uRotation'),offset=gl.getUniformLocation(program,'uOffset'),scale=gl.getUniformLocation(program,'uScale'),aspect=gl.getUniformLocation(program,'uAspect');
    const add=(a,b)=>a.map((v,i)=>v+b[i]),mul=(a,b)=>a.map(v=>v*b),sub=(a,b)=>a.map((v,i)=>v-b[i]);
    const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    const unit=a=>mul(a,1/(Math.hypot(...a)||1));
    const TAU=Math.PI*2;
    function mesh(phase) {
      const segments=180;
      const section=[[-.95,-.22],[-1,-.12],[-1,.12],[-.95,.22],[.95,.22],[1,.12],[1,-.12],[.95,-.22]];
      function point(t,j) {
        const [u,v]=section[j%section.length];
        const a=1.02,b=.65;
        const c=[a*Math.cos(t),b*Math.sin(t),.13*Math.sin(2*t+phase)];
        const tangent=unit([-a*Math.sin(t),b*Math.cos(t),.26*Math.cos(2*t+phase)]);
        const radial=unit(cross(tangent,[0,0,1]));
        const binormal=unit(cross(radial,tangent));
        const twist=.70*Math.sin(t+phase)+.36;
        const width=add(mul(radial,Math.cos(twist)),mul(binormal,Math.sin(twist)));
        const depth=add(mul(radial,-Math.sin(twist)),mul(binormal,Math.cos(twist)));
        return add(c,add(mul(width,u*.23),mul(depth,v*.135)));
      }
      const verts=[];
      for(let j=0;j<section.length;j++) {
        const j2=(j+1)%section.length;
        const isEdge=j===3||j===7?0:1;
        function vertexAt(i,k){
          const t=i/segments*TAU,p=point(t,k);
          const along=sub(point(t+.002,k),point(t-.002,k));
          const across=sub(point(t,j2),point(t,j));
          const n=unit(cross(along,across));
          verts.push(...p,...n,isEdge);
        }
        for(let i=0;i<segments;i++) {
          vertexAt(i,j);vertexAt(i+1,j);vertexAt(i+1,j2);
          vertexAt(i,j);vertexAt(i+1,j2);vertexAt(i,j2);
        }
      }
      const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(verts),gl.STATIC_DRAW);
      return { buffer,count:verts.length/7 };
    }
    const rings=[mesh(.3),mesh(2.2)];
    gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.clearColor(0,0,0,0);
    let ratio=1,mobile=false;
    function resize(){
      const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
      const dpr=Math.min(devicePixelRatio||1,1.65,Math.sqrt(3000000/(w*h)));
      canvas.width=Math.max(1,Math.round(w*dpr));canvas.height=Math.max(1,Math.round(h*dpr));ratio=w/h;mobile=w<=700;
      gl.viewport(0,0,canvas.width,canvas.height);gl.uniform1f(aspect,ratio);
    }
    function render(t,pointer){
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      const s=mobile?Math.min(.53,ratio*.89):Math.min(.91,ratio*.55);
      for(let i=0;i<rings.length;i++){
        const ring=rings[i],phase=i*2.6;
        const x=mobile?ratio*.32:ratio*.62+i*ratio*.13;
        const y=mobile?.58-i*.34:.42-i*.74;
        gl.uniform3f(rotation,.65+Math.sin(t*.30+phase)*.24+pointer[1]*.11,-.26+Math.sin(t*.23+phase)*.23+pointer[0]*.15,.62+Math.sin(t*.18+phase)*.20);
        gl.uniform3f(offset,x+Math.sin(t*.25+phase)*.055+pointer[0]*.035,y+Math.sin(t*.27+phase)*.065+pointer[1]*.035,i*.09);
        gl.uniform1f(scale,s*(i===0?1:1.04));
        gl.bindBuffer(gl.ARRAY_BUFFER,ring.buffer);
        gl.enableVertexAttribArray(position);gl.vertexAttribPointer(position,3,gl.FLOAT,false,28,0);
        gl.enableVertexAttribArray(normal);gl.vertexAttribPointer(normal,3,gl.FLOAT,false,28,12);
        gl.enableVertexAttribArray(edge);gl.vertexAttribPointer(edge,1,gl.FLOAT,false,28,24);
        gl.drawArrays(gl.TRIANGLES,0,ring.count);
      }
    }
    return {resize,render};
  }
  init();
})();
