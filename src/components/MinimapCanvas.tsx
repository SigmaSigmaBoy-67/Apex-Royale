import React, { useEffect, useRef } from 'react';
import { getRiverCenterX, getTerrainHeight, ROAD_OUTPOSTS, ROAD_SEGMENTS } from '../game/terrain';
import { HudSnapshot, ISLAND_HALF, ISLAND_SIZE, POIS } from '../game/types';

interface MinimapCanvasProps {
  hud: HudSnapshot;
  size: number;
  showLabels?: boolean;
}

let cachedIslandCanvas: HTMLCanvasElement | null = null;

function getIslandTerrainImage(): HTMLCanvasElement {
  if (cachedIslandCanvas) return cachedIslandCanvas;
  const res = 280;
  const c = document.createElement('canvas');
  c.width = res;
  c.height = res;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(res, res);

  for (let py = 0; py < res; py++) {
    for (let px = 0; px < res; px++) {
      const wx = (px / res) * ISLAND_SIZE - ISLAND_HALF;
      const wz = (py / res) * ISLAND_SIZE - ISLAND_HALF;
      const h = getTerrainHeight(wx, wz);
      const idx = (py * res + px) * 4;
      if (h < -0.1) {
        // Turquoise coastal shallows & Glasswater Lake transitioning to deep blue ocean
        const shallow = Math.max(0, Math.min(1, 1 + h / 5.5));
        img.data[idx] = Math.round(16 + shallow * 28);
        img.data[idx + 1] = Math.round(62 + shallow * 92);
        img.data[idx + 2] = Math.round(112 + shallow * 72);
      } else if (h < 1.8) {
        img.data[idx] = 204;
        img.data[idx + 1] = 188;
        img.data[idx + 2] = 148;
      } else {
        const elev = Math.min(1, h / 26);
        img.data[idx] = Math.round(74 + elev * 38);
        img.data[idx + 1] = Math.round(128 - elev * 16);
        img.data[idx + 2] = Math.round(62 + elev * 24);
      }
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Draw paved 900m highway ring & crosstown arterials
  ctx.strokeStyle = 'rgba(54, 60, 68, 0.92)';
  ctx.lineWidth = 2.0;
  for (const [ax, az, bx, bz] of ROAD_SEGMENTS) {
    ctx.beginPath();
    ctx.moveTo(((ax + ISLAND_HALF) / ISLAND_SIZE) * res, ((az + ISLAND_HALF) / ISLAND_SIZE) * res);
    ctx.lineTo(((bx + ISLAND_HALF) / ISLAND_SIZE) * res, ((bz + ISLAND_HALF) / ISLAND_SIZE) * res);
    ctx.stroke();
  }

  // Winding river contour
  ctx.strokeStyle = 'rgba(42, 136, 178, 0.62)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  for (let z = -ISLAND_HALF + 40; z <= ISLAND_HALF - 40; z += 14) {
    const rx = getRiverCenterX(z);
    const sx = ((rx + ISLAND_HALF) / ISLAND_SIZE) * res;
    const sy = ((z + ISLAND_HALF) / ISLAND_SIZE) * res;
    if (z === -ISLAND_HALF + 40) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  }
  ctx.stroke();

  // City footprints for all 8 Named POIs
  for (const poi of POIS) {
    const cx = ((poi.x + ISLAND_HALF) / ISLAND_SIZE) * res;
    const cy = ((poi.z + ISLAND_HALF) / ISLAND_SIZE) * res;
    const pr = (poi.radius / ISLAND_SIZE) * res * 0.78;
    const isGreenPoi = poi.id === 'pleasant_suburbs' || poi.id === 'paradise_pines' || poi.id === 'loot_lake';
    ctx.fillStyle = isGreenPoi ? 'rgba(92, 134, 72, 0.52)' : 'rgba(110, 118, 128, 0.74)';
    ctx.fillRect(cx - pr, cy - pr * 0.85, pr * 2, pr * 1.7);
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.42)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - pr, cy - pr * 0.85, pr * 2, pr * 1.7);
  }

  // 4 Roadside Outpost diamond markers
  for (const op of ROAD_OUTPOSTS) {
    const cx = ((op.x + ISLAND_HALF) / ISLAND_SIZE) * res;
    const cy = ((op.z + ISLAND_HALF) / ISLAND_SIZE) * res;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI * 0.25);
    ctx.fillStyle = '#fcd34d';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    ctx.fillRect(-2.5, -2.5, 5, 5);
    ctx.strokeRect(-2.5, -2.5, 5, 5);
    ctx.restore();
  }

  cachedIslandCanvas = c;
  return c;
}

export const MinimapCanvas: React.FC<MinimapCanvasProps> = ({ hud, size, showLabels = false }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const toMap = (wx: number, wz: number) => ({
      x: ((wx + ISLAND_HALF) / ISLAND_SIZE) * size,
      y: ((wz + ISLAND_HALF) / ISLAND_SIZE) * size,
    });
    const toScale = (meters: number) => (meters / ISLAND_SIZE) * size;

    ctx.clearRect(0, 0, size, size);

    // 1. Baked island terrain + 5 urban cities
    ctx.drawImage(getIslandTerrainImage(), 0, 0, size, size);

    // 2. Swirling magenta/purple Storm zone tint
    const sc = toMap(hud.storm.centerX, hud.storm.centerZ);
    const sr = toScale(hud.storm.currentRadius);
    ctx.save();
    ctx.fillStyle = 'rgba(126, 34, 206, 0.36)';
    ctx.beginPath();
    ctx.rect(0, 0, size, size);
    ctx.arc(sc.x, sc.y, Math.max(2, sr), 0, Math.PI * 2, true);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = '#d946ef';
    ctx.lineWidth = showLabels ? 2.2 : 1.6;
    ctx.beginPath();
    ctx.arc(sc.x, sc.y, Math.max(2, sr), 0, Math.PI * 2);
    ctx.stroke();

    // Next safe zone ring (clean dashed white)
    const nc = toMap(hud.storm.nextCenterX, hud.storm.nextCenterZ);
    const nr = toScale(hud.storm.nextRadius);
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.lineWidth = showLabels ? 2 : 1.3;
    ctx.beginPath();
    ctx.arc(nc.x, nc.y, Math.max(2, nr), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 3. Battle Bus Flight Route
    if (hud.busActive || hud.phase === 'battle_bus' || showLabels) {
      const bs = toMap(hud.busStart.x, hud.busStart.z);
      const be = toMap(hud.busEnd.x, hud.busEnd.z);
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.92)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bs.x, bs.y);
      ctx.lineTo(be.x, be.y);
      ctx.stroke();
      ctx.restore();

      if (hud.busActive) {
        const bp = toMap(hud.busPos.x, hud.busPos.z);
        ctx.fillStyle = '#facc15';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(bp.x, bp.y, showLabels ? 6 : 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // 4. Named POI markers & labels
    for (const poi of POIS) {
      const p = toMap(poi.x, poi.z);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3;
      if (showLabels) {
        ctx.font = 'italic 800 12px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeText(poi.name.toUpperCase(), p.x, p.y - 4);
        ctx.fillText(poi.name.toUpperCase(), p.x, p.y - 4);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 5. Nearby Gunfire & Supply markers
    for (const cue of hud.audioCues) {
      const cp = toMap(cue.x, cue.z);
      ctx.fillStyle = cue.type === 'gunfire' ? '#cf4b4b' : '#d4b878';
      ctx.beginPath();
      ctx.arc(cp.x, cp.y, showLabels ? 4.5 : 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // 6. Player directional arrow
    const pl = toMap(
      Math.max(-ISLAND_HALF, Math.min(ISLAND_HALF, hud.playerX)),
      Math.max(-ISLAND_HALF, Math.min(ISLAND_HALF, hud.playerZ)),
    );
    ctx.save();
    ctx.translate(pl.x, pl.y);
    ctx.rotate(-hud.playerYaw);
    ctx.fillStyle = '#f2f0eb';
    ctx.strokeStyle = '#10141a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -(showLabels ? 7.5 : 5.5));
    ctx.lineTo(showLabels ? 5 : 3.8, showLabels ? 5.5 : 4.2);
    ctx.lineTo(0, showLabels ? 2.6 : 1.8);
    ctx.lineTo(-(showLabels ? 5 : 3.8), showLabels ? 5.5 : 4.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [hud, size, showLabels]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className="block shrink-0 border-2 border-white/25"
      aria-label="Island Battle Map"
    />
  );
};
