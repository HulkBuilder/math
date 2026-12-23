/**
 * The 3D base that every demo builds on. It owns the parts that are the same
 * each time: starting the graphics chip, fitting the screen, framing the scene,
 * turning it by hand, and drawing only when something has changed.
 *
 * Everything runs on the visitor's own graphics chip. WebGPURenderer uses WebGPU
 * where the browser has it (Direct3D or Vulkan on NVIDIA and AMD, Metal on Mac,
 * iPhone and iPad) and switches to WebGL 2 by itself where it does not. Write any
 * custom materials in TSL, Three's shading language, so they run on both.
 *
 * Import this file lazily: it pulls in Three.js.
 */
import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { tween } from './tween';

/** Read a colour from the stylesheet, so 3D and page never drift apart. */
export const css = (name: string): THREE.Color =>
  new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue(name).trim());

export class GpuStage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 1, 0.1, 600);
  /** Called once if the device takes the graphics chip away, as phones do to background tabs. */
  onLost: () => void = () => {};
  readonly #host: HTMLElement;
  readonly #renderer: THREE.WebGPURenderer;
  readonly #controls: OrbitControls;
  readonly #fog = new THREE.Fog(0);
  readonly #focus = new THREE.Sphere(new THREE.Vector3(), 10);
  #wanted: THREE.Sphere | null = null;
  #frame = 0;
  #visible = false;
  #settled = true;
  #leaning = false;

  /** Rejects when the device can offer neither WebGPU nor WebGL 2. */
  static async create(host: HTMLElement, background: THREE.Color): Promise<GpuStage> {
    const renderer = new THREE.WebGPURenderer({ antialias: true, powerPreference: 'high-performance' });
    await renderer.init();
    return new GpuStage(host, renderer, background);
  }

  private constructor(host: HTMLElement, renderer: THREE.WebGPURenderer, background: THREE.Color) {
    this.#host = host;
    this.#renderer = renderer;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.onDeviceLost = (info) => {
      console.warn(`3D stopped: ${info.message}`);
      this.dispose();
      this.onLost();
    };
    host.append(renderer.domElement);

    // Fog in the background colour lets the floor fade out instead of flickering far away.
    this.scene.background = background;
    this.scene.fog = this.#fog;
    this.#fog.color = background;

    this.#controls = new OrbitControls(this.camera, renderer.domElement);
    this.#controls.enableZoom = false;
    this.#controls.enablePan = false;
    this.#controls.maxPolarAngle = Math.PI / 2 - 0.05;
    this.#controls.addEventListener('change', () => this.draw());
    this.#controls.addEventListener('start', () => (this.#leaning = false));
    // Sideways drags turn the model; up-and-down swipes still scroll the page.
    renderer.domElement.style.touchAction = 'pan-y';
  }

  /** Which graphics interface the browser ended up using. */
  get engine(): 'WebGPU' | 'WebGL 2' {
    return this.#renderer.backend instanceof THREE.WebGPUBackend ? 'WebGPU' : 'WebGL 2';
  }

  get visible(): boolean {
    return this.#visible;
  }

  show(): void {
    this.#visible = true;
    this.resize();
  }

  hide(): void {
    this.#visible = false;
  }

  /**
   * Start straight above, where the scene looks like the flat drawing, then lean
   * over. `onStep` runs with 0 to 1 so the scene can rise at the same time. If
   * the viewer grabs the model on the way, the camera is theirs from then on.
   */
  async leanIn(onStep: (t: number) => void): Promise<void> {
    this.#leaning = true;
    await tween(1500, (t) => {
      if (this.#leaning) {
        const { target } = this.#controls;
        const away = this.camera.position.distanceTo(target);
        const lean = THREE.MathUtils.lerp(0.001, 1.08, t);
        const turn = THREE.MathUtils.lerp(0, -0.42, t);
        this.camera.position.copy(target).add(new THREE.Vector3().setFromSphericalCoords(away, lean, turn));
        this.#controls.update();
      }
      onStep(t);
    }).done;
    this.#leaning = false;
  }

  resize(): void {
    const { clientWidth: width, clientHeight: height } = this.#host;
    if (!this.#visible || !width || !height) return;
    this.#renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.#aim(true);
    this.draw();
  }

  /** Ask for one new picture. Calling it many times before the next frame costs nothing. */
  draw(): void {
    if (this.#frame || !this.#visible) return;
    this.#frame = requestAnimationFrame(() => {
      this.#frame = 0;
      if (!this.#visible) return;
      if (!this.#settled) this.#aim(false);
      this.#renderer.render(this.scene, this.camera);
    });
  }

  /** Keep this sphere in frame without changing the angle the viewer chose. */
  frame(sphere: THREE.Sphere): void {
    this.#wanted = sphere;
    this.#aim(false);
  }

  dispose(): void {
    this.#visible = false;
    cancelAnimationFrame(this.#frame);
    // Disposing gives the graphics context up on purpose, which is not a loss to report.
    this.#renderer.onDeviceLost = () => {};
    this.#controls.dispose();
    this.#renderer.domElement.remove();
    this.#renderer.dispose();
  }

  #aim(jump: boolean): void {
    if (!this.#wanted) return;
    const { center, radius } = this.#wanted;
    const ease = jump ? 1 : 0.25;
    this.#focus.center.lerp(center, ease);
    this.#focus.radius += (radius - this.#focus.radius) * ease;
    this.#settled = this.#focus.center.distanceTo(center) < 0.01 && Math.abs(this.#focus.radius - radius) < 0.01;

    const half = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const narrow = Math.min(half, Math.atan(Math.tan(half) * this.camera.aspect));
    const away = (this.#focus.radius * 0.94) / Math.sin(narrow);
    const offset = this.camera.position.clone().sub(this.#controls.target);
    if (offset.lengthSq() < 1e-6) offset.set(0, 1, 0.001);
    this.#fog.near = away + this.#focus.radius * 0.8;
    this.#fog.far = away + this.#focus.radius * 3;
    this.#controls.target.copy(this.#focus.center);
    this.camera.position.copy(this.#focus.center).add(offset.setLength(away));
    this.#controls.update();
    this.draw();
  }
}
