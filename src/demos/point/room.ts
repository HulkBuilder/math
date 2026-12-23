/**
 * Three sheets of paper on the graphics chip. Their squares are drawn per pixel
 * in three sizes that take over from one another, so the zoom never ends: the
 * sheets look the same at any depth, because a sheet has no thickness and a
 * point has no size. Only the dot swells.
 */
import * as THREE from 'three/webgpu';
import { abs, attribute, float, Fn, fract, fwidth, min, mix, uniform, vec2 } from 'three/tsl';
import { css, GpuStage } from '../../lib/gpu-stage';
import type { Screen, View } from '../../lib/view3d';
import { rules, strength } from './number';
import type { Extent } from './space';
import type { Picture, Size } from './stage';

interface Frame {
  picture: Picture;
  paper: Extent;
  /** How far above its place the third sheet still is. */
  lift: number;
  /** The held dot covers anything smaller than this. */
  least: number;
  view: View;
  screen: Screen;
}

export class Room {
  readonly #gpu: GpuStage;
  readonly #floor;
  readonly #wall;
  readonly #cut;
  readonly #blot;
  /** For each of the three sizes of square: gap, where the lines fall, and strength. */
  readonly #rules = [0, 1, 2].map(() => uniform(new THREE.Vector3(1, 0, 0)));

  /** Rejects when the device can offer neither WebGPU nor WebGL 2. */
  static async create(host: HTMLElement): Promise<Room> {
    return new Room(await GpuStage.create(host));
  }

  private constructor(gpu: GpuStage) {
    this.#gpu = gpu;
    const sheet = (name: string, along: boolean, clear = 1) => {
      const mesh = new THREE.Mesh(quad(), this.#squared(css(name), along, clear));
      mesh.frustumCulled = false;
      gpu.scene.add(mesh);
      return mesh;
    };
    this.#floor = sheet('--sheet-2', true);
    this.#wall = sheet('--sheet', true);
    this.#cut = sheet('--white', false, 0.3);
    this.#cut.renderOrder = 2;
    const ball = new THREE.MeshBasicMaterial({ color: css('--white'), transparent: true, opacity: 0.3, depthWrite: false });
    this.#blot = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 48), ball);
    this.#blot.renderOrder = 1;
    gpu.scene.add(this.#blot);
  }

  get engine(): GpuStage['engine'] {
    return this.#gpu.engine;
  }

  set onLost(run: () => void) {
    this.#gpu.onLost = run;
  }

  show(visible: boolean): void {
    this.#gpu.canvas.style.display = visible ? '' : 'none';
  }

  resize({ width, height }: Size): void {
    this.#gpu.resize(width, height);
  }

  draw({ picture, paper, lift, least, view, screen }: Frame): void {
    rules(picture.target, picture.zoom).forEach(({ gap, phase }, index) => this.#rules[index]!.value.set(gap, phase, strength(gap)));
    const { side, back, front, up, down } = paper;
    lay(this.#floor.geometry, [-side, side], [-back, front], (x, z) => [x, 0, z]);
    lay(this.#wall.geometry, [-side, side], [-down, up], (x, y) => [x, y, 0]);
    lay(this.#cut.geometry, [-back, front], [-down, up], (z, y) => [0, y + lift, z]);
    this.#cut.visible = picture.cut > 0;
    // Once you are deep inside your own dot, there is nothing left of it to see.
    const { blot, dot } = picture;
    this.#blot.visible = blot > least && blot < 40 && Math.abs(dot) < 60;
    if (this.#blot.visible) {
      this.#blot.position.set(dot, 0, 0);
      this.#blot.scale.setScalar(blot);
      this.#blot.material.opacity = 0.3 * Math.min(1, Math.max(0, (14 - blot) / 8));
    }
    this.#gpu.render(view, screen);
  }

  /** Flat colour with squares. `along` marks sheets whose squares follow the ruler. */
  #squared(paper: THREE.Color, along: boolean, clear: number): THREE.Material {
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    const ruled = Fn(() => {
      const p = attribute('grid', 'vec2') as unknown as THREE.Node<'vec2'>;
      const pixel = fwidth(p);
      const total = float(0).toVar();
      for (const rule of this.#rules) {
        const shift = vec2(along ? rule.y : float(0), 0);
        const away = abs(fract(p.div(rule.x).add(shift).sub(0.5)).sub(0.5)).mul(rule.x).div(pixel);
        const line = float(1).sub(min(away, 1));
        // Squares only a few pixels wide would turn into a grey blur, so they fade out.
        const room = min(rule.x.div(pixel).sub(3).div(9), 1).max(0);
        total.assign(total.max(line.mul(room).x.max(line.mul(room).y).mul(rule.z)));
      }
      return total;
    })();
    const white = uniform(css('--white'));
    if (clear < 1) {
      material.transparent = true;
      material.depthWrite = false;
      material.colorNode = white;
      material.opacityNode = mix(float(clear), float(clear + 0.25), ruled);
    } else {
      material.colorNode = mix(uniform(paper), white, ruled.mul(0.26));
    }
    return material;
  }
}

function quad(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
  geometry.setAttribute('grid', new THREE.BufferAttribute(new Float32Array(8), 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
}

type Span = readonly [number, number];

/** Put a sheet's corners in place, with the same corners measured in squares. */
function lay(geometry: THREE.BufferGeometry, [a, b]: Span, [c, d]: Span, to: (u: number, v: number) => [number, number, number]): void {
  const position = geometry.getAttribute('position');
  const grid = geometry.getAttribute('grid');
  [[a, c], [b, c], [b, d], [a, d]].forEach(([u, v], index) => {
    position.setXYZ(index, ...to(u!, v!));
    grid.setXY(index, u!, v!);
  });
  position.needsUpdate = grid.needsUpdate = true;
}
