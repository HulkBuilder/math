import type { GpuStage } from './gpu-stage';

/**
 * A 3D scene that is fetched the first time someone wants to see it, so the
 * flat looks never wait for Three.js. If the device takes the graphics chip
 * away, the scene is forgotten and can be fetched again.
 */
export class Lazy<T extends GpuStage> {
  readonly #fetch: () => Promise<T>;
  #loading: Promise<T> | null = null;
  #scene: T | null = null;

  constructor(fetch: () => Promise<T>) {
    this.#fetch = fetch;
  }

  /** The scene, once it can draw. */
  get scene(): T | null {
    return this.#scene;
  }

  /** `prepare` runs once, before the scene is used. Rejects when there is no graphics chip. */
  async load(prepare: (scene: T) => Promise<void> | void, onLost: () => void): Promise<void> {
    this.#loading ??= this.#fetch();
    try {
      const scene = await this.#loading;
      if (this.#scene === scene) return;
      scene.onLost = () => {
        this.#scene = this.#loading = null;
        onLost();
      };
      await prepare(scene);
      this.#scene = scene;
    } catch (error) {
      this.#loading = null;
      throw error;
    }
  }
}
