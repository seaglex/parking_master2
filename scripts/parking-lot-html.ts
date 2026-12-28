import type { Area, Box, SceneConfig } from './parking-lot.ts';
import { layoutAllSlots, slotCorners } from './parking-lot.ts';

const WIDTH = 1200;
const HEIGHT = 900;
const MARGIN = 48;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character] ?? character);
}

export function generateParkingHtml(scene: SceneConfig, title = 'Parking lot schematic'): string {
  const xs = scene.areas.flatMap((area) => [area.box[0], area.box[2]]);
  const ys = scene.areas.flatMap((area) => [area.box[1], area.box[3]]);
  xs.push(scene.player_start[0]);
  ys.push(scene.player_start[1]);
  const minX = Math.min(...xs) - 1;
  const maxX = Math.max(...xs) + 1;
  const minY = Math.min(...ys) - 1;
  const maxY = Math.max(...ys) + 1;
  const scale = Math.min((WIDTH - 2 * MARGIN) / (maxX - minX), (HEIGHT - 2 * MARGIN) / (maxY - minY));
  const project = (x: number, y: number): [number, number] => [
    MARGIN + (x - minX) * scale,
    HEIGHT - MARGIN - (y - minY) * scale,
  ];
  const points = (vertices: [number, number][]): string => vertices.map(([x, y]) => project(x, y).join(',')).join(' ');
  const rect = (box: Box, className: string): string => {
    const [x, y] = project(box[0], box[3]);
    return `<rect class="${className}" x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${((box[2] - box[0]) * scale).toFixed(2)}" height="${((box[3] - box[1]) * scale).toFixed(2)}"/>`;
  };
  const label = (x: number, y: number, text: string, className = 'label'): string => {
    const [sx, sy] = project(x, y);
    return `<text class="${className}" x="${sx.toFixed(2)}" y="${sy.toFixed(2)}">${escapeHtml(text)}</text>`;
  };
  const colors: Record<Area['kind'], string> = {
    wall: '#64748b', curb: '#d6a85f', slot_perpendicular: '#38bdf8', slot_parallel: '#4ade80',
  };
  const svg: string[] = [];
  svg.push('<rect width="1200" height="900" fill="#f3f5f7"/>');
  for (let x = Math.ceil(minX); x <= Math.floor(maxX); x++) {
    const [sx] = project(x, minY);
    const [, y1] = project(x, minY);
    const [, y2] = project(x, maxY);
    svg.push(`<line class="grid" x1="${sx}" y1="${y1}" x2="${sx}" y2="${y2}"/>`);
  }
  for (let y = Math.ceil(minY); y <= Math.floor(maxY); y++) {
    const [x1, sy] = project(minX, y);
    const [x2] = project(maxX, y);
    svg.push(`<line class="grid" x1="${x1}" y1="${sy}" x2="${x2}" y2="${sy}"/>`);
  }
  for (const area of scene.areas) {
    svg.push(rect(area.box, `area ${area.kind}`));
    const [cx, cy] = [(area.box[0] + area.box[2]) / 2, (area.box[1] + area.box[3]) / 2];
    svg.push(label(cx, cy, area.name, 'area-label'));
  }
  const bands = layoutAllSlots(scene);
  for (const band of bands) {
    for (const slot of band.slots) {
      const className = slot.parkedCar ? 'slot parked' : 'slot';
      svg.push(`<polygon class="${className}" points="${points(slotCorners(slot))}"/>`);
      svg.push(label(slot.center[0], slot.center[1], slot.parkedCar ? `car ${slot.index}` : `${slot.index}`, 'slot-label'));
    }
  }
  const [px, py, heading] = scene.player_start;
  const player = { area: 'player', index: 0, center: [px, py] as [number, number], heading, length: 4.63, width: 1.83 };
  svg.push(`<polygon class="player" points="${points(slotCorners(player))}"/>`);
  svg.push(label(px, py, 'PLAYER', 'player-label'));

  const legend = (Object.keys(colors) as Area['kind'][]).map((kind) =>
    `<span><i style="background:${colors[kind]}"></i>${kind}</span>`).join('');
  const slotCount = bands.reduce((sum, band) => sum + band.slots.length, 0);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
body{margin:0;background:#e5e7eb;color:#1f2937;font:14px/1.5 system-ui,sans-serif}main{max-width:1240px;margin:24px auto;padding:0 20px}h1{font-size:22px;margin:0 0 4px}.meta{color:#64748b;margin-bottom:16px}.canvas{background:white;border:1px solid #d1d5db;border-radius:10px;overflow:hidden}svg{display:block;width:100%;height:auto}.grid{stroke:#d7dde3;stroke-width:.6}.area{stroke-width:2;vector-effect:non-scaling-stroke}.wall{fill:#64748b66;stroke:#475569}.curb{fill:#d6a85f88;stroke:#a16207}.slot_perpendicular{fill:#38bdf833;stroke:#0284c7}.slot_parallel{fill:#4ade8033;stroke:#16a34a}.slot{fill:#ffffff22;stroke:#0f172a;stroke-width:1.2;vector-effect:non-scaling-stroke}.slot.parked{fill:#334155aa}.player{fill:#ef444488;stroke:#b91c1c;stroke-width:2}.label,.area-label,.slot-label,.player-label{text-anchor:middle;dominant-baseline:middle;pointer-events:none}.area-label{font-size:11px;fill:#334155}.slot-label{font-size:13px;font-weight:600;fill:#0f172a}.player-label{font-size:10px;font-weight:700;fill:#7f1d1d}.legend{display:flex;gap:18px;flex-wrap:wrap;margin-top:14px;color:#475569}.legend span{display:flex;align-items:center;gap:6px}.legend i{width:14px;height:14px;border-radius:3px;display:inline-block}</style>
</head>
<body><main>
<h1>${escapeHtml(title)}</h1>
<div class="meta">${scene.areas.length} areas · ${slotCount} slots · metres · +x right / +y up</div>
<div class="canvas"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900" role="img" aria-label="${escapeHtml(title)}">
${svg.join('\n')}
</svg></div>
<div class="legend">${legend}<span><i style="background:#ef4444"></i>player_start</span></div>
</main></body></html>`;
}
