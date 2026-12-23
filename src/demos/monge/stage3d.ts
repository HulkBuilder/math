/**
 * The same three circles with a dimension added. Each circle wears a cone as
 * tall as its radius. The flat sheet through the three tips meets the floor in
 * Monge's line. Loaded only when someone asks for it.
 *
 * Everything runs on the visitor's own graphics chip. WebGPURenderer uses WebGPU
 * where the browser has it (Direct3D or Vulkan on NVIDIA and AMD, Metal on Mac,
 * iPhone and iPad) and switches to WebGL 2 by itself where it does not.
 */
import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { tween } from '../../lib/tween';
import { CIRCLE_IDS, type Circles, distance, mapOf, type Monge, PAIR_IDS, type Vec } from './geometry';

const UP = new THREE.Vector3(0, 1, 0);
/** Dots further away than this are left out when framing the view. */
const FAR = 26;

/** Grid x stays x, grid y comes towards you, and height is up. */
const place = (p: Vec, height = 0): THREE.Vector3 => new THREE.Vector3(p.x, height, p.y);

const css = (name: string): THREE.Color =>
  new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue(name).trim());

function letterSprite(letter: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ink = canvas.getContext('2d')!;
  ink.font = `700 104px ${getComputedStyle(document.documentElement).getPropertyValue('--font-display')}`;
  ink.textAlign = 'center';
  ink.textBaseline = 'middle';
  ink.fillStyle = '#fff';
  ink.fillText(letter, 64, 70);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, depthWrite: false, fog: false }));
  sprite.renderOrder = 1; // after the sheet, so letters stay on top of it
  return sprite;
}

export class Stage3D {
  readonly #host: HTMLElement;
  readonly #renderer: THREE.WebGPURenderer;
  readonly #scene = new THREE.Scene();
  readonly #fog = new THREE.Fog(0);
  readonly #camera = new THREE.PerspectiveCamera(38, 1, 0.1, 600);
  readonly #controls: OrbitControls;
  readonly #hats;
  readonly #dots;
  readonly #tangents: THREE.Mesh[];
  readonly #strings: THREE.Mesh[];
  readonly #gold: THREE.Mesh;
  readonly #sheet: THREE.Mesh<THREE.BufferGeometry>;
  readonly #sheetEdges: THREE.Mesh[];
  readonly #focus = new THREE.Sphere(new THREE.Vector3(), 10);
  #shown: { circles: Circles; monge: Monge } | null = null;
  #rise = 1;
  #frame = 0;
  #visible = false;
  #settled = true;
  #leaning = false;

  /** Rejects when the device can offer neither WebGPU nor WebGL 2. */
  static async create(host: HTMLElement): Promise<Stage3D> {
    const renderer = new THREE.WebGPURenderer({ antialias: true, powerPreference: 'high-performance' });
    await renderer.init();
    return new Stage3D(host, renderer);
  }

  /** Which graphics interface the browser ended up using. */
  get engine(): 'WebGPU' | 'WebGL 2' {
    return this.#renderer.backend instanceof THREE.WebGPUBackend ? 'WebGPU' : 'WebGL 2';
  }

  private constructor(host: HTMLElement, renderer: THREE.WebGPURenderer) {
    this.#host = host;
    this.#renderer = renderer;
    this.#renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    host.append(this.#renderer.domElement);

    const blueprint = css('--blueprint');
    const gold = css('--gold');
    this.#scene.background = blueprint;
    this.#scene.add(new THREE.HemisphereLight(0xffffff, 0x9db4e8, 2.1));
    const sun = new THREE.DirectionalLight(0xffffff, 1.7);
    sun.position.set(-6, 14, 8);
    this.#scene.add(sun);

    // Fog in the background colour lets the floor fade out instead of flickering far away.
    this.#scene.fog = this.#fog;
    this.#fog.color = blueprint;
    const gridColour = new THREE.Color('#335eac'); // the flat grid: white at 13% over the blueprint blue
    this.#scene.add(new THREE.GridHelper(120, 120, gridColour, gridColour));

    const cone = new THREE.ConeGeometry(1, 1, 72);
    cone.translate(0, 0.5, 0);
    this.#hats = mapOf(CIRCLE_IDS, (id) => {
      const hat = new THREE.Mesh(cone, new THREE.MeshLambertMaterial({ color: css(`--circle-${id.toLowerCase()}`) }));
      const letter = letterSprite(id);
      this.#scene.add(hat, letter);
      return { hat, letter };
    });

    const rod = new THREE.CylinderGeometry(1, 1, 1, 10);
    const rods = (count: number, material: THREE.Material) =>
      Array.from({ length: count }, () => {
        const mesh = new THREE.Mesh(rod, material);
        this.#scene.add(mesh);
        return mesh;
      });
    this.#tangents = rods(6, new THREE.MeshBasicMaterial({ color: 0xb9cdf7 }));
    this.#strings = rods(3, new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.#gold = rods(1, new THREE.MeshBasicMaterial({ color: gold }))[0]!;

    const ball = new THREE.SphereGeometry(1, 28, 18);
    const ballMaterial = new THREE.MeshBasicMaterial({ color: gold });
    this.#dots = PAIR_IDS.map((id) => {
      const mesh = new THREE.Mesh(ball, ballMaterial);
      this.#scene.add(mesh);
      return { id, mesh };
    });

    const sheet = new THREE.BufferGeometry();
    sheet.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
    sheet.setIndex([0, 1, 2, 0, 2, 3]);
    this.#sheet = new THREE.Mesh(
      sheet,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }),
    );
    // Corners move every frame, so a cached bounding sphere would hide the sheet by mistake.
    this.#sheet.frustumCulled = false;
    this.#scene.add(this.#sheet);
    this.#sheetEdges = rods(4, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 }));

    this.#controls = new OrbitControls(this.#camera, this.#renderer.domElement);
    this.#controls.enableZoom = false;
    this.#controls.enablePan = false;
    this.#controls.maxPolarAngle = Math.PI / 2 - 0.05;
    this.#controls.addEventListener('change', () => this.#requestFrame());
    this.#controls.addEventListener('start', () => (this.#leaning = false));
    // Sideways drags turn the model; up-and-down swipes still scroll the page.
    this.#renderer.domElement.style.touchAction = 'pan-y';
  }

  /** Start from the flat view, straight above, then lean over as the hats rise. */
  async show(): Promise<void> {
    this.#visible = true;
    this.resize();
    this.#aim(true);
    this.#leaning = true;
    await tween(1500, (t) => {
      this.#rise = Math.max(0.001, t);
      if (this.#leaning) {
        const { target } = this.#controls;
        const away = this.#camera.position.distanceTo(target);
        const lean = THREE.MathUtils.lerp(0.001, 1.08, t);
        const turn = THREE.MathUtils.lerp(0, -0.42, t);
        this.#camera.position.copy(target).add(new THREE.Vector3().setFromSphericalCoords(away, lean, turn));
        this.#controls.update();
      }
      this.#rebuild();
    }).done;
    this.#leaning = false;
  }

  hide(): void {
    this.#visible = false;
  }

  resize(): void {
    const { clientWidth: width, clientHeight: height } = this.#host;
    if (!this.#visible || !width || !height) return;
    this.#renderer.setSize(width, height);
    this.#camera.aspect = width / height;
    this.#camera.updateProjectionMatrix();
    this.#aim(true);
    this.#requestFrame();
  }

  update(circles: Circles, monge: Monge): void {
    this.#shown = { circles, monge };
    if (!this.#visible) return;
    this.#rebuild();
    this.#aim(false);
  }

  #requestFrame(): void {
    if (this.#frame || !this.#visible) return;
    this.#frame = requestAnimationFrame(() => {
      this.#frame = 0;
      if (!this.#settled) this.#aim(false);
      this.#renderer.render(this.#scene, this.#camera);
    });
  }

  /** Keep the whole scene in frame without changing the angle the viewer chose. */
  #aim(jump: boolean): void {
    if (!this.#shown) return;
    const { circles, monge } = this.#shown;
    const middle = { x: (circles.A.x + circles.B.x + circles.C.x) / 3, y: (circles.A.y + circles.B.y + circles.C.y) / 3 };
    const box = new THREE.Box3();
    for (const id of CIRCLE_IDS) {
      const { r } = circles[id];
      box.expandByPoint(place(circles[id]).add(new THREE.Vector3(-r, 0, -r)));
      box.expandByPoint(place(circles[id]).add(new THREE.Vector3(r, r, r)));
    }
    for (const id of PAIR_IDS) {
      const { point } = monge.wraps[id];
      if (point && distance(point, middle) < FAR) box.expandByPoint(place(point));
    }
    const wanted = box.getBoundingSphere(new THREE.Sphere());
    const ease = jump ? 1 : 0.25;
    this.#focus.center.lerp(wanted.center, ease);
    this.#focus.radius += (wanted.radius - this.#focus.radius) * ease;
    this.#settled =
      this.#focus.center.distanceTo(wanted.center) < 0.01 && Math.abs(this.#focus.radius - wanted.radius) < 0.01;

    const half = THREE.MathUtils.degToRad(this.#camera.fov / 2);
    const narrow = Math.min(half, Math.atan(Math.tan(half) * this.#camera.aspect));
    const away = (this.#focus.radius * 0.94) / Math.sin(narrow);
    const offset = this.#camera.position.clone().sub(this.#controls.target);
    if (offset.lengthSq() < 1e-6) offset.set(0, 1, 0.001);
    this.#fog.near = away + this.#focus.radius * 0.8;
    this.#fog.far = away + this.#focus.radius * 3;
    this.#controls.target.copy(this.#focus.center);
    this.#camera.position.copy(this.#focus.center).add(offset.setLength(away));
    this.#controls.update();
    this.#requestFrame();
  }

  #rebuild(): void {
    if (!this.#shown) return;
    const { circles, monge } = this.#shown;
    const thin = 0.05;

    for (const id of CIRCLE_IDS) {
      const circle = circles[id];
      const { hat, letter } = this.#hats[id];
      hat.position.copy(place(circle, 0.01));
      hat.scale.set(circle.r, circle.r * this.#rise, circle.r);
      letter.position.copy(place(circle, circle.r * this.#rise + 0.75));
      letter.scale.setScalar(1.3);
    }

    PAIR_IDS.forEach((id, index) => {
      const { larger, point, tangents, direction } = monge.wraps[id];
      const end = point && distance(point, circles[larger]) < 200 ? point : null;
      [0, 1].forEach((side) => {
        const rod = this.#tangents[index * 2 + side]!;
        const tangent = tangents?.[side];
        rod.visible = !!tangent;
        if (!tangent) return;
        const to = end ?? { x: tangent.onLarger.x + direction.x * 60, y: tangent.onLarger.y + direction.y * 60 };
        this.#span(rod, place(tangent.onLarger, 0.03), place(to, 0.03), thin * 0.7);
      });
      const string = this.#strings[index]!;
      const tip = place(circles[larger], circles[larger].r * this.#rise);
      const to = end ? place(end) : tip.clone().add(place(direction).multiplyScalar(60));
      this.#span(string, tip, to, thin * 0.8);
      const dot = this.#dots[index]!.mesh;
      dot.visible = !!end;
      if (end) dot.position.copy(place(end));
      dot.scale.setScalar(0.28);
    });

    this.#layLine(circles, monge);
    this.#requestFrame();
  }

  #layLine(circles: Circles, monge: Monge): void {
    const tips = CIRCLE_IDS.map((id) => place(circles[id], circles[id].r * this.#rise));
    const highest = tips.reduce((a, b) => (b.y > a.y ? b : a));
    this.#gold.visible = !!monge.line;

    if (!monge.line) {
      // Three hats of one height: the sheet lies level and never comes down.
      const box = new THREE.Box3().setFromPoints(tips).expandByScalar(2.5);
      const { min, max } = box;
      this.#setSheet([
        new THREE.Vector3(min.x, highest.y, min.z),
        new THREE.Vector3(max.x, highest.y, min.z),
        new THREE.Vector3(max.x, highest.y, max.z),
        new THREE.Vector3(min.x, highest.y, max.z),
      ]);
      return;
    }

    const through = place(monge.line.through);
    const along = place(monge.line.direction);
    const position = (p: THREE.Vector3) => p.clone().sub(through).dot(along);
    const near = PAIR_IDS.flatMap((id) => {
      const { point } = monge.wraps[id];
      return point && distance(point, circles.A) < 40 ? [place(point)] : [];
    });
    const places = [...tips, ...near].map(position);
    const low = Math.min(...places) - 2;
    const high = Math.max(...places) + 2;
    this.#span(
      this.#gold,
      through.clone().addScaledVector(along, low - 40),
      through.clone().addScaledVector(along, high + 40),
      0.09,
    );

    const foot = through.clone().addScaledVector(along, position(highest));
    const slope = highest.clone().sub(foot);
    const start = Math.max(0, 1 - 40 / slope.length());
    const corner = (s: number, t: number) => through.clone().addScaledVector(along, s).addScaledVector(slope, t);
    this.#setSheet([corner(low, start), corner(high, start), corner(high, 1.12), corner(low, 1.12)]);
  }

  #setSheet(corners: THREE.Vector3[]): void {
    const positions = this.#sheet.geometry.getAttribute('position');
    corners.forEach((corner, index) => positions.setXYZ(index, corner.x, corner.y + 0.02, corner.z));
    positions.needsUpdate = true;
    corners.forEach((corner, index) => this.#span(this.#sheetEdges[index]!, corner, corners[(index + 1) % 4]!, 0.025));
  }

  #span(rod: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3, radius: number): void {
    const gap = to.clone().sub(from);
    const length = Math.max(gap.length(), 1e-6);
    rod.position.copy(from).addScaledVector(gap, 0.5);
    rod.quaternion.setFromUnitVectors(UP, gap.divideScalar(length));
    rod.scale.set(radius, length, radius);
  }
}
