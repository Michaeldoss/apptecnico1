import type { MapArea, ServicePoint } from './service-location';

export type DirectoryWindow = { area: MapArea; zoom: number };

// Distances here are screen pixels in the same Web Mercator projection as the map tiles.
function worldPixel([lat, lng]: ServicePoint, zoom: number) {
  const scale = 256 * 2 ** zoom;
  const sine = Math.sin(Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI / 180);
  return { x: (lng + 180) / 360 * scale, y: (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * scale };
}

export function groupMapBubbles<T extends {point:ServicePoint}>(rows:T[], zoom:number) {
  type Group = {x:number; y:number; point:ServicePoint; members:T[]};
  const groups:Group[] = [];
  const cells = new Map<string,Group[]>();
  // Match the footprint of the visible name or count, including its pointer.
  const width = 126, height = 43;
  for (const row of rows) {
    const {x,y} = worldPixel(row.point,zoom);
    const col = Math.floor(x / width), line = Math.floor(y / height);
    let nearest:Group | undefined;
    let best = Infinity;
    for (let c=col-1; c<=col+1; c++) {
      for (let l=line-1; l<=line+1; l++) {
        for (const group of cells.get(c+','+l) ?? []) {
          const dx = Math.abs(group.x-x)/width, dy = Math.abs(group.y-y)/height;
          const distance = dx*dx+dy*dy;
          if (dx < 1 && dy < 1 && distance < best) { nearest=group; best=distance; }
        }
      }
    }
    if (nearest) nearest.members.push(row);
    else {
      const group = {x,y,point:row.point,members:[row]};
      groups.push(group);
      const key = col+','+line;
      const cell = cells.get(key);
      if (cell) cell.push(group);
      else cells.set(key,[group]);
    }
  }
  return groups;
}
