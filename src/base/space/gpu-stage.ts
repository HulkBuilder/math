/**
 * The 3D base that every demo builds on: starting the graphics chip, matching
 * the shared camera (view3d.ts), and coping when the device takes the chip away.
 *
 * Everything runs on the visitor's own graphics chip. WebGPURenderer uses WebGPU
 * where the browser has it (Direct3D or Vulkan on NVIDIA and AMD, Metal on Mac,
 * iPhone and iPad) and switches to WebGL 2 by itself where it does not. Write
 * custom materials in TSL, Three's shading language, so they run on both.
 *
 * To make a scene, extend GpuStage, add objects to `this.scene`, and give it a
 * `draw` that ends in `this.render(view, screen)`. Fetch it with Lazy (lazy.ts),
 * because this file pulls in Three.js.
 */
import * as THREE from 'three/webgpu';
import { FIELD_OF_VIEW, pose, type Screen, type View } from './view3d';

/** Read a colour from tokens.css, so 3D and page never drift apart. */
export const css = (name: string): THREE.Color =>
  new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue(name).trim());

export class GpuStage {
  readonly scene = new THREE.Scene();
  /** Called once if the device takes the graphics chip away, as phones do to background tabs. */
  onLost: () => void = () => {};
  readonly #camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW);
  readonly #renderer: THREE.WebGPURenderer;
  #again: ReturnType<typeof setTimeout> | undefined;

  /** Start the graphics chip. Rejects when the device can offer neither WebGPU nor WebGL 2. */
  static async create<T extends GpuStage>(
    this: new (host: HTMLElement, renderer: THREE.WebGPURenderer) => T,
    host: HTMLElement,
  ): Promise<T> {
    const renderer = new THREE.WebGPURenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    await renderer.init();
    return new this(host, renderer);
  }

  /** Use `create`. A scene that extends this adds its objects here, after `super(host, renderer)`. */
  constructor(host: HTMLElement, renderer: THREE.WebGPURenderer) {
    this.#renderer = renderer;
    // The page's own colour shows through, so the scene sits on the page and not in a box.
    renderer.setClearColor(0x000000, 0);
    renderer.onDeviceLost = (info) => {
      console.warn(`3D stopped: ${info.message}`);
      this.dispose();
      this.onLost();
    };
    host.prepend(renderer.domElement);
  }

  /** Which graphics interface the browser ended up using. */
  get engine(): 'WebGPU' | 'WebGL 2' {
    return this.#renderer.backend instanceof THREE.WebGPUBackend ? 'WebGPU' : 'WebGL 2';
  }

  show(visible: boolean): void {
    if (!visible) clearTimeout(this.#again);
    this.#renderer.domElement.style.display = visible ? '' : 'none';
  }

  resize({ width, height }: { width: number; height: number }): void {
    this.#renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.#renderer.setSize(width, height);
  }

  /** Prepare all materials, so the first moving frame does not stutter. */
  async warmUp(view: View, screen: Screen): Promise<void> {
    this.#aim(view, screen);
    await this.#renderer.compileAsync(this.scene, this.#camera);
  }

  /** Draw one picture now. Call it only when something has changed. */
  protected render(view: View, screen: Screen): void {
    this.#aim(view, screen);
    const paint = () => void this.#renderer.render(this.scene, this.#camera);
    paint();
    // Safari's engine can hold a picture back until the next one is drawn, so the
    // last one is drawn once more when everything is still.
    clearTimeout(this.#again);
    this.#again = setTimeout(paint, 50);
  }

  dispose(): void {
    clearTimeout(this.#again);
    // Disposing gives the graphics context up on purpose, which is not a loss to report.
    this.#renderer.onDeviceLost = () => {};
    this.#renderer.domElement.remove();
    this.#renderer.dispose();
  }

  #aim(view: View, { width, height, middle }: Screen): void {
    const { eye, up } = pose(view);
    const camera = this.#camera;
    camera.position.set(eye.x, eye.y, eye.z);
    camera.up.set(up.x, up.y, up.z);
    camera.lookAt(view.x, 0, view.z);
    camera.aspect = width / height;
    camera.near = view.distance * 0.15;
    camera.far = view.distance * 4;
    camera.setViewOffset(width, height, width / 2 - middle.x, height / 2 - middle.y, width, height);
  }
}
