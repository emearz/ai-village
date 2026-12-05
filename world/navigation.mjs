// Walkable street graph. Building footprints are excluded from every route.
export const blocks = [[82,35,278,151],[482,35,678,151],[82,282,278,391],[482,282,678,391],[340,440,420,488]];
export function walkable([x,y]) { return x>=20&&x<=740&&y>=20&&y<=540&&!blocks.some(([l,t,r,b])=>x>l-10&&x<r+10&&y>t-10&&y<b+10); }
export function route(start, end) {
 const step=10, key=([x,y])=>`${x},${y}`, snap=p=>p.map(v=>Math.round(v/step)*step);
 let goal=snap(end); const nodes=[];
 for(let y=20;y<=540;y+=step)for(let x=20;x<=740;x+=step)if(walkable([x,y]))nodes.push([x,y]);
 if(!walkable(goal))goal=nodes.reduce((a,b)=>Math.hypot(b[0]-end[0],b[1]-end[1])<Math.hypot(a[0]-end[0],a[1]-end[1])?b:a);
 let origin=snap(start);if(!walkable(origin))return [];
 const queue=[origin],seen=new Map([[key(origin),null]]);let found=false;
 for(let i=0;i<queue.length;i++){const p=queue[i];if(key(p)===key(goal)){found=true;break;}for(const [dx,dy] of [[step,0],[-step,0],[0,step],[0,-step]]){const n=[p[0]+dx,p[1]+dy],k=key(n);if(walkable(n)&&!seen.has(k)){seen.set(k,p);queue.push(n);}}}
 if(!found)return [];const path=[];for(let p=goal;p;p=seen.get(key(p)))path.push(p);return path.reverse();
}
