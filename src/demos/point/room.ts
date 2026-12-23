/**
 * Three sheets of paper on the graphics chip. Their squares are drawn per pixel
 * in three sizes that take over from one another, so the zoom never ends: the
 * sheets look the same at any depth, because a sheet has no thickness and a
 * point has no size. Only the dot swells.
 */
import * as THREE from 'three/webgpu';
import { float, mix, uniform, vec2 } from 'three/tsl';
import { rules, strength } from '../../base/maths/exact';
import { css, GpuStage } from '../../base/space/gpu-stage';
import { type Corner, type FloatNode, lay, printedPlace, sheet, squares } from '../../base/space/paper';
import type { Screen, View } from '../../base/space/view3d';
import { TARGETS } from './number';
import type { Extent } from './space';
import type { Picture } from './stage';

type Span = readonly [number, number];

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

export class Room extends GpuStage {
  readonly #floor;
  readonly #wall;
  readonly #cut;
  readonly #blot;
  /** For each of the three sizes of square: gap, where the lines fall, and strength. */
  readonly #rules = [0, 1, 2].map(() => uniform(new THREE.Vector3(1, 0, 0)));

  constructor(host: HTMLElement, renderer: THREE.WebGPURenderer) {
    super(host, renderer);
    const add = (name: string, along: boolean, clear = 1) => {
      const mesh = sheet(this.#squared(css(name), along, clear));
      this.scene.add(mesh);
      return mesh;
    };
    this.#floor = add('--sheet-2', true);
    this.#wall = add('--sheet', true);
    this.#cut = add('--white', false, 0.3);
    this.#cut.renderOrder = 2;
    const ball = new THREE.MeshBasicMaterial({ color: css('--white'), transparent: true, opacity: 0.3, depthWrite: false });
    this.#blot = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 48), ball);
    this.#blot.renderOrder = 1;
    this.scene.add(this.#blot);
  }

  draw({ picture, paper, lift, least, view, screen }: Frame): void {
    rules(TARGETS[picture.target], picture.zoom).forEach(({ gap, phase }, index) =>
      this.#rules[index]!.value.set(gap, phase, strength(gap)),
    );
    const { side, back, front, up, down } = paper;
    const place = (mesh: THREE.Mesh, [a, b]: Span, [c, d]: Span, to: (u: number, v: number) => Corner) => {
      const corners = [
        [a, c],
        [b, c],
        [b, d],
        [a, d],
      ] as const;
      lay(
        mesh,
        corners.map(([u, v]) => to(u, v)),
        corners,
      );
    };
    place(this.#floor, [-side, side], [-back, front], (x, z) => [x, 0, z]);
    place(this.#wall, [-side, side], [-down, up], (x, y) => [x, y, 0]);
    place(this.#cut, [-back, front], [-down, up], (z, y) => [0, y + lift, z]);
    this.#cut.visible = picture.cut > 0;
    // Once you are deep inside your own dot, there is nothing left of it to see.
    const { blot, dot } = picture;
    this.#blot.visible = blot > least && blot < 40 && Math.abs(dot) < 60;
    if (this.#blot.visible) {
      this.#blot.position.set(dot, 0, 0);
      this.#blot.scale.setScalar(blot);
      this.#blot.material.opacity = 0.3 * Math.min(1, Math.max(0, (14 - blot) / 8));
    }
    this.render(view, screen);
  }

  /** Flat colour with squares. `along` marks sheets whose squares follow the ruler. */
  #squared(paper: THREE.Color, along: boolean, clear: number): THREE.Material {
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    const ruled = this.#rules
      .map((rule): FloatNode => squares(printedPlace(), rule.x, vec2(along ? rule.y : 0, 0)).mul(rule.z))
      .reduce((a, b) => a.max(b));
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
