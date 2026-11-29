import * as THREE from 'three';
import { MaterialType } from './types';
import brickPhoto from '../assets/images/tex_realistic_brick_1795883635638.jpg';
import grassPhoto from '../assets/images/tex_realistic_grass_1795883635029.jpg';
import woodPhoto from '../assets/images/tex_realistic_wood_1795883636132.jpg';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface ProceduralTexturePack {
  wood: PbrTextureSet;
  brick: PbrTextureSet;
  metal: PbrTextureSet;
  asphalt: PbrTextureSet;
  terrain: PbrTextureSet;
  woodMap: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  brickMap: THREE.CanvasTexture;
  brickBump: THREE.CanvasTexture;
  metalMap: THREE.CanvasTexture;
  metalBump: THREE.CanvasTexture;
  terrainMap: THREE.CanvasTexture;
  terrainBump: THREE.CanvasTexture;
  asphaltMap: THREE.CanvasTexture;
  clockFaceMap: THREE.CanvasTexture;
  soccerFieldMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  neonSignMap: THREE.CanvasTexture;
  crosswalkMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvasTex(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, s: number) => void,
  isColor: boolean,
  maxAniso: number,
  repeat = 1,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = maxAniso;
  tex.generateMipmaps = true;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

function applyPhotoMaterial(url: string, material: PbrTextureSet, grass = false): () => void {
  const source = new Image();
  source.onload = () => {
    const color = material.map.image as HTMLCanvasElement;
    const albedo = color.getContext('2d')!;
    albedo.drawImage(source, 0, 0, color.width, color.height);
    if (grass) {
      albedo.globalCompositeOperation = 'screen';
      albedo.fillStyle = 'rgba(220, 215, 194, 0.19)';
      albedo.fillRect(0, 0, color.width, color.height);
      albedo.globalCompositeOperation = 'source-over';
    }
    material.map.needsUpdate = true;

    const relief = material.bumpMap.image as HTMLCanvasElement;
    const bump = relief.getContext('2d')!;
    bump.filter = 'grayscale(100%) contrast(75%)';
    bump.drawImage(source, 0, 0, relief.width, relief.height);
    bump.filter = 'none';
    material.bumpMap.needsUpdate = true;
  };
  source.src = url;
  return () => { source.onload = null; };
}

/**
 * Dedicated TextureFactory generating paired PBR Albedo + Bump + Roughness maps
 * via offscreen HTMLCanvasElement with mipmaps & anisotropic filtering:
 * - Wood Builds: horizontal rough-sawn planks, wood grain, knot holes, diagonal cross-bracing & iron nail heads
 * - Brick Builds: staggered terracotta/red bricks, recessed mortar seams & rough masonry grain
 * - Metal Builds: diamond-plate / brushed steel panels, bolted seams & specular ridges (metalness 0.85)
 * - Urban Asphalt: weathered tarmac, aggregate grit & expansion seams
 * - Park Terrain: organic layered turf & subtle soil variation
 */
export class TextureFactory {
  public static createPack(renderer: THREE.WebGLRenderer): ProceduralTexturePack {
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    // 1. WOOD BUILDS (Planks, grain, knots, diagonal cross-bracing, iron nail heads)
    const woodMap = makeCanvasTex(
      1024,
      (ctx, s) => {
        ctx.fillStyle = '#9e6c3d';
        ctx.fillRect(0, 0, s, s);
        const planks = 6;
        const ph = s / planks;
        const shades = ['#b57e4a', '#a36e3e', '#bc8652', '#9b6738', '#ae7846', '#a87242'];
        for (let i = 0; i < planks; i++) {
          const y0 = i * ph;
          ctx.fillStyle = shades[i % shades.length];
          ctx.fillRect(0, y0, s, ph);

          // Wood grain fibers
          for (let g = 0; g < 18; g++) {
            const gy = y0 + ((g + 0.5) / 18) * ph;
            ctx.strokeStyle = g % 2 === 0 ? 'rgba(66, 38, 16, 0.24)' : 'rgba(225, 185, 130, 0.16)';
            ctx.lineWidth = 1.4 + (g % 3) * 0.6;
            ctx.beginPath();
            ctx.moveTo(0, gy);
            ctx.bezierCurveTo(s * 0.33, gy + Math.sin(i + g) * 4, s * 0.66, gy - Math.cos(i + g) * 4, s, gy);
            ctx.stroke();
          }

          // Knot hole
          const kx = ((i * 157 + 73) % (s - 80)) + 40;
          const ky = y0 + ph * 0.52;
          ctx.fillStyle = '#5c371a';
          ctx.beginPath();
          ctx.ellipse(kx, ky, 13, 6.5, 0.12, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#3b210d';
          ctx.lineWidth = 2;
          ctx.stroke();

          // Plank seam groove
          ctx.fillStyle = '#3a2210';
          ctx.fillRect(0, y0, s, 4);
          ctx.fillStyle = 'rgba(255,220,175,0.22)';
          ctx.fillRect(0, y0 + 4, s, 2);
        }

        // Diagonal cross-bracing beam + framing posts
        ctx.save();
        ctx.strokeStyle = '#82542c';
        ctx.lineWidth = 34;
        ctx.beginPath();
        ctx.moveTo(22, s - 22);
        ctx.lineTo(s - 22, 22);
        ctx.stroke();
        ctx.strokeStyle = '#472a12';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(10, s - 34);
        ctx.lineTo(s - 34, 10);
        ctx.moveTo(34, s - 10);
        ctx.lineTo(s - 10, 34);
        ctx.stroke();
        ctx.restore();

        // Outer frame & iron nail heads
        ctx.strokeStyle = '#734824';
        ctx.lineWidth = 26;
        ctx.strokeRect(13, 13, s - 26, s - 26);

        for (let i = 0; i < planks; i++) {
          const ny = i * ph + ph * 0.5;
          for (const nx of [18, s - 18]) {
            ctx.fillStyle = '#24272b';
            ctx.beginPath();
            ctx.arc(nx, ny, 4.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#7b838c';
            ctx.beginPath();
            ctx.arc(nx - 1, ny - 1, 2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      },
      true,
      maxAniso,
    );

    const woodBump = makeCanvasTex(
      256,
      (ctx, s) => {
        ctx.fillStyle = '#909090';
        ctx.fillRect(0, 0, s, s);
        const ph = s / 6;
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = '#181818';
          ctx.fillRect(0, i * ph, s, 3);
          ctx.fillStyle = '#c4c4c4';
          ctx.fillRect(0, i * ph + 3, s, 2);
        }
        // Diagonal brace raised relief
        ctx.strokeStyle = '#d8d8d8';
        ctx.lineWidth = 17;
        ctx.beginPath();
        ctx.moveTo(11, s - 11);
        ctx.lineTo(s - 11, 11);
        ctx.stroke();
        // Frame & nails
        ctx.strokeStyle = '#dcdcdc';
        ctx.lineWidth = 13;
        ctx.strokeRect(6, 6, s - 12, s - 12);
        ctx.fillStyle = '#ffffff';
        for (let i = 0; i < 6; i++) {
          const ny = i * ph + ph * 0.5;
          ctx.beginPath();
          ctx.arc(9, ny, 2.5, 0, Math.PI * 2);
          ctx.arc(s - 9, ny, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      },
      false,
      maxAniso,
    );

    const woodRoughness = makeCanvasTex(
      256,
      (ctx, s) => {
        ctx.fillStyle = '#dcdcdc'; // matte wood ~0.86 roughness
        ctx.fillRect(0, 0, s, s);
        const ph = s / 6;
        ctx.fillStyle = '#ffffff';
        for (let i = 0; i < 6; i++) {
          ctx.fillRect(0, i * ph, s, 3);
        }
        // Metallic nails have low roughness
        ctx.fillStyle = '#404040';
        for (let i = 0; i < 6; i++) {
          const ny = i * ph + ph * 0.5;
          ctx.beginPath();
          ctx.arc(9, ny, 3, 0, Math.PI * 2);
          ctx.arc(s - 9, ny, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      },
      false,
      maxAniso,
    );

    // 2. BRICK BUILDS (Staggered terracotta bricks, recessed mortar, masonry roughness)
    const brickMap = makeCanvasTex(
      1024,
      (ctx, s) => {
        ctx.fillStyle = '#7c7872'; // recessed mortar
        ctx.fillRect(0, 0, s, s);
        const rows = 10;
        const cols = 5;
        const rh = s / rows;
        const cw = s / cols;
        const palette = ['#a44c3c', '#b45845', '#934335', '#ba624c', '#9d503e', '#8e3e32'];

        for (let r = 0; r < rows; r++) {
          const offset = (r % 2) * (cw * 0.5);
          for (let c = -1; c <= cols; c++) {
            const x = c * cw + offset + 3;
            const y = r * rh + 3;
            const w = cw - 6;
            const h = rh - 6;
            ctx.fillStyle = palette[(r * 7 + c * 13 + 30) % palette.length];
            ctx.fillRect(x, y, w, h);

            // Top bevel highlight & bottom shadow
            ctx.fillStyle = 'rgba(255, 224, 200, 0.16)';
            ctx.fillRect(x, y, w, 3);
            ctx.fillStyle = 'rgba(28, 14, 10, 0.25)';
            ctx.fillRect(x, y + h - 3, w, 3);

            // Masonry speckle
            for (let p = 0; p < 6; p++) {
              const px = x + (((r * 23 + c * 17 + p * 31) % 100) / 100) * w;
              const py = y + (((r * 19 + c * 29 + p * 43) % 100) / 100) * h;
              ctx.fillStyle = p % 2 === 0 ? 'rgba(40,20,16,0.18)' : 'rgba(240,205,180,0.14)';
              ctx.fillRect(px, py, 4, 3);
            }
          }
        }
      },
      true,
      maxAniso,
    );

    const brickBump = makeCanvasTex(
      256,
      (ctx, s) => {
        ctx.fillStyle = '#202020';
        ctx.fillRect(0, 0, s, s);
        const rows = 10;
        const cols = 5;
        const rh = s / rows;
        const cw = s / cols;
        for (let r = 0; r < rows; r++) {
          const offset = (r % 2) * (cw * 0.5);
          for (let c = -1; c <= cols; c++) {
            const shade = 205 + ((r * 11 + c * 19) % 36);
            ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
            ctx.fillRect(c * cw + offset + 2.5, r * rh + 2.5, cw - 5, rh - 5);
          }
        }
      },
      false,
      maxAniso,
    );

    const brickRoughness = makeCanvasTex(
      256,
      (ctx, s) => {
        ctx.fillStyle = '#f2f2f2'; // very rough mortar
        ctx.fillRect(0, 0, s, s);
        const rows = 10;
        const cols = 5;
        const rh = s / rows;
        const cw = s / cols;
        ctx.fillStyle = '#c8c8c8'; // fired clay bricks slightly smoother than mortar
        for (let r = 0; r < rows; r++) {
          const offset = (r % 2) * (cw * 0.5);
          for (let c = -1; c <= cols; c++) {
            ctx.fillRect(c * cw + offset + 2.5, r * rh + 2.5, cw - 5, rh - 5);
          }
        }
      },
      false,
      maxAniso,
    );

    // 3. METAL BUILDS (Diamond-plate / brushed steel panels, bolted seams, metalness 0.85)
    const metalMap = makeCanvasTex(
      512,
      (ctx, s) => {
        // Brushed steel base gradient
        const grad = ctx.createLinearGradient(0, 0, s, s);
        grad.addColorStop(0, '#7c8a98');
        grad.addColorStop(0.5, '#687684');
        grad.addColorStop(1, '#586674');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, s, s);

        // Brushed horizontal steel grain
        for (let y = 0; y < s; y += 2) {
          ctx.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(18,24,30,0.06)';
          ctx.fillRect(0, y, s, 1);
        }

        // Diamond-plate tread ticks across panels
        ctx.strokeStyle = 'rgba(215, 228, 240, 0.34)';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        for (let y = 24; y < s - 16; y += 32) {
          for (let x = 24; x < s - 16; x += 32) {
            const alt = ((x + y) / 32) % 2 === 0;
            ctx.beginPath();
            if (alt) {
              ctx.moveTo(x - 6, y - 6);
              ctx.lineTo(x + 6, y + 6);
            } else {
              ctx.moveTo(x + 6, y - 6);
              ctx.lineTo(x - 6, y + 6);
            }
            ctx.stroke();
          }
        }

        // Welded panel seams (2x2 industrial plates)
        ctx.strokeStyle = '#2d3742';
        ctx.lineWidth = 6;
        ctx.strokeRect(3, 3, s - 6, s - 6);
        ctx.beginPath();
        ctx.moveTo(s * 0.5, 0);
        ctx.lineTo(s * 0.5, s);
        ctx.moveTo(0, s * 0.5);
        ctx.lineTo(s, s * 0.5);
        ctx.stroke();

        // Steel bolts along seams
        for (let p = 24; p < s; p += 48) {
          for (const [bx, by] of [
            [p, 16],
            [p, s - 16],
            [p, s * 0.5 - 14],
            [p, s * 0.5 + 14],
          ]) {
            ctx.fillStyle = '#222a33';
            ctx.beginPath();
            ctx.arc(bx + 1.5, by + 1.5, 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#b4c2d0';
            ctx.beginPath();
            ctx.arc(bx, by, 4.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      },
      true,
      maxAniso,
    );

    const metalBump = makeCanvasTex(
      256,
      (ctx, s) => {
        ctx.fillStyle = '#787878';
        ctx.fillRect(0, 0, s, s);
        ctx.strokeStyle = '#e0e0e0';
        ctx.lineWidth = 2;
        for (let y = 12; y < s - 8; y += 16) {
          for (let x = 12; x < s - 8; x += 16) {
            const alt = ((x + y) / 16) % 2 === 0;
            ctx.beginPath();
            if (alt) {
              ctx.moveTo(x - 3, y - 3);
              ctx.lineTo(x + 3, y + 3);
            } else {
              ctx.moveTo(x + 3, y - 3);
              ctx.lineTo(x - 3, y + 3);
            }
            ctx.stroke();
          }
        }
        ctx.strokeStyle = '#181818';
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, s - 4, s - 4);
        ctx.beginPath();
        ctx.moveTo(s * 0.5, 0);
        ctx.lineTo(s * 0.5, s);
        ctx.moveTo(0, s * 0.5);
        ctx.lineTo(s, s * 0.5);
        ctx.stroke();
      },
      false,
      maxAniso,
    );

    const metalRoughness = makeCanvasTex(
      256,
      (ctx, s) => {
        ctx.fillStyle = '#686868'; // brushed steel ~0.40 roughness
        ctx.fillRect(0, 0, s, s);
        ctx.strokeStyle = '#383838'; // shiny diamond treads ~0.22 roughness
        ctx.lineWidth = 2;
        for (let y = 12; y < s - 8; y += 16) {
          for (let x = 12; x < s - 8; x += 16) {
            ctx.beginPath();
            ctx.moveTo(x - 3, y - 3);
            ctx.lineTo(x + 3, y + 3);
            ctx.stroke();
          }
        }
        ctx.strokeStyle = '#c0c0c0'; // rougher seam grime
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, s - 4, s - 4);
      },
      false,
      maxAniso,
    );

    // 4. URBAN ASPHALT & CONCRETE PAVEMENT
    const asphaltMap = makeCanvasTex(
      512,
      (ctx, s) => {
        const stone = ctx.createImageData(s, s);
        let seed = 451;
        for (let y = 0; y < s; y++) {
          for (let x = 0; x < s; x++) {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            const grit = (seed / 4294967296 - 0.5) * 34;
            const weathering = Math.sin(x / s * Math.PI * 4) * Math.cos(y / s * Math.PI * 6) * 6;
            const shade = 91 + grit + weathering;
            const i = (y * s + x) * 4;
            stone.data[i] = shade + 3;
            stone.data[i + 1] = shade + 2;
            stone.data[i + 2] = shade;
            stone.data[i + 3] = 255;
          }
        }
        ctx.putImageData(stone, 0, 0);
      },
      true,
      maxAniso,
      8,
    );

    const asphaltBump = makeCanvasTex(
      256,
      (ctx, s) => {
        ctx.fillStyle = '#808080';
        ctx.fillRect(0, 0, s, s);
        for (let i = 0; i < 900; i++) {
          const x = (i * 59) % s;
          const y = (i * 107) % s;
          ctx.fillStyle = i % 2 === 0 ? '#a8a8a8' : '#585858';
          ctx.fillRect(x, y, 2, 2);
        }
      },
      false,
      maxAniso,
      8,
    );

    const asphaltRoughness = makeCanvasTex(
      256,
      (ctx, s) => {
        ctx.fillStyle = '#d8d8d8';
        ctx.fillRect(0, 0, s, s);
        for (let i = 0; i < 40; i++) {
          const x = (i * 67) % s;
          const y = (i * 97) % s;
          ctx.fillStyle = 'rgba(130,130,130,0.35)';
          ctx.beginPath();
          ctx.arc(x, y, 14 + (i % 12), 0, Math.PI * 2);
          ctx.fill();
        }
      },
      false,
      maxAniso,
      8,
    );

    // 5. PARK TURF & TERRAIN DETAIL
    const terrainMap = makeCanvasTex(
      1024,
      (ctx, s) => {
        ctx.fillStyle = '#6f8e4d';
        ctx.fillRect(0, 0, s, s);
        for (let i = 0; i < 950; i++) {
          const x = (i * 97 + (i % 17) * 13) % s;
          const y = (i * 163 + (i % 19) * 11) % s;
          const r = 4 + (i % 7) * 2.5;
          ctx.fillStyle =
            i % 3 === 0
              ? 'rgba(130, 162, 82, 0.22)'
              : i % 3 === 1
                ? 'rgba(72, 102, 46, 0.22)'
                : 'rgba(110, 100, 74, 0.12)';
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      },
      true,
      maxAniso,
      34,
    );

    const terrainBump = makeCanvasTex(
      256,
      (ctx, s) => {
        ctx.fillStyle = '#808080';
        ctx.fillRect(0, 0, s, s);
        for (let i = 0; i < 520; i++) {
          const x = (i * 61) % s;
          const y = (i * 113) % s;
          ctx.fillStyle = i % 2 === 0 ? '#a4a4a4' : '#5e5e5e';
          ctx.beginPath();
          ctx.arc(x, y, 2.5 + (i % 5), 0, Math.PI * 2);
          ctx.fill();
        }
      },
      false,
      maxAniso,
      34,
    );

    const terrainRoughness = makeCanvasTex(
      256,
      (ctx, s) => {
        ctx.fillStyle = '#e8e8e8';
        ctx.fillRect(0, 0, s, s);
      },
      false,
      maxAniso,
      34,
    );

    // 6. Civic Clock Tower Dial
    const clockFaceMap = makeCanvasTex(
      512,
      (ctx, s) => {
        ctx.fillStyle = '#2d3238';
        ctx.fillRect(0, 0, s, s);
        const grad = ctx.createRadialGradient(s / 2, s / 2, s * 0.05, s / 2, s / 2, s * 0.46);
        grad.addColorStop(0, '#f4efe0');
        grad.addColorStop(0.84, '#e3dac4');
        grad.addColorStop(1, '#c3b89e');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(s / 2, s / 2, s * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#785e3a';
        ctx.lineWidth = 16;
        ctx.stroke();
        ctx.strokeStyle = '#262b30';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(s / 2, s / 2, s * 0.41, 0, Math.PI * 2);
        ctx.stroke();
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          ctx.strokeStyle = '#1f2328';
          ctx.lineWidth = i % 3 === 0 ? 12 : 5;
          ctx.beginPath();
          ctx.moveTo(s / 2 + Math.cos(a) * s * 0.31, s / 2 + Math.sin(a) * s * 0.31);
          ctx.lineTo(s / 2 + Math.cos(a) * s * 0.39, s / 2 + Math.sin(a) * s * 0.39);
          ctx.stroke();
        }
        ctx.strokeStyle = '#181c20';
        ctx.lineCap = 'round';
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.moveTo(s / 2, s / 2);
        ctx.lineTo(s / 2 - 84, s / 2 - 54);
        ctx.stroke();
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(s / 2, s / 2);
        ctx.lineTo(s / 2 + 104, s / 2 - 80);
        ctx.stroke();
        ctx.fillStyle = '#5c492e';
        ctx.beginPath();
        ctx.arc(s / 2, s / 2, 13, 0, Math.PI * 2);
        ctx.fill();
      },
      true,
      maxAniso,
    );

    // 7. Briarwood Soccer Field Pitch
    const soccerFieldMap = makeCanvasTex(
      512,
      (ctx, s) => {
        const stripes = 10;
        for (let i = 0; i < stripes; i++) {
          ctx.fillStyle = i % 2 === 0 ? '#4d733c' : '#426534';
          ctx.fillRect(0, (i * s) / stripes, s, s / stripes);
        }
        ctx.strokeStyle = 'rgba(240, 245, 236, 0.85)';
        ctx.lineWidth = 6;
        ctx.strokeRect(22, 22, s - 44, s - 44);
        ctx.beginPath();
        ctx.moveTo(22, s / 2);
        ctx.lineTo(s - 22, s / 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(s / 2, s / 2, 60, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeRect(s * 0.25, 22, s * 0.5, 74);
        ctx.strokeRect(s * 0.25, s - 96, s * 0.5, 74);
      },
      true,
      maxAniso,
    );

    // 8. Soft radial contact shadow
    const contactShadowMap = makeCanvasTex(
      128,
      (ctx, s) => {
        const grad = ctx.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2);
        grad.addColorStop(0, 'rgba(0,0,0,0.58)');
        grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, s, s);
      },
      true,
      1,
    );

    // 9. Granite Exchange Rooftop Neon Billboard
    const neonSignMap = makeCanvasTex(
      512,
      (ctx, s) => {
        ctx.fillStyle = '#141a26';
        ctx.fillRect(0, 0, s, s);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 14;
        ctx.strokeRect(18, 18, s - 36, s - 36);
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 6;
        ctx.strokeRect(36, 36, s - 72, s - 72);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'italic 900 108px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('MEGA', s * 0.5, s * 0.36);
        ctx.fillStyle = '#38bdf8';
        ctx.fillText('MALL', s * 0.5, s * 0.67);
      },
      true,
      maxAniso,
    );

    // 10. Urban Crosswalk Stripes
    const crosswalkMap = makeCanvasTex(
      256,
      (ctx, s) => {
        ctx.clearRect(0, 0, s, s);
        ctx.fillStyle = 'rgba(236, 238, 240, 0.85)';
        for (let i = 0; i < 6; i++) {
          ctx.fillRect(14, i * (s / 6) + 8, s - 28, s / 10);
        }
      },
      true,
      maxAniso,
    );

    const wood: PbrTextureSet = { map: woodMap, bumpMap: woodBump, roughnessMap: woodRoughness };
    const brick: PbrTextureSet = { map: brickMap, bumpMap: brickBump, roughnessMap: brickRoughness };
    const metal: PbrTextureSet = { map: metalMap, bumpMap: metalBump, roughnessMap: metalRoughness };
    const asphalt: PbrTextureSet = { map: asphaltMap, bumpMap: asphaltBump, roughnessMap: asphaltRoughness };
    const terrain: PbrTextureSet = { map: terrainMap, bumpMap: terrainBump, roughnessMap: terrainRoughness };
    const cancelPhotos = [
      applyPhotoMaterial(woodPhoto, wood),
      applyPhotoMaterial(brickPhoto, brick),
      applyPhotoMaterial(grassPhoto, terrain, true),
    ];

    return {
      wood,
      brick,
      metal,
      asphalt,
      terrain,
      woodMap,
      woodBump,
      brickMap,
      brickBump,
      metalMap,
      metalBump,
      terrainMap,
      terrainBump,
      asphaltMap,
      clockFaceMap,
      soccerFieldMap,
      contactShadowMap,
      neonSignMap,
      crosswalkMap,
      dispose: () => {
        for (const cancel of cancelPhotos) cancel();
        [
          woodMap,
          woodBump,
          woodRoughness,
          brickMap,
          brickBump,
          brickRoughness,
          metalMap,
          metalBump,
          metalRoughness,
          asphaltMap,
          asphaltBump,
          asphaltRoughness,
          terrainMap,
          terrainBump,
          terrainRoughness,
          clockFaceMap,
          soccerFieldMap,
          contactShadowMap,
          neonSignMap,
          crosswalkMap,
        ].forEach((t) => t.dispose());
      },
    };
  }
}

export function createProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTexturePack {
  return TextureFactory.createPack(renderer);
}

export function createBuildMaterials(tex: ProceduralTexturePack): Record<MaterialType, THREE.MeshStandardMaterial> {
  return {
    wood: new THREE.MeshStandardMaterial({
      map: tex.wood.map,
      bumpMap: tex.wood.bumpMap,
      bumpScale: 0.048,
      roughnessMap: tex.wood.roughnessMap,
      roughness: 0.88,
      metalness: 0.04,
      color: 0xffffff,
    }),
    brick: new THREE.MeshStandardMaterial({
      map: tex.brick.map,
      bumpMap: tex.brick.bumpMap,
      bumpScale: 0.068,
      roughnessMap: tex.brick.roughnessMap,
      roughness: 0.9,
      metalness: 0.04,
      color: 0xffffff,
    }),
    metal: new THREE.MeshStandardMaterial({
      map: tex.metal.map,
      bumpMap: tex.metal.bumpMap,
      bumpScale: 0.11,
      roughnessMap: tex.metal.roughnessMap,
      roughness: 0.38,
      metalness: 0.85,
      color: 0xffffff,
    }),
  };
}

/**
 * Custom GLSL Golden-Hour Sky Dome Shader:
 * Golden-hour sun disc, warm horizon atmospheric scattering, crisp azure zenith, and drifting layered clouds.
 */
export function createSkyDomeMaterial(sunDir: THREE.Vector3): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDir.clone().normalize() },
      uZenith: { value: new THREE.Color(0x4a7393) },
      uMidSky: { value: new THREE.Color(0x95b4c9) },
      uHorizon: { value: new THREE.Color(0xcec8b6) },
      uSunColor: { value: new THREE.Color(0xffd28e) },
    },
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uZenith;
      uniform vec3 uMidSky;
      uniform vec3 uHorizon;
      uniform vec3 uSunColor;
      varying vec3 vDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(234.34, 435.345));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p *= 2.03;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uMidSky, smoothstep(0.0, 0.26, h));
        col = mix(col, uZenith, smoothstep(0.22, 0.85, h));

        // Golden-hour Mie atmospheric scattering & warm horizon glow
        float sunDot = max(dot(d, uSunDir), 0.0);
        col += uSunColor * pow(sunDot, 7.0) * 0.36;
        col += vec3(1.0, 0.94, 0.82) * smoothstep(0.9965, 0.9993, sunDot) * 1.45;

        // Drifting layered sky clouds above horizon
        if (d.y > 0.03) {
          vec2 cloudUv = d.xz / (d.y + 0.22) * 1.45 + vec2(uTime * 0.012, uTime * 0.006);
          float c1 = fbm(cloudUv);
          float c2 = fbm(cloudUv * 2.1 - vec2(uTime * 0.008, 0.0));
          float cloudMask = smoothstep(0.52, 0.78, c1 * 0.7 + c2 * 0.3) * smoothstep(0.03, 0.22, d.y) * (1.0 - smoothstep(0.65, 0.96, d.y));
          vec3 cloudCol = mix(vec3(0.95, 0.94, 0.96), vec3(1.0, 0.88, 0.72), pow(sunDot, 3.0) * 0.75);
          col = mix(col, cloudCol, cloudMask * 0.62);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Custom GLSL Water Shader:
 * Dual-scrolling animated normal ripples, Fresnel sky reflection, turquoise-to-deep-blue depth gradient,
 * and animated white shoreline foam.
 */
export function createWaterShaderMaterial(sunDir: THREE.Vector3): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDir.clone().normalize() },
      uShallowColor: { value: new THREE.Color(0x1da8b5) },
      uDeepColor: { value: new THREE.Color(0x0c375e) },
      uFoamColor: { value: new THREE.Color(0xf2f8fc) },
      uSkyColor: { value: new THREE.Color(0x8bc0e8) },
      uFogColor: { value: new THREE.Color(0xd6d2cc) },
      uFogDensity: { value: 0.00145 },
    },
    transparent: true,
    depthWrite: true,
    vertexShader: /* glsl */ `
      attribute float aDepth;
      uniform float uTime;
      varying vec3 vWorldPos;
      varying float vDepth;
      varying float vWave;

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float w1 = sin(wp.x * 0.14 + uTime * 1.65 + wp.z * 0.08) * 0.10;
        float w2 = cos(wp.z * 0.19 - uTime * 1.25 + wp.x * 0.07) * 0.08;
        float w3 = sin((wp.x - wp.z) * 0.25 + uTime * 2.0) * 0.04;
        float wave = (w1 + w2 + w3) * smoothstep(0.0, 1.8, aDepth);
        wp.y += wave;
        vWorldPos = wp.xyz;
        vDepth = aDepth;
        vWave = wave;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uShallowColor;
      uniform vec3 uDeepColor;
      uniform vec3 uFoamColor;
      uniform vec3 uSkyColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      varying vec3 vWorldPos;
      varying float vDepth;
      varying float vWave;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        vec2 p = vWorldPos.xz;
        // Dual-scrolling animated normal ripples
        float n1 = vnoise(p * 0.28 + vec2(uTime * 0.42, uTime * 0.28));
        float n2 = vnoise(p * 0.64 - vec2(uTime * 0.34, -uTime * 0.44));
        float n3 = vnoise(p * 1.45 + vec2(-uTime * 0.48, uTime * 0.26));
        float ripple = n1 * 0.46 + n2 * 0.36 + n3 * 0.18;

        vec3 N = normalize(vec3(
          (n1 - 0.5) * 0.34 + (n2 - 0.5) * 0.26,
          1.0,
          (n2 - 0.5) * 0.34 - (n3 - 0.5) * 0.22
        ));

        vec3 V = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);

        float depthFactor = smoothstep(0.08, 4.8, vDepth);
        vec3 baseCol = mix(uShallowColor, uDeepColor, depthFactor);

        // Shallow turquoise caustics
        float caustic = smoothstep(0.58, 0.90, abs(sin(p.x * 0.55 + n1 * 3.8 + uTime * 0.9) * cos(p.y * 0.55 + n2 * 3.8 - uTime * 0.9)));
        baseCol += vec3(0.07, 0.14, 0.15) * caustic * (1.0 - depthFactor * 0.85);

        // Fresnel sky reflection
        vec3 col = mix(baseCol, uSkyColor, fresnel * 0.68);

        // Golden-hour sun specular sparkle
        vec3 H = normalize(uSunDir + V);
        float spec = pow(max(dot(N, H), 0.0), 140.0);
        col += vec3(1.0, 0.92, 0.76) * spec * 1.35;

        // Animated white shoreline foam
        float shoreBand = 1.0 - smoothstep(0.0, 1.85, vDepth);
        float foamWave = sin(vDepth * 7.2 - uTime * 3.2 + ripple * 4.8) * 0.5 + 0.5;
        float foamMask = smoothstep(0.42, 0.78, shoreBand + foamWave * shoreBand * 0.62) * 0.85;
        float crestFoam = smoothstep(0.78, 0.94, ripple + vWave * 0.55) * 0.08;
        col = mix(col, uFoamColor, clamp(foamMask + crestFoam, 0.0, 0.9));

        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        float horizonFade = smoothstep(460.0, 1200.0, dist);
        col = mix(col, uFogColor, clamp(max(fogFactor, horizonFade), 0.0, 1.0));

        float alpha = clamp(0.86 + depthFactor * 0.12 + foamMask * 0.12, 0.82, 0.98) * (1.0 - horizonFade);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Custom GLSL Swirling Purple/Magenta Storm Wall Cylinder with crackling electric lightning arcs.
 */
export function createStormWallMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColorCore: { value: new THREE.Color(0x521782) },
      uColorEdge: { value: new THREE.Color(0xc026d3) },
      uLightning: { value: new THREE.Color(0xf5d0fe) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColorCore;
      uniform vec3 uColorEdge;
      uniform vec3 uLightning;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        vec2 uv = vec2(vUv.x * 28.0, vUv.y * 5.5);
        float swirl1 = noise(uv + vec2(uTime * 0.38, -uTime * 0.65));
        float swirl2 = noise(uv * 2.4 + vec2(-uTime * 0.52, -uTime * 0.95));
        float plasma = swirl1 * 0.58 + swirl2 * 0.42;

        float boltNoise = noise(vec2(vUv.x * 54.0 + sin(vUv.y * 22.0 + uTime * 3.1) * 0.48, uTime * 2.4));
        float lightning = smoothstep(0.87, 0.96, boltNoise) * (0.45 + 0.55 * sin(uTime * 18.0 + vUv.x * 42.0));

        float heightFade = (1.0 - smoothstep(0.48, 1.0, vUv.y)) * (0.76 + 0.24 * (1.0 - smoothstep(0.0, 0.14, vUv.y)));

        vec3 col = mix(uColorCore, uColorEdge, plasma);
        col += uLightning * max(0.0, lightning) * 1.45;

        float groundRim = 1.0 - smoothstep(0.0, 0.035, vUv.y);
        col += vec3(0.95, 0.45, 1.0) * groundRim * 0.95;

        float alpha = clamp((0.22 + plasma * 0.28 + groundRim * 0.34 + max(0.0, lightning) * 0.4) * heightFade, 0.0, 0.72);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Custom GLSL Pulsing Translucent Hologram Shader for Build Mode Blueprints (Blue when valid, Red when blocked/no mats).
 */
export function createBlueprintHologramMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0x38bdf8) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vLocalPos;
      void main() {
        vUv = uv;
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec3 vLocalPos;

      void main() {
        // Animated holographic scanlines + crisp tactical blueprint grid
        vec2 grid = abs(fract(vUv * 6.0 - 0.5) - 0.5) / 0.06;
        float line = 1.0 - min(min(grid.x, grid.y), 1.0);
        float scan = sin(vUv.y * 42.0 - uTime * 7.5) * 0.5 + 0.5;
        float pulse = 0.82 + 0.18 * sin(uTime * 5.0);

        vec3 col = uColor * (0.85 + line * 0.75 + scan * 0.18) * pulse;
        float alpha = clamp(0.24 + line * 0.38 + scan * 0.08, 0.18, 0.74);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}
