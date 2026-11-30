import type { ModelNode, Sandtable } from "./project";

type Point = [number, number, number];
type Face = { points: Point[]; color: Point; id: number };
const radians = (v: number) => v * Math.PI / 180;
const bound = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const palette = { ground: [0.86, 0.89, 0.86], stone: [0.59, 0.70, 0.71], roof: [0.90, 0.93, 0.92], unknown: [0.72, 0.77, 0.79] } as const;

function extent(scene: Sandtable) {
  const aspect = bound(scene.width / scene.height, 0.2, 5);
  return {x: 2 * Math.min(1, aspect), z: 2 * Math.min(1, 1 / aspect)};
}
function heightOf(node: ModelNode, span: number) {
  return node.floors ? node.floors * 0.014 : bound(node.width * span * 1.6, 0.11, 0.28);
}

function lighten(color: Point, amount: number): Point {
  return color.map(channel => channel + (1 - channel) * amount) as Point;
}

function mesh(scene: Sandtable, selected: string, accent: Point) {
  const faces: Face[] = [];
  const highlightEdge = lighten(accent, 0.25), highlightRoof = lighten(accent, 0.46);
  const {x:spanX, z:spanZ} = extent(scene);
  const ground = (x: number, z: number): Point => [(x - 0.5) * spanX, 0, (z - 0.5) * spanZ];
  const board = [ground(-0.04,-0.04),ground(1.04,-0.04),ground(1.04,1.04),ground(-0.04,1.04)];
  faces.push({points: board, color: [...palette.ground], id: 0});
  for (let side=0; side<4; side++) {
    const a=board[side], b=board[(side+1)%4];
    faces.push({points:[a,b,[b[0],-0.014,b[2]],[a[0],-0.014,a[2]]],color:[0.64,0.70,0.67],id:0});
  }
  scene.nodes.forEach((node, index) => {
    const base = ground(node.x, node.z);
    const angle = radians(node.angle);
    const corners = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([dx,dz]) => {
      const x=dx*node.width*spanX/2, z=dz*node.depth*spanZ/2;
      return [base[0]+x*Math.cos(angle)-z*Math.sin(angle), 0, base[2]+x*Math.sin(angle)+z*Math.cos(angle)] as Point;
    });
    const height=heightOf(node,spanX);
    const at = (corner: number, y: number, scale=1): Point => [base[0]+(corners[corner][0]-base[0])*scale,y,base[2]+(corners[corner][2]-base[2])*scale];
    const active = node.key===selected;
    const color = active ? accent : node.verified ? palette.stone : palette.unknown;
    const id=index+1;
    faces.push({points:corners.map((_,i)=>at(i,0.0007,active?1.17:1.06)),color:active?highlightEdge:[0.75,0.80,0.77],id});
    for (let side=0;side<4;side++) {
      const next=(side+1)%4;
      const shade=[0.78,0.9,0.96,0.84][side];
      faces.push({points:[at(side,0),at(next,0),at(next,height),at(side,height)],color:color.map(c=>c*shade) as Point,id});
      const floors=node.floors || 1, step=Math.ceil(floors/48);
      for (let floor=step;floor<floors;floor+=step) {
        const y=height*floor/floors, lip=Math.min(0.003,height/floors/4);
        faces.push({points:[at(side,y,1.003),at(next,y,1.003),at(next,y+lip,1.003),at(side,y+lip,1.003)],color:color.map(c=>c*shade*0.72) as Point,id});
      }
      // An outline separates overlapping roofs when the source image has no facade details.
      faces.push({points:[at(side,height),at(next,height),at(next,height,0.92),at(side,height,0.92)],color:active?highlightEdge:[0.77,0.82,0.82],id});
    }
    faces.push({points:corners.map((_,i)=>at(i,height,0.92)),color:active ? highlightRoof : [...palette.roof],id});
  });
  return faces;
}

export function createSandtableViewer(canvas: HTMLCanvasElement, onPick: (node: ModelNode) => void) {
  const gl=canvas.getContext('webgl',{antialias:true,alpha:false,preserveDrawingBuffer:false});
  const ctx=gl ? null : canvas.getContext('2d');
  if (!gl && !ctx) throw new Error('此设备无法绘制三维沙盘');
  let program: WebGLProgram | null=null, buffer: WebGLBuffer | null=null;
  if (gl) {
    program=gl.createProgram()!;
    for (const [stage, source] of [
      [gl.VERTEX_SHADER, 'attribute vec3 p;attribute vec3 c;varying vec3 tint;void main(){gl_Position=vec4(p,1.);tint=c;}'],
      [gl.FRAGMENT_SHADER, 'precision mediump float;varying vec3 tint;void main(){gl_FragColor=vec4(tint,1.);}']
    ] as const) {
      const shader=gl.createShader(stage)!;
      gl.shaderSource(shader,source);gl.compileShader(shader);gl.attachShader(program,shader);gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error('三维绘图程序未能加载');
    gl.useProgram(program);buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    for (const [name,offset] of [['p',0],['c',12]] as const) {
      const loc=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,3,gl.FLOAT,false,24,offset);
    }
    gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
  }
  const names=document.createElement('div');
  names.setAttribute('aria-hidden','true');
  names.style.cssText='position:absolute;inset:0;pointer-events:none;overflow:hidden;color:var(--estate-model-label-active)';
  canvas.insertAdjacentElement('afterend',names);
  let nameplates: {target:ModelNode; element:HTMLSpanElement}[]=[];
  let scene: Sandtable | null=null, faces: Face[]=[], selected='', yaw=-0.20, pitch=0.52, zoom=1, px=0, py=0;
  let fit=1, centerX=0, centerY=0;
  let frame=0, dragged=false, lastDistance=0;
  const pointers=new Map<number,{x:number; y:number}>();
  // The PC and App hosts supply sRGB theme tokens. Read the resolved label color for both canvas renderers.
  function accentColor(): Point {
    const value = getComputedStyle(names).color;
    const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(value);
    return rgb ? [Number(rgb[1]) / 255, Number(rgb[2]) / 255, Number(rgb[3]) / 255] : [...palette.stone];
  }
  function cameraPoint([x,y,z]:Point): Point {
    const right=x*Math.cos(yaw)+z*Math.sin(yaw);
    const near=z*Math.cos(yaw)-x*Math.sin(yaw);
    const up=(y-0.14)*Math.cos(pitch)-near*Math.sin(pitch);
    const depth=near*Math.cos(pitch)+(y-0.14)*Math.sin(pitch);
    const perspective=3.6/Math.max(1.45,3.6-depth);
    const ratio=canvas.width/canvas.height;
    return [right*perspective/Math.max(1,ratio),up*perspective*Math.min(1,ratio),-depth/6];
  }
  function projection(point:Point): Point {
    const [x,y,z]=cameraPoint(point);
    return [(x-centerX)*fit*zoom+px,(y-centerY)*fit*zoom+py,z];
  }
  function fitScene() {
    if (!scene || !faces.length) return;
    const span=extent(scene);
    const anchors=faces[0].points.concat(scene.nodes.map(n=>[(n.x-.5)*span.x,heightOf(n,span.x),(n.z-.5)*span.z] as Point));
    const points=anchors.map(cameraPoint);
    const xs=points.map(p=>p[0]), ys=points.map(p=>p[1]);
    const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
    fit=Math.min(1.83/Math.max(.01,x1-x0),1.70/Math.max(.01,y1-y0));
    centerX=(x0+x1)/2;centerY=(y0+y1)/2;
  }
  function render(pick=false) {
    const ratio=Math.min(window.devicePixelRatio || 1,2);
    const w=Math.max(1,Math.round(canvas.clientWidth*ratio)),h=Math.max(1,Math.round(canvas.clientHeight*ratio));
    if(canvas.width!==w || canvas.height!==h){canvas.width=w;canvas.height=h;}
    fitScene();
    const projected=faces.map(face=>({...face,points:face.points.map(projection)}));
    if(gl && program){
      gl.viewport(0,0,w,h);
      if(pick) gl.disable(gl.DITHER); else gl.enable(gl.DITHER);
      gl.clearColor(pick?0:0.94,pick?0:0.95,pick?0:0.92,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      const data=new Float32Array(projected.length*36);
      let pos=0;
      for(const face of projected){
        const color=pick ? [(face.id&255)/255,(face.id>>8)/255,0] : face.color;
        for(const i of [0,1,2,0,2,3]){data.set(face.points[i],pos);data.set(color,pos+3);pos+=6;}
      }
      gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);gl.drawArrays(gl.TRIANGLES,0,data.length/6);
    } else if(ctx){
      ctx.fillStyle=pick?'#000':'#f0f2eb';ctx.fillRect(0,0,w,h);
      const distance=(points:Point[])=>points.reduce((sum,p)=>sum+p[2],0);
      projected.sort((a,b)=>distance(b.points)-distance(a.points));
      for(const face of projected){
        ctx.beginPath();
        face.points.forEach(([x,y],i)=>{const u=(x+1)*w/2,v=(1-y)*h/2;if(!i)ctx.moveTo(u,v);else ctx.lineTo(u,v);});
        ctx.closePath();ctx.fillStyle=pick?'rgb('+(face.id&255)+','+(face.id>>8)+',0)':'rgb('+face.color.map(c=>Math.round(c*255)).join(',')+')';ctx.fill();
      }
    }
    if(!pick && scene) {
      const span=extent(scene);
      for(const {target,element} of nameplates) {
        const [x,y]=projection([(target.x-.5)*span.x,heightOf(target,span.x),(target.z-.5)*span.z]);
        element.style.left=((x+1)*50)+'%';element.style.top=((1-y)*50)+'%';
      }
    }
  }
  function refresh(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;render();});}
  function down(e:PointerEvent){if(pointers.size===0)dragged=false;else dragged=true;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});canvas.setPointerCapture?.(e.pointerId);lastDistance=0;}
  function move(e:PointerEvent){
    const before=pointers.get(e.pointerId);if(!before)return;
    const dx=e.clientX-before.x,dy=e.clientY-before.y;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===2){const [a,b]=[...pointers.values()];const d=Math.hypot(a.x-b.x,a.y-b.y);if(lastDistance)zoom=bound(zoom*d/lastDistance,0.45,4);lastDistance=d;}
    else if(dx || dy){dragged=true;if(e.buttons===2 || e.shiftKey){px+=2*dx/canvas.clientWidth;py-=2*dy/canvas.clientHeight;}else{yaw+=dx*0.012;pitch=bound(pitch+dy*0.008,0.12,1.56);}}
    refresh();
  }
  function up(e:PointerEvent){
    if(!pointers.has(e.pointerId))return;
    pointers.delete(e.pointerId);lastDistance=0;
    if(!dragged && scene && e.type==='pointerup'){render(true);const rect=canvas.getBoundingClientRect();
      const u=bound(Math.floor((e.clientX-rect.left)*canvas.width/rect.width),0,canvas.width-1);
      const v=bound(Math.floor((e.clientY-rect.top)*canvas.height/rect.height),0,canvas.height-1);
      const bytes=new Uint8Array(4);
      if(gl)gl.readPixels(u,canvas.height-1-v,1,1,gl.RGBA,gl.UNSIGNED_BYTE,bytes);else if(ctx)bytes.set(ctx.getImageData(u,v,1,1).data);
      const node=scene.nodes[(bytes[0]+(bytes[1]<<8))-1];if(node)onPick(node);refresh();}
  }
  function wheel(e:WheelEvent){e.preventDefault();zoom=bound(zoom*Math.exp(-e.deltaY*0.0015),0.45,4);refresh();}
  const menu=(e:Event)=>e.preventDefault();
  canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointermove',move);canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',up);
  canvas.addEventListener('wheel',wheel,{passive:false});canvas.addEventListener('contextmenu',menu);
  const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(refresh);observer?.observe(canvas);
  const themeObserver = new MutationObserver(() => {
    if (scene && selected) { faces = mesh(scene, selected, accentColor()); refresh(); }
  });
  themeObserver.observe(document.documentElement, {attributes: true, attributeFilter: ['class', 'data-preset', 'style']});
  return {
    update(value:Sandtable,key=''){
      scene=value;selected=key;faces=mesh(value,selected,accentColor());names.replaceChildren();
      nameplates=value.nodes.filter(n=>n.verified || n.key===key).map(target=>{
        const element=document.createElement('span');
        element.textContent=target.buildingCode || '待核位置';
        element.style.cssText='position:absolute;transform:translate(-50%,-115%);white-space:nowrap;font:600 12px/1.4 system-ui;padding:2px 7px;border-radius:4px;border:1px solid var(--estate-model-label-border);color:var(--estate-model-label-text);background:var(--estate-model-label-bg)';
        if(target.key===key){element.style.background='var(--estate-model-label-active)';element.style.borderColor='var(--estate-model-label-active)';element.style.color='var(--estate-model-label-on-active)';element.style.zIndex='1';}
        names.appendChild(element);return {target,element};
      });
      refresh();
    },
    camera(action:string){if(action==='俯视'){pitch=1.56;}else if(action==='左转'){yaw-=0.25;}else if(action==='右转'){yaw+=0.25;}else if(action==='放大'){zoom=bound(zoom*1.2,0.45,4);}else if(action==='缩小'){zoom=bound(zoom/1.2,0.45,4);}else{yaw=-0.20;pitch=0.52;zoom=1;px=0;py=0;}refresh();},
    destroy(){names.remove();observer?.disconnect();themeObserver.disconnect();cancelAnimationFrame(frame);canvas.removeEventListener('pointerdown',down);canvas.removeEventListener('pointermove',move);canvas.removeEventListener('pointerup',up);canvas.removeEventListener('pointercancel',up);canvas.removeEventListener('wheel',wheel);canvas.removeEventListener('contextmenu',menu);if(gl){gl.deleteBuffer(buffer);gl.deleteProgram(program);}}
  };
}
