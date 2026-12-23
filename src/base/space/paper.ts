/**
 * Paper for 3D scenes: flat sheets, printed squares and a fold of shade.
 * Written in TSL, so it runs the same on WebGPU and WebGL 2.
 *
 * Import this file lazily: it pulls in Three.js.
 */
import * as THREE from 'three/webgpu';
import { abs, attribute, dot, float, fract, fwidth, max, min, mix, positionLocal, smoothstep, uniform, vec2 } from 'three/tsl';
import { LIGHT } from './light';

export type FloatNode = THREE.Node<'float'>;
export type Vec2Node = THREE.Node<'vec2'>;
export type Corner = readonly [x: number, y: number, z: number];

/** A sheet with four corners that can be moved every frame with `lay`. */
export function sheet(material: THREE.Material): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
  geometry.setAttribute('grid', new THREE.BufferAttribute(new Float32Array(8), 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const mesh = new THREE.Mesh(geometry, material);
  // Its corners move, so a remembered outline would hide it by mistake.
  mesh.frustumCulled = false;
  return mesh;
}

/** Put a sheet's corners in place. `grid` says where they are on the printed squares. */
export function lay({ geometry }: THREE.Mesh, corners: readonly Corner[], grid?: readonly (readonly [number, number])[]): void {
  const position = geometry.getAttribute('position');
  corners.forEach((corner, index) => position.setXYZ(index, ...corner));
  position.needsUpdate = true;
  if (!grid) return;
  const printed = geometry.getAttribute('grid');
  grid.forEach((place, index) => printed.setXY(index, ...place));
  printed.needsUpdate = true;
}

/** The place on the printed squares, for a sheet's material. */
export const printedPlace = (): Vec2Node => attribute('grid', 'vec2') as unknown as Vec2Node;

/** Lines of printed squares, always one pixel wide: 1 on a line, 0 between. */
export function squares(place: Vec2Node, gap: FloatNode, shift: Vec2Node): FloatNode {
  const pixel = fwidth(place);
  const away = abs(fract(place.div(gap).add(shift).sub(0.5)).sub(0.5))
    .mul(gap)
    .div(pixel);
  const line = float(1).sub(min(away, 1));
  // Squares only a few pixels wide would turn into a grey blur, so they fade out.
  const room = max(min(gap.div(pixel).sub(3).div(9), 1), 0);
  const lines = line.mul(room);
  return max(lines.x, lines.y);
}

/** Card with one fold of shade: the part of an upright cone that faces away from the light. */
export function folded(colour: THREE.Color, shade: THREE.Color): THREE.Material {
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  const facing = dot(positionLocal.xz.normalize(), vec2(LIGHT.way.x, LIGHT.way.y)).sub(1 / LIGHT.length);
  const soft = fwidth(facing);
  material.colorNode = mix(uniform(colour), uniform(shade), smoothstep(soft.negate(), soft, facing));
  return material;
}

/** Tracing paper on, or solid card. */
export function seeThrough(material: THREE.Material, on: boolean): void {
  if (material.transparent === on) return;
  material.transparent = on;
  material.depthWrite = !on;
  material.opacity = on ? 0.55 : 1;
  material.needsUpdate = true;
}
