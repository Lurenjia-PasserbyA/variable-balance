import * as THREE from 'three';
import type { EngineView, GameAction, ItemView, Settings, Side } from '../types';
import { blockLetter } from '../game/util';

const EYE_HEIGHT = 1.68;
const PIVOT_Y = 2.02;
const TABLE_Y = 0.95;
const PLAYER_RADIUS = 0.34;
const ROOM = { minX: -7.65, maxX: 7.65, minZ: -5.65, maxZ: 5.65 };
const CONSOLE_BASE = new THREE.Vector3(1.55, TABLE_Y, 0.62);

const COLLIDERS = [
  { minX: -2.45, maxX: 2.45, minZ: -1.5, maxZ: 1.5 }, // central balance table
  { minX: -5.75, maxX: -0.75, minZ: -4.85, maxZ: -3.75 }, // weight cabinet
  { minX: 0.75, maxX: 5.75, minZ: -4.85, maxZ: -3.75 }, // variable cabinet
  { minX: 3.35, maxX: 5.25, minZ: 0.975, maxZ: 2.125 }, // op / gate cart
  { minX: -5.25, maxX: -3.35, minZ: 0.88, maxZ: 2.32 }, // weighing table
];

interface Station {
  name: string;
  pos: [number, number];
  target: [number, number, number];
}

const STATIONS: Station[] = [
  { name: '天平全景', pos: [0, 4.75], target: [0, 1.7, 0] },
  { name: '左盘 · 砝码架', pos: [-3.0, -1.05], target: [-1.5, 1.38, 0.3] },
  { name: '右盘 · 变量架', pos: [3.25, -1.75], target: [1.65, 1.38, -0.15] },
  { name: '中央运算台', pos: [2.85, 3.25], target: [1.65, 1.38, 0.72] },
];

const PALETTE = {
  ink: 0x23324a,
  cream: 0xfff7e6,
  teal: 0x1fc8b6,
  tealDark: 0x128b92,
  yellow: 0xffc83d,
  coral: 0xff6b6b,
  purple: 0x7c5cff,
  sky: 0xbfe9ef,
  orange: 0xff9147,
  green: 0x35c96e,
  wood: 0xf2b56a,
  woodDark: 0xd58a45,
};

interface HitTarget {
  id: string;
  hitbox: THREE.Mesh;
  prompt: string;
  action?: GameAction;
  kind?: 'normal' | 'arm' | 'pan' | 'weigh_panel' | 'console_slot';
  side?: Side;
  ringScale?: number;
}

export interface SceneCallbacks {
  getView: () => EngineView | null;
  onAction: (action: GameAction) => void;
  onPrompt: (prompt: string | null) => void;
  onPause: () => void;
  onOpenWeigh: () => void;
}

function material(color: number, opts: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.66, metalness: 0.04, ...opts });
}

function fmt(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function drawRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function canvasTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function weightColor(mass: number): number {
  if (mass <= 1) return 0xff7a90;
  if (mass <= 2) return 0xffa94d;
  if (mass <= 4) return 0x2ec4b6;
  if (mass <= 6) return 0x6c8cff;
  if (mass <= 9) return 0xb06cff;
  return 0xff6b6b;
}

function blockColor(index: number): number {
  return [0x4dabf7, 0x38d9a9, 0xffa94d, 0xff8787, 0x9775fa, 0x66d9e8, 0xfcc419, 0x63e6be][index % 8];
}

function blockLetterLocal(index: number): string {
  return blockLetter(index);
}

export class GameScene {
  private container: HTMLElement;
  private callbacks: SceneCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();
  private raf = 0;
  private resizeObserver: ResizeObserver;

  private staticGroup = new THREE.Group();
  private dynamicGroup = new THREE.Group();
  private weighGroup = new THREE.Group();
  private hitMaterial: THREE.Material | null = null;
  private targets: HitTarget[] = [];
  private hovered: HitTarget | null = null;
  private lastPrompt: string | null = null;
  private highlightRing: THREE.Mesh;

  private view: EngineView | null = null;
  private stateSig = '';
  private settings: Settings;
  private inputEnabled = true;
  private isTouch = false;
  private pointerLocked = false;
  private wasLocked = false;
  private suppressPause = false;
  private disposing = false;

  private playerPos = new THREE.Vector3(0, EYE_HEIGHT, 4.95);
  private yaw = 0;
  private pitch = 0;
  private velocity = new THREE.Vector3();
  private verticalVel = 0;
  private onGround = true;
  private keys = new Set<string>();
  private touchMove = { x: 0, y: 0 };
  private touchLookId: number | null = null;
  private touchLast = { x: 0, y: 0 };
  private touchStart = { x: 0, y: 0 };
  private touchMoved = false;
  private dragging = false;
  private dragDistance = 0;
  private lastMouse = { x: 0, y: 0 };
  private lastPointerNdc = { x: 0, y: 0 };
  private raycaster = new THREE.Raycaster();
  private pointerDownOnCanvas = false;
  private suppressNextClick = false;

  private beamGroup: THREE.Group | null = null;
  private panGroups: { left: THREE.Group; right: THREE.Group } | null = null;
  private panOffsets = { left: -1.0, right: 1.0 };
  private currentTilt = 0;
  private targetTilt = 0;
  private heldMesh: THREE.Object3D | null = null;
  private holdDist = 0.8;
  private holdSpin = 0;
  private bobTime = 0;

  constructor(container: HTMLElement, settings: Settings, callbacks: SceneCallbacks) {
    this.container = container;
    this.settings = { ...settings };
    this.callbacks = callbacks;
    this.isTouch = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9edfe6);
    this.scene.add(this.staticGroup, this.dynamicGroup, this.weighGroup);

    this.camera = new THREE.PerspectiveCamera(this.settings.fov, 1, 0.05, 60);
    this.camera.rotation.order = 'YXZ';

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.domElement.className = 'game-canvas';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.highlightRing = new THREE.Mesh(
      new THREE.RingGeometry(0.82, 1.0, 40),
      new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthTest: false, depthWrite: false }),
    );
    this.highlightRing.renderOrder = 999;
    this.highlightRing.visible = false;
    this.scene.add(this.highlightRing);

    this.buildStaticScene();
    this.applyRenderSettings();
    this.setupListeners();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.setPose(STATIONS[0].pos, STATIONS[0].target);
    this.animate();
  }

  // ---------------- public API ----------------

  updateView(view: EngineView): void {
    if (this.disposing) return;
    this.view = view;
    this.weighGroup.visible = view.level.hasWeigh;
    const sig = JSON.stringify({
      l: view.level.id,
      i: view.state.items,
      h: view.state.held,
      la: view.state.leftArm,
      ra: view.state.rightArm,
      cm: view.state.consoleMode,
      cs: view.state.consoleSlot,
      g: view.state.gates,
      p: view.state.program,
      w: view.state.weigh,
      r: view.state.revealed,
      s: view.state.solved,
    });
    if (sig !== this.stateSig || this.dynamicGroup.children.length === 0) {
      this.stateSig = sig;
      this.rebuildDynamic(view);
    }
    this.targetTilt = view.balance.tilt;
    if (this.settings.reduceMotion) this.currentTilt = this.targetTilt;
  }

  applySettings(settings: Settings): void {
    const wasAux = this.settings.auxiliary;
    this.settings = { ...settings };
    this.camera.fov = this.fovForAspect(this.camera.aspect);
    this.camera.updateProjectionMatrix();
    this.applyRenderSettings();
    if (settings.auxiliary && !wasAux && this.inputEnabled) {
      this.setStation(0);
      this.releasePointer();
    }
  }

  setInputEnabled(enabled: boolean): void {
    this.inputEnabled = enabled;
    if (!enabled) {
      this.keys.clear();
      this.velocity.set(0, 0, 0);
      this.touchMove.x = 0;
      this.touchMove.y = 0;
      this.releasePointer();
      this.setPrompt(null);
    }
  }

  setAuxiliaryActive(active: boolean): void {
    this.settings.auxiliary = active;
    if (active) {
      this.setStation(0);
      this.releasePointer();
    }
  }

  setStation(index: number): void {
    const station = STATIONS[Math.max(0, Math.min(STATIONS.length - 1, index))];
    this.setPose(station.pos, station.target);
    this.velocity.set(0, 0, 0);
    this.verticalVel = 0;
    this.onGround = true;
  }

  setTouchMove(x: number, y: number): void {
    this.touchMove.x = Math.max(-1, Math.min(1, x));
    this.touchMove.y = Math.max(-1, Math.min(1, y));
  }

  interactFromButton(): void {
    if (!this.inputEnabled) return;
    this.updateRaycast();
    this.interact();
  }

  rotateHeld(): void {
    this.holdSpin += Math.PI / 2;
  }

  dropHeld(): void {
    if (this.inputEnabled && this.view?.state.held) {
      this.callbacks.onAction({ type: 'return_home' });
    }
  }

  releasePointer(): void {
    if (typeof document !== 'undefined' && document.pointerLockElement === this.renderer.domElement) {
      this.suppressPause = true;
      document.exitPointerLock();
    }
  }

  dispose(): void {
    this.disposing = true;
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    this.removeListeners();
    this.disposeGroup(this.dynamicGroup);
    this.disposeGroup(this.staticGroup);
    this.disposeGroup(this.weighGroup);
    this.highlightRing.geometry.dispose();
    (this.highlightRing.material as THREE.Material).dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  // ---------------- listeners ----------------

  private setupListeners(): void {
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointercancel', this.onPointerUp);
    el.addEventListener('click', this.onCanvasClick);
    el.addEventListener('wheel', this.onWheel, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('mousemove', this.onLockedMouseMove);
    document.addEventListener('mousedown', this.onDocumentMouseDown);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  private removeListeners(): void {
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('pointercancel', this.onPointerUp);
    el.removeEventListener('click', this.onCanvasClick);
    el.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('mousemove', this.onLockedMouseMove);
    document.removeEventListener('mousedown', this.onDocumentMouseDown);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
  }

  private onCanvasClick = (e: MouseEvent): void => {
    if (!this.inputEnabled || this.settings.auxiliary || this.isTouch) return;
    if (this.pointerLocked) return;
    if (this.suppressNextClick) {
      this.suppressNextClick = false;
      return;
    }
    const el = this.renderer.domElement as HTMLCanvasElement & { requestPointerLock?: () => Promise<void> | void };
    if (typeof el.requestPointerLock === 'function') {
      try {
        this.suppressPause = false;
        const result = el.requestPointerLock();
        if (result && typeof (result as Promise<void>).catch === 'function') {
          (result as Promise<void>).catch(() => undefined);
        }
      } catch {
        // Pointer lock is optional; drag-look + E still works.
      }
    }
    void e;
  };

  private onPointerLockChange = (): void => {
    const locked = document.pointerLockElement === this.renderer.domElement;
    if (locked) {
      this.pointerLocked = true;
      this.wasLocked = true;
      return;
    }
    const had = this.wasLocked;
    this.pointerLocked = false;
    this.wasLocked = false;
    if (had && this.inputEnabled && !this.settings.auxiliary && !this.suppressPause) {
      this.callbacks.onPause();
    }
    this.suppressPause = false;
  };

  private onLockedMouseMove = (e: MouseEvent): void => {
    if (!this.pointerLocked || !this.inputEnabled) return;
    const sens = 0.0021 * this.settings.sensitivity;
    this.yaw -= e.movementX * sens;
    const dy = e.movementY * sens * (this.settings.invertY ? -1 : 1);
    this.pitch = Math.max(-1.32, Math.min(1.32, this.pitch - dy));
  };

  private onDocumentMouseDown = (e: MouseEvent): void => {
    if (!this.pointerLocked || !this.inputEnabled) return;
    if (e.button !== 0) return;
    this.updateRaycast();
    this.interact();
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (!this.inputEnabled) return;
    if (this.pointerLocked) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.lastPointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.lastPointerNdc.y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    if (e.pointerType === 'touch') {
      this.touchStart = { x: e.clientX, y: e.clientY };
      this.touchMoved = false;
      if (e.clientX > rect.left + rect.width * 0.42) {
        this.touchLookId = e.pointerId;
        this.touchLast = { x: e.clientX, y: e.clientY };
        this.renderer.domElement.setPointerCapture?.(e.pointerId);
      }
      return;
    }
    this.pointerDownOnCanvas = true;
    this.dragging = true;
    this.dragDistance = 0;
    this.lastMouse = { x: e.clientX, y: e.clientY };
    this.lastPointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.lastPointerNdc.y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    this.renderer.domElement.setPointerCapture?.(e.pointerId);
  };

  private onPointerMove = (e: PointerEvent): void => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.lastPointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.lastPointerNdc.y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    if (e.pointerType === 'touch') {
      if (Math.abs(e.clientX - this.touchStart.x) + Math.abs(e.clientY - this.touchStart.y) > 16) this.touchMoved = true;
      if (this.touchLookId === e.pointerId && this.inputEnabled) {
        const dx = e.clientX - this.touchLast.x;
        const dy = e.clientY - this.touchLast.y;
        this.touchLast = { x: e.clientX, y: e.clientY };
        const sens = 0.0042 * this.settings.sensitivity;
        this.yaw -= dx * sens;
        this.pitch = Math.max(-1.32, Math.min(1.32, this.pitch - dy * sens * (this.settings.invertY ? -1 : 1)));
      }
      return;
    }
    if (this.pointerLocked) return;
    if (this.dragging && this.inputEnabled) {
      const dx = e.clientX - this.lastMouse.x;
      const dy = e.clientY - this.lastMouse.y;
      this.lastMouse = { x: e.clientX, y: e.clientY };
      this.dragDistance += Math.abs(dx) + Math.abs(dy);
      const sens = 0.0032 * this.settings.sensitivity;
      this.yaw -= dx * sens;
      this.pitch = Math.max(-1.32, Math.min(1.32, this.pitch - dy * sens * (this.settings.invertY ? -1 : 1)));
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') {
      if (this.touchLookId === e.pointerId) this.touchLookId = null;
      if (this.inputEnabled && !this.touchMoved) {
        // A tap without dragging interacts with whatever is under the finger.
        this.updateRaycast(true);
        this.interact();
      }
      this.touchMoved = false;
      return;
    }
    if (!this.dragging) return;
    this.dragging = false;
    this.pointerDownOnCanvas = false;
    if (this.dragDistance >= 7) this.suppressNextClick = true;
    try {
      this.renderer.domElement.releasePointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
    if (this.pointerLocked || !this.inputEnabled) return;
    if (this.dragDistance < 7) {
      this.updateRaycast();
      this.interact();
    }
  };

  private onWheel = (e: WheelEvent): void => {
    if (!this.inputEnabled) return;
    e.preventDefault();
    if (this.hovered && this.hovered.kind === 'arm' && !this.view?.state.held) {
      const side = this.hovered.side;
      if (side) {
        const delta = e.deltaY > 0 ? -1 : 1;
        this.callbacks.onAction({ type: 'adjust_arm', side, delta });
      }
      return;
    }
    if (this.view?.state.held) {
      this.holdDist = Math.max(0.5, Math.min(1.15, this.holdDist - e.deltaY * 0.00045));
      return;
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.inputEnabled) return;
    if (this.isTypingTarget(e.target)) return;
    const key = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift', ' '].includes(key)) {
      this.keys.add(key);
      if (key === ' ' || key.startsWith('arrow')) e.preventDefault();
      return;
    }
    if (key === 'e') {
      e.preventDefault();
      this.interactFromButton();
      return;
    }
    if (key === 'r') {
      this.holdSpin += Math.PI / 2;
      return;
    }
    if (key === 'q') {
      if (this.view?.state.held) {
        this.callbacks.onAction({ type: 'return_home' });
      }
      return;
    }
    if (['1', '2', '3', '4'].includes(key) && (this.settings.auxiliary || this.isTouch)) {
      this.setStation(Number(key) - 1);
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.key.toLowerCase());
  };

  private onWindowBlur = (): void => {
    this.keys.clear();
    this.touchMove = { x: 0, y: 0 };
  };

  private isTypingTarget(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null;
    if (!el || !el.tagName) return false;
    const tag = el.tagName.toLowerCase();
    return tag === 'input' || tag === 'textarea' || el.isContentEditable;
  }

  // ---------------- loop & movement ----------------

  private animate = (): void => {
    if (this.disposing) return;
    this.raf = requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, this.clock.getDelta());
    this.updateMovement(dt);
    const tiltLerp = this.settings.reduceMotion ? 1 : 1 - Math.exp(-9 * dt);
    this.currentTilt += (this.targetTilt - this.currentTilt) * tiltLerp;
    this.updateTiltGeometry();
    this.updateHeld(dt);
    this.scene.updateMatrixWorld();
    this.camera.updateMatrixWorld();
    this.updateRaycast();
    this.updateHighlight();
    this.renderer.render(this.scene, this.camera);
  };

  private updateMovement(dt: number): void {
    if (!this.inputEnabled) return;
    const forwardInput = (this.keys.has('w') || this.keys.has('arrowup') ? 1 : 0) - (this.keys.has('s') || this.keys.has('arrowdown') ? 1 : 0);
    const rightInput = (this.keys.has('d') || this.keys.has('arrowright') ? 1 : 0) - (this.keys.has('a') || this.keys.has('arrowleft') ? 1 : 0);
    let moveX = rightInput + this.touchMove.x;
    let moveZ = forwardInput - this.touchMove.y;
    const aux = this.settings.auxiliary;
    if (aux) {
      moveX = 0;
      moveZ = 0;
    }
    const len = Math.hypot(moveX, moveZ);
    if (len > 1) {
      moveX /= len;
      moveZ /= len;
    }
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const running = this.keys.has('shift') && !this.isTouch;
    const maxSpeed = running ? 6.0 : 4.3;
    const wishX = (forward.x * moveZ + right.x * moveX) * maxSpeed;
    const wishZ = (forward.z * moveZ + right.z * moveX) * maxSpeed;
    const accel = len > 0.01 ? 15 : 11;
    const blend = 1 - Math.exp(-accel * dt);
    this.velocity.x += (wishX - this.velocity.x) * blend;
    this.velocity.z += (wishZ - this.velocity.z) * blend;

    this.playerPos.x += this.velocity.x * dt;
    this.playerPos.z += this.velocity.z * dt;
    this.resolveCollisions();

    if (!aux) {
      if (this.keys.has(' ') && this.onGround) {
        this.verticalVel = 4.5;
        this.onGround = false;
      }
      if (!this.onGround) {
        this.verticalVel -= 12.5 * dt;
        this.playerPos.y += this.verticalVel * dt;
        if (this.playerPos.y <= EYE_HEIGHT) {
          this.playerPos.y = EYE_HEIGHT;
          this.verticalVel = 0;
          this.onGround = true;
        }
      } else {
        this.playerPos.y = EYE_HEIGHT;
      }
    } else {
      this.playerPos.y = EYE_HEIGHT;
    }

    const speed = Math.hypot(this.velocity.x, this.velocity.z);
    const moving = speed > 0.3 && this.onGround;
    if (moving) this.bobTime += dt * (running ? 11 : 8);
    const bobAmplitude = this.settings.reduceMotion ? 0 : moving ? 0.022 : 0;
    const bob = Math.sin(this.bobTime) * bobAmplitude;
    this.camera.position.set(this.playerPos.x, this.playerPos.y + bob, this.playerPos.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0);
    this.camera.updateMatrixWorld();
  }

  private resolveCollisions(): void {
    this.playerPos.x = Math.max(ROOM.minX, Math.min(ROOM.maxX, this.playerPos.x));
    this.playerPos.z = Math.max(ROOM.minZ, Math.min(ROOM.maxZ, this.playerPos.z));
    const p = this.playerPos;
    for (const box of COLLIDERS) {
      const minX = box.minX - PLAYER_RADIUS;
      const maxX = box.maxX + PLAYER_RADIUS;
      const minZ = box.minZ - PLAYER_RADIUS;
      const maxZ = box.maxZ + PLAYER_RADIUS;
      if (p.x > minX && p.x < maxX && p.z > minZ && p.z < maxZ) {
        const dLeft = p.x - minX;
        const dRight = maxX - p.x;
        const dNear = p.z - minZ;
        const dFar = maxZ - p.z;
        const m = Math.min(dLeft, dRight, dNear, dFar);
        if (m === dLeft) p.x = minX;
        else if (m === dRight) p.x = maxX;
        else if (m === dNear) p.z = minZ;
        else p.z = maxZ;
      }
    }
  }

  private setPose(pos: [number, number], target: [number, number, number]): void {
    this.playerPos.set(pos[0], EYE_HEIGHT, pos[1]);
    const dx = target[0] - pos[0];
    const dy = target[1] - EYE_HEIGHT;
    const dz = target[2] - pos[1];
    const horiz = Math.max(0.001, Math.hypot(dx, dz));
    this.yaw = Math.atan2(-dx, -dz);
    this.pitch = Math.atan2(dy, horiz);
    this.camera.position.copy(this.playerPos);
    this.camera.rotation.set(this.pitch, this.yaw, 0);
    this.velocity.set(0, 0, 0);
  }

  // ---------------- raycast & interaction ----------------

  private updateRaycast(usePointer = false): void {
    const ndc = usePointer || (this.settings.auxiliary && !this.isTouch) ? this.lastPointerNdc : { x: 0, y: 0 };
    this.raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), this.camera);
    this.raycaster.far = 50;
    const meshes = this.targets.map((t) => t.hitbox);
    if (meshes.length === 0) {
      this.setHovered(null);
      return;
    }
    const hits = this.raycaster.intersectObjects(meshes, false);
    const maxReach = this.settings.auxiliary || this.isTouch ? 5.7 : 4.9;
    let found: HitTarget | null = null;
    for (const hit of hits) {
      if (hit.distance > maxReach) continue;
      const target = this.targets.find((t) => t.hitbox === hit.object);
      if (target) {
        found = target;
        break;
      }
    }
    this.setHovered(found);
  }

  private setHovered(target: HitTarget | null): void {
    this.hovered = target;
    this.setPrompt(target ? target.prompt : null);
  }

  private setPrompt(prompt: string | null): void {
    if (prompt !== this.lastPrompt) {
      this.lastPrompt = prompt;
      this.callbacks.onPrompt(prompt);
    }
  }

  private updateHighlight(): void {
    if (!this.hovered) {
      this.highlightRing.visible = false;
      return;
    }
    const pos = new THREE.Vector3();
    this.hovered.hitbox.getWorldPosition(pos);
    this.highlightRing.position.copy(pos);
    this.highlightRing.quaternion.copy(this.camera.quaternion);
    this.highlightRing.scale.setScalar((this.hovered.ringScale ?? 1) * 0.24);
    this.highlightRing.visible = true;
  }

  private interact(): void {
    if (!this.inputEnabled || !this.hovered) return;
    const target = this.hovered;
    if (target.kind === 'weigh_panel') {
      this.callbacks.onOpenWeigh();
      return;
    }
    if (target.action) {
      this.callbacks.onAction(target.action);
    }
  }

  // ---------------- dynamic scene ----------------

  private rebuildDynamic(view: EngineView): void {
    this.disposeGroup(this.dynamicGroup);
    this.targets = [];
    this.hovered = null;
    this.setPrompt(null);
    this.beamGroup = null;
    this.panGroups = null;
    this.heldMesh = null;
    if (this.hitMaterial) this.hitMaterial.dispose();
    this.hitMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });

    this.buildBalance(view);
    this.buildConsole(view);
    this.buildHomeItems(view);
    this.buildHeldItem(view);
    this.updateTiltGeometry();
    this.updateHeld(0.016);
  }

  private addTarget(
    hitbox: THREE.Mesh,
    prompt: string,
    action: GameAction | undefined,
    opts: { kind?: HitTarget['kind']; side?: Side; ringScale?: number } = {},
  ): void {
    hitbox.material = this.hitMaterial!;
    hitbox.renderOrder = 10;
    hitbox.frustumCulled = false;
    this.targets.push({
      id: `${this.targets.length}`,
      hitbox,
      prompt,
      action,
      kind: opts.kind ?? 'normal',
      side: opts.side,
      ringScale: opts.ringScale ?? 1,
    });
  }

  private sphereHit(radius: number): THREE.Mesh {
    return new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 8), this.hitMaterial!);
  }

  private buildBalance(view: EngineView): void {
    const beam = new THREE.Group();
    beam.position.set(0, PIVOT_Y, 0);
    this.dynamicGroup.add(beam);
    this.beamGroup = beam;

    const beamMat = material(PALETTE.yellow, { roughness: 0.45 });
    const beamMesh = new THREE.Mesh(new THREE.BoxGeometry(2.96, 0.085, 0.13), beamMat);
    beamMesh.castShadow = true;
    beam.add(beamMesh);
    const pivot = new THREE.Mesh(new THREE.SphereGeometry(0.115, 24, 16), material(PALETTE.tealDark, { roughness: 0.35 }));
    pivot.castShadow = true;
    beam.add(pivot);
    for (const x of [-1.45, 1.45]) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), material(PALETTE.coral));
      cap.position.x = x;
      beam.add(cap);
    }
    // decorative tick marks along the beam
    for (let i = -4; i <= 4; i++) {
      if (i === 0) continue;
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.11, 0.14), material(PALETTE.ink));
      tick.position.set(i * 0.28, 0, 0);
      beam.add(tick);
    }

    const leftX = -(0.5 + view.balance.leftArm * 0.4);
    const rightX = 0.5 + view.balance.rightArm * 0.4;
    this.panOffsets = { left: leftX, right: rightX };
    const leftPan = this.createPan('left');
    const rightPan = this.createPan('right');
    this.dynamicGroup.add(leftPan, rightPan);
    this.panGroups = { left: leftPan, right: rightPan };

    // Arm knobs on the beam (E cycles, wheel nudges ±0.5 m).
    (['left', 'right'] as Side[]).forEach((side) => {
      const arm = side === 'left' ? view.balance.leftArm : view.balance.rightArm;
      const knob = new THREE.Group();
      knob.position.set(side === 'left' ? -0.46 : 0.46, 0.11, 0.07);
      const knobMesh = new THREE.Mesh(new THREE.SphereGeometry(0.085, 20, 14), material(PALETTE.yellow, { emissive: 0x664400, emissiveIntensity: 0.15 }));
      knobMesh.castShadow = true;
      knob.add(knobMesh);
      const tag = this.makeSprite(`${side === 'left' ? 'L' : 'R'} ${arm.toFixed(1)}m`, { bg: '#23324a', fg: '#ffc83d', scale: 0.72 });
      tag.position.set(0, 0.24, 0);
      knob.add(tag);
      beam.add(knob);
      let next = arm + 0.5;
      let delta = 1;
      if (next > 2.001) {
        next = 0.5;
        delta = -3;
      }
      const hit = this.sphereHit(0.17);
      hit.position.copy(knob.position);
      beam.add(hit);
      this.addTarget(hit, `E 循环${side === 'left' ? '左' : '右'}力臂（${arm.toFixed(1)} → ${next.toFixed(1)} m）· 滚轮 ±0.5`, { type: 'adjust_arm', side, delta }, {
        kind: 'arm',
        side,
        ringScale: 0.9,
      });
    });

    const heldItem = view.state.held ? view.state.items.find((it) => it.id === view.state.held) : null;
    const canPlaceOnPan = Boolean(heldItem) && heldItem!.kind !== 'op' && heldItem!.kind !== 'weigh_block';

    if (canPlaceOnPan) {
      (['left', 'right'] as Side[]).forEach((side) => {
        const pan = side === 'left' ? leftPan : rightPan;
        const hit = this.sphereHit(0.46);
        hit.position.set(0, 0.22, 0);
        pan.add(hit);
        this.addTarget(hit, `E 放到${side === 'left' ? '左' : '右'}托盘`, { type: 'place_pan', side }, { kind: 'pan', side, ringScale: 2.2 });
      });
    }

    // Items sitting on the pans.
    const counts = { left: 0, right: 0 };
    for (const item of view.state.items) {
      if (item.id === view.state.held) continue;
      if (item.loc !== 'left' && item.loc !== 'right') continue;
      const side = item.loc as Side;
      const pan = side === 'left' ? leftPan : rightPan;
      const idx = counts[side]++;
      const [lx, ly, lz] = panLayout(idx);
      const mesh = this.createItemMesh(item, view);
      mesh.scale.setScalar(0.9);
      mesh.position.set(lx, ly, lz);
      pan.add(mesh);
      const hit = this.sphereHit(0.17);
      hit.position.set(lx, ly + 0.01, lz);
      pan.add(hit);
      this.addTarget(hit, `E 拿起 ${itemPromptLabel(item, view)}`, { type: 'pick_up', item: item.id }, { ringScale: 0.85 });
    }
  }

  private createPan(side: Side): THREE.Group {
    const pan = new THREE.Group();
    const accent = side === 'left' ? PALETTE.coral : PALETTE.teal;
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.34, 0.075, 36), material(0xfff7e6, { roughness: 0.5 }));
    dish.castShadow = true;
    dish.receiveShadow = true;
    pan.add(dish);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.29, 0.045, 36), material(accent));
    base.position.y = -0.05;
    pan.add(base);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.425, 0.025, 12, 40), material(accent));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.038;
    pan.add(rim);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.72, 8), material(PALETTE.ink));
    rod.position.y = 0.41;
    pan.add(rod);
    const hook = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), material(PALETTE.yellow));
    hook.position.y = 0.77;
    pan.add(hook);
    return pan;
  }

  private updateTiltGeometry(): void {
    if (this.beamGroup) this.beamGroup.rotation.z = this.currentTilt;
    if (!this.panGroups) return;
    const t = this.currentTilt;
    const y = PIVOT_Y - 0.78;
    this.panGroups.left.position.set(this.panOffsets.left * Math.cos(t), PIVOT_Y + this.panOffsets.left * Math.sin(t) - 0.78, 0);
    this.panGroups.right.position.set(this.panOffsets.right * Math.cos(t), PIVOT_Y + this.panOffsets.right * Math.sin(t) - 0.78, 0);
    void y;
  }

  private buildConsole(view: EngineView): void {
    const base = CONSOLE_BASE;
    const hasAny = view.level.hasOps || view.level.hasGate || view.level.hasProgram || view.level.hasWeigh;
    const bodyMat = material(0x2a7f86, { roughness: 0.55 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.52, 0.64), bodyMat);
    body.position.set(base.x, base.y + 0.26, base.z);
    body.castShadow = true;
    body.receiveShadow = true;
    this.dynamicGroup.add(body);
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.07, 0.72), material(0xfff7e6, { roughness: 0.4 }));
    top.position.set(base.x, base.y + 0.555, base.z);
    top.castShadow = true;
    this.dynamicGroup.add(top);
    // feet / side trims
    for (const sx of [-0.48, 0.48]) {
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.54, 0.68), material(PALETTE.yellow));
      trim.position.set(base.x + sx, base.y + 0.26, base.z);
      this.dynamicGroup.add(trim);
    }

    // screen texture
    const screen = document.createElement('canvas');
    screen.width = 512;
    screen.height = 256;
    this.drawConsoleScreen(screen, view);
    const screenTex = canvasTexture(screen);
    const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.32), new THREE.MeshBasicMaterial({ map: screenTex }));
    screenMesh.position.set(base.x, base.y + 0.3, base.z + 0.325);
    this.dynamicGroup.add(screenMesh);
    const screenFrame = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.37, 0.025), material(PALETTE.ink));
    screenFrame.position.set(base.x, base.y + 0.3, base.z + 0.312);
    this.dynamicGroup.add(screenFrame);

    // slot pedestal
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.07, 24), material(PALETTE.ink));
    pedestal.position.set(base.x, base.y + 0.62, base.z + 0.02);
    this.dynamicGroup.add(pedestal);
    const slotRing = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.022, 10, 28), material(view.state.consoleOpLabel ? PALETTE.green : PALETTE.teal));
    slotRing.rotation.x = Math.PI / 2;
    slotRing.position.set(base.x, base.y + 0.665, base.z + 0.02);
    this.dynamicGroup.add(slotRing);

    const heldItem = view.state.held ? view.state.items.find((it) => it.id === view.state.held) : null;
    if (heldItem?.kind === 'op') {
      const hit = this.sphereHit(0.2);
      hit.position.set(base.x, base.y + 0.76, base.z + 0.02);
      this.dynamicGroup.add(hit);
      this.addTarget(hit, `E 插入 ${heldItem.label} 到中央运算台`, { type: 'insert_console' }, { kind: 'console_slot', ringScale: 1.0 });
    }

    // op block resting in the console
    for (const item of view.state.items) {
      if (item.id === view.state.held) continue;
      if (item.loc === 'console' && item.kind === 'op') {
        const mesh = this.createItemMesh(item, view);
        mesh.position.set(base.x, base.y + 0.78, base.z + 0.02);
        mesh.rotation.y = Math.PI / 2;
        this.dynamicGroup.add(mesh);
        const hit = this.sphereHit(0.2);
        hit.position.copy(mesh.position);
        this.dynamicGroup.add(hit);
        this.addTarget(hit, `E 拿起 运算块 ${item.label}`, { type: 'pick_up', item: item.id }, { ringScale: 1.0 });
      }
    }

    if (!hasAny) return;

    if (view.level.hasOps) {
      // mode dial
      const dialColor = view.state.consoleMode === 'both' ? PALETTE.green : view.state.consoleMode === 'left' ? PALETTE.coral : 0x4dabf7;
      const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.085, 0.07, 20), material(dialColor));
      dial.position.set(base.x + 0.37, base.y + 0.625, base.z - 0.18);
      this.dynamicGroup.add(dial);
      const dialHit = this.sphereHit(0.14);
      dialHit.position.copy(dial.position);
      dialHit.position.y += 0.03;
      this.dynamicGroup.add(dialHit);
      this.addTarget(dialHit, `E 切换运算范围（当前：${view.state.consoleModeLabel}）`, { type: 'cycle_console_mode' }, { ringScale: 0.8 });

      // lever
      const leverGroup = new THREE.Group();
      leverGroup.position.set(base.x + 0.43, base.y + 0.6, base.z + 0.17);
      const leverBase = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.07, 0.16), material(PALETTE.ink));
      leverGroup.add(leverBase);
      const leverArm = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.28, 10), material(0xe8edf2));
      leverArm.position.set(-0.06, 0.13, 0);
      leverArm.rotation.z = 0.55;
      leverGroup.add(leverArm);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 12), material(PALETTE.coral));
      knob.position.set(-0.13, 0.25, 0);
      leverGroup.add(knob);
      this.dynamicGroup.add(leverGroup);
      const leverHit = this.sphereHit(0.17);
      leverHit.position.set(base.x + 0.43, base.y + 0.8, base.z + 0.17);
      this.dynamicGroup.add(leverHit);
      const opText = view.state.consoleOpLabel ? `${view.state.consoleModeLabel} ${view.state.consoleOpLabel}` : '先放入运算块';
      this.addTarget(leverHit, `E 拉杆 · ${opText}`, { type: 'pull_console' }, { ringScale: 1.0 });
    }

    if (view.level.hasProgram && view.state.program) {
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.1, 0.06, 20), material(PALETTE.orange, { emissive: 0x552200, emissiveIntensity: 0.2 }));
      btn.position.set(base.x - 0.35, base.y + 0.62, base.z + 0.08);
      this.dynamicGroup.add(btn);
      const tag = this.makeSprite('RUN', { bg: '#ff9147', fg: '#23324a', scale: 0.62 });
      tag.position.set(base.x - 0.35, base.y + 0.81, base.z + 0.08);
      this.dynamicGroup.add(tag);
      const hit = this.sphereHit(0.17);
      hit.position.set(base.x - 0.35, base.y + 0.68, base.z + 0.08);
      this.dynamicGroup.add(hit);
      this.addTarget(hit, `E 运行程序（重复 ${view.state.program.repeat} 次）`, { type: 'run_program' }, { ringScale: 1.0 });
    }

    if (view.level.hasWeigh) {
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.1, 0.06, 20), material(PALETTE.green, { emissive: 0x003311, emissiveIntensity: 0.18 }));
      btn.position.set(base.x - 0.35, base.y + 0.62, base.z + 0.08);
      this.dynamicGroup.add(btn);
      const tag = this.makeSprite('WEIGH', { bg: '#35c96e', fg: '#23324a', scale: 0.7 });
      tag.position.set(base.x - 0.35, base.y + 0.82, base.z + 0.08);
      this.dynamicGroup.add(tag);
      const hit = this.sphereHit(0.18);
      hit.position.set(base.x - 0.35, base.y + 0.69, base.z + 0.08);
      this.dynamicGroup.add(hit);
      this.addTarget(hit, 'E 打开分治称量面板', undefined, { kind: 'weigh_panel', ringScale: 1.1 });
    }

    if (view.state.gates.length > 0) {
      let idx = 0;
      for (const gate of view.state.gates) {
        if (gate.loc === 'removed') continue;
        const inputs: Array<'a' | 'b'> = gate.gateType === 'and' ? ['a', 'b'] : ['a'];
        for (const input of inputs) {
          const value = input === 'a' ? gate.a : gate.b;
          const x = base.x - 0.2 + idx * 0.165;
          const y = base.y + 0.615;
          const z = base.z + 0.29;
          const sw = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.085, 0.08), material(value ? PALETTE.green : PALETTE.coral));
          sw.position.set(x, y, z);
          this.dynamicGroup.add(sw);
          const tag = this.makeSprite(`${gate.gateType === 'and' ? 'A' : 'N'}${input.toUpperCase()}`, { bg: value ? '#35c96e' : '#ff6b6b', fg: '#23324a', scale: 0.52 });
          tag.position.set(x, y + 0.14, z);
          this.dynamicGroup.add(tag);
          const hit = this.sphereHit(0.11);
          hit.position.set(x, y + 0.03, z);
          this.dynamicGroup.add(hit);
          const gType = gate.gateType === 'and' ? 'AND' : 'NOT';
          this.addTarget(hit, `E 切换 ${gType} ${input.toUpperCase()}（${value ? '1 → 0' : '0 → 1'}）`, { type: 'toggle_gate', gate: gate.id, input }, { ringScale: 0.7 });
          idx++;
        }
      }
    }
  }

  private drawConsoleScreen(canvas: HTMLCanvasElement, view: EngineView): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#0c2b33';
    ctx.fillRect(0, 0, 512, 256);
    drawRoundRect(ctx, 10, 10, 492, 236, 22);
    ctx.fillStyle = '#123a44';
    ctx.fill();
    ctx.strokeStyle = '#52e0cf';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = '#9ff7e8';
    ctx.font = '700 30px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText('BALANCE CONSOLE', 30, 52);
    ctx.fillStyle = '#ffc83d';
    ctx.fillRect(30, 66, 452, 3);
    ctx.font = '700 27px ui-monospace, Menlo, Consolas, monospace';
    let y = 108;
    const mode = view.state.consoleMode.toUpperCase();
    ctx.fillStyle = mode === 'BOTH' ? '#7df5a8' : '#ff8d8d';
    ctx.fillText(`MODE: ${mode}`, 30, y);
    y += 38;
    ctx.fillStyle = '#9ff7e8';
    const opLine = view.state.consoleOpLabel ? `OP: ${view.state.consoleOpLabel}` : 'OP: (empty)';
    ctx.fillText(opLine, 30, y);
    y += 38;
    if (view.state.program) {
      ctx.fillStyle = '#ffc83d';
      ctx.fillText(`PROGRAM x${view.state.program.repeat}`, 30, y);
      y += 38;
    }
    if (view.state.gates.length > 0) {
      const g = view.state.gates[0];
      ctx.fillStyle = g.active ? '#7df5a8' : '#ff8d8d';
      ctx.fillText(`${g.gateType.toUpperCase()} A${g.a ? 1 : 0} B${g.b ? 1 : 0}`, 30, y);
    }
    if (view.level.hasWeigh && view.state.weigh) {
      ctx.fillStyle = '#ffc83d';
      ctx.fillText(`WEIGH ${view.state.weigh.used}/2`, 300, 108);
    }
  }

  private buildHomeItems(view: EngineView): void {
    const held = view.state.held;
    const counters = { weight: 0, variable: 0, op: 0, gate: 0 };
    for (const item of view.state.items) {
      if (item.id === held) continue;
      if (item.loc !== 'home') continue;
      let pos: THREE.Vector3;
      if (item.kind === 'weight') {
        const i = counters.weight++;
        const col = i % 2;
        const row = Math.floor(i / 2) % 2;
        pos = new THREE.Vector3(-2.21 + col * 0.46, 1.17, 0.59 + row * 0.4);
      } else if (item.kind === 'variable') {
        const i = counters.variable++;
        const col = i % 2;
        const row = Math.floor(i / 2) % 2;
        pos = new THREE.Vector3(1.82 + col * 0.4, 1.17, -0.72 + row * 0.34);
      } else if (item.kind === 'op') {
        const i = counters.op++;
        pos = new THREE.Vector3(3.82 + i * 0.5, 1.13, 1.28);
      } else if (item.kind === 'gate') {
        const i = counters.gate++;
        pos = new THREE.Vector3(3.92 + i * 0.55, 1.14, 1.78);
      } else {
        continue;
      }
      const mesh = this.createItemMesh(item, view);
      mesh.position.copy(pos);
      this.dynamicGroup.add(mesh);
      const hit = this.sphereHit(0.19);
      hit.position.copy(pos);
      hit.position.y += 0.02;
      this.dynamicGroup.add(hit);
      this.addTarget(hit, `E 拿起 ${itemPromptLabel(item, view)}`, { type: 'pick_up', item: item.id }, { ringScale: 0.95 });
    }
  }

  private buildHeldItem(view: EngineView): void {
    if (!view.state.held) return;
    const item = view.state.items.find((it) => it.id === view.state.held);
    if (!item) return;
    const mesh = this.createItemMesh(item, view);
    mesh.scale.setScalar(1.05);
    mesh.position.copy(this.holdTarget());
    this.dynamicGroup.add(mesh);
    this.heldMesh = mesh;
  }

  private holdTarget(): THREE.Vector3 {
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    return this.camera.position.clone().addScaledVector(dir, this.holdDist).addScaledVector(right, 0.28).addScaledVector(up, -0.22);
  }

  private updateHeld(dt: number): void {
    if (!this.heldMesh) return;
    const target = this.holdTarget();
    if (dt <= 0.0001) this.heldMesh.position.copy(target);
    else this.heldMesh.position.lerp(target, 1 - Math.exp(-16 * dt));
    this.heldMesh.rotation.y = this.holdSpin;
    this.heldMesh.rotation.x = Math.sin(this.holdSpin) * 0.08;
  }

  // ---------------- item meshes ----------------

  private createItemMesh(item: ItemView, view: EngineView): THREE.Group {
    const group = new THREE.Group();
    if (item.kind === 'weight') {
      const mass = item.mass ?? 1;
      const color = weightColor(mass);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.125, 0.15, 24), material(color, { roughness: 0.45 }));
      body.castShadow = true;
      group.add(body);
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.055, 18), material(0xfff7e6));
      knob.position.y = 0.102;
      knob.castShadow = true;
      group.add(knob);
      const label = this.makeSprite(`${fmt(mass)}kg`, { bg: '#23324a', fg: '#fff7e6', scale: 0.72 });
      label.position.set(0, 0.24, 0);
      group.add(label);
    } else if (item.kind === 'variable') {
      const revealed = item.symbol ? view.state.revealed[item.symbol] : undefined;
      const text = revealed ? `${item.symbol}=${revealed}` : item.symbol ?? 'x';
      const cube = this.makeTexturedBox(0.22, text, '#7c5cff', '#fff7e6', revealed ? 70 : 120);
      group.add(cube);
      const glow = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.012, 8, 24), material(0xffe066, { emissive: 0xaa7700, emissiveIntensity: 0.5 }));
      glow.rotation.x = Math.PI / 2;
      glow.position.y = -0.105;
      group.add(glow);
    } else if (item.kind === 'gate') {
      const text = `${(item.gateType ?? 'and').toUpperCase()} +${fmt(item.bonus ?? 0)}`;
      const color = item.active ? '#35c96e' : '#2f9ea3';
      const cube = this.makeTexturedBox(0.24, text, color, '#fff7e6', 72, new THREE.Vector3(1.28, 0.72, 0.9));
      cube.position.y = 0.01;
      group.add(cube);
      const ledMat = material(item.active ? PALETTE.yellow : 0x556677, { emissive: item.active ? 0x886600 : 0x000000, emissiveIntensity: item.active ? 0.6 : 0 });
      for (const sx of [-0.08, 0.08]) {
        const led = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 8), ledMat);
        led.position.set(sx, 0.105, 0.08);
        group.add(led);
      }
    } else if (item.kind === 'op') {
      const text = item.opLabel ?? 'op';
      const cube = this.makeTexturedBox(0.22, text, '#ffc83d', '#23324a', text.length > 4 ? 64 : 90, new THREE.Vector3(1, 1, 0.42));
      group.add(cube);
    } else if (item.kind === 'weigh_block') {
      const index = item.index ?? 0;
      const text = blockLetterLocal(index);
      const cube = this.makeTexturedBox(0.19, text, `#${blockColor(index).toString(16).padStart(6, '0')}`, '#fff7e6', 126);
      group.add(cube);
    }
    return group;
  }

  private makeTexturedBox(
    size: number,
    text: string,
    bg: string,
    fg: string,
    fontSize = 100,
    scaleXYZ = new THREE.Vector3(1, 1, 1),
  ): THREE.Mesh {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    drawRoundRect(ctx, 10, 10, 236, 236, 42);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = '#23324a';
    ctx.lineWidth = 14;
    ctx.stroke();
    // little highlight
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#ffffff';
    drawRoundRect(ctx, 28, 24, 200, 82, 34);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${fontSize}px ui-rounded, "Arial Rounded MT Bold", "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.fillText(text, 128, 140, 206);
    const tex = canvasTexture(canvas);
    const m = material(0xffffff, { map: tex, roughness: 0.48 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size * scaleXYZ.x, size * scaleXYZ.y, size * scaleXYZ.z), [m, m, m, m, m, m]);
    mesh.castShadow = true;
    return mesh;
  }

  private makeSprite(text: string, opts: { bg?: string; fg?: string; scale?: number } = {}): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const bg = opts.bg ?? '#23324a';
    const fg = opts.fg ?? '#fff7e6';
    drawRoundRect(ctx, 6, 22, 244, 84, 30);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = '#23324a';
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const size = text.length > 9 ? 40 : text.length > 6 ? 48 : 56;
    ctx.font = `900 ${size}px ui-rounded, "Arial Rounded MT Bold", "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.fillText(text, 128, 66, 228);
    const tex = canvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
    const sprite = new THREE.Sprite(mat);
    const scale = opts.scale ?? 1;
    sprite.scale.set(0.38 * scale, 0.19 * scale, 1);
    return sprite;
  }

  // ---------------- static scene ----------------

  private buildStaticScene(): void {
    const g = this.staticGroup;

    // floor
    const floorCanvas = document.createElement('canvas');
    floorCanvas.width = 256;
    floorCanvas.height = 256;
    const fctx = floorCanvas.getContext('2d')!;
    const tileA = '#bfe9e2';
    const tileB = '#edfbf7';
    fctx.fillStyle = tileA;
    fctx.fillRect(0, 0, 256, 256);
    fctx.fillStyle = tileB;
    fctx.fillRect(0, 0, 128, 128);
    fctx.fillRect(128, 128, 128, 128);
    fctx.strokeStyle = 'rgba(35,50,74,0.12)';
    fctx.lineWidth = 4;
    fctx.strokeRect(0, 0, 256, 256);
    fctx.beginPath();
    fctx.moveTo(128, 0);
    fctx.lineTo(128, 256);
    fctx.moveTo(0, 128);
    fctx.lineTo(256, 128);
    fctx.stroke();
    const floorTex = canvasTexture(floorCanvas);
    floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(12, 9);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 12), material(0xffffff, { map: floorTex, roughness: 0.82 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    floor.receiveShadow = true;
    g.add(floor);

    // walls & ceiling
    g.add(this.box(16.4, 4.5, 0.22, 0xfff4de, 0, 2.25, -6.06));
    g.add(this.box(16.4, 4.5, 0.22, 0xfff4de, 0, 2.25, 6.06));
    g.add(this.box(0.22, 4.5, 12.4, 0xfff4de, -8.06, 2.25, 0));
    g.add(this.box(0.22, 4.5, 12.4, 0xfff4de, 8.06, 2.25, 0));
    g.add(this.box(16.4, 0.22, 12.4, 0xfffaf0, 0, 4.5, 0));

    // wainscot + trim
    const teal = material(0x47c4b3);
    const trimMat = material(PALETTE.yellow);
    for (const [w, h, d, x, y, z] of [
      [16, 1.1, 0.09, 0, 0.55, -5.94],
      [16, 1.1, 0.09, 0, 0.55, 5.94],
      [0.09, 1.1, 12, -7.94, 0.55, 0],
      [0.09, 1.1, 12, 7.94, 0.55, 0],
    ] as Array<[number, number, number, number, number, number]>) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), teal);
      panel.position.set(x, y, z);
      g.add(panel);
    }
    const trims: Array<[number, number, number, number, number, number]> = [
      [16, 0.09, 0.13, 0, 1.13, -5.92],
      [16, 0.09, 0.13, 0, 1.13, 5.92],
      [0.13, 0.09, 12, -7.92, 1.13, 0],
      [0.13, 0.09, 12, 7.92, 1.13, 0],
    ];
    for (const [w, h, d, x, y, z] of trims) {
      const trim = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), trimMat);
      trim.position.set(x, y, z);
      g.add(trim);
    }

    this.buildWindows(g);
    this.buildPosters(g);
    this.buildFurniture(g);
    this.buildDecor(g);
    this.buildLights(g);
    this.buildWeighTable();
  }

  private buildWindows(g: THREE.Group): void {
    const winCanvas = document.createElement('canvas');
    winCanvas.width = 512;
    winCanvas.height = 288;
    const ctx = winCanvas.getContext('2d')!;
    const sky = ctx.createLinearGradient(0, 0, 0, 288);
    sky.addColorStop(0, '#6ecbff');
    sky.addColorStop(1, '#dcf6ff');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 512, 288);
    ctx.fillStyle = '#fff59d';
    ctx.beginPath();
    ctx.arc(408, 70, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    for (const [x, y, s] of [[90, 80, 1], [190, 50, 0.7], [300, 105, 0.85]] as Array<[number, number, number]>) {
      ctx.beginPath();
      ctx.ellipse(x, y, 46 * s, 22 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 34 * s, y + 5 * s, 34 * s, 18 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(x - 30 * s, y + 6 * s, 28 * s, 15 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#9be3b1';
    ctx.beginPath();
    ctx.ellipse(120, 310, 240, 95, 0, 0, Math.PI * 2);
    ctx.ellipse(390, 320, 230, 90, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff8e6';
    ctx.lineWidth = 18;
    ctx.strokeRect(0, 0, 512, 288);
    ctx.beginPath();
    ctx.moveTo(256, 0);
    ctx.lineTo(256, 288);
    ctx.moveTo(0, 144);
    ctx.lineTo(512, 144);
    ctx.stroke();
    const tex = canvasTexture(winCanvas);
    const winMat = new THREE.MeshBasicMaterial({ map: tex });

    for (const side of [-1, 1]) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.0), winMat);
      win.position.set(side * 7.92, 2.85, -1.0);
      win.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
      g.add(win);
      // frame
      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 3.86), material(0xfff7e6));
      sill.position.set(side * 7.86, 1.8, -1.0);
      g.add(sill);
      const topSill = sill.clone();
      topSill.position.y = 3.9;
      g.add(topSill);
      // curtains
      for (const dz of [-1.95, 1.95]) {
        const curtain = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 0.34), material(side === -1 ? 0xffc83d : 0xff8d8d));
        curtain.position.set(side * 7.82, 2.85, -1.0 + dz);
        g.add(curtain);
      }
    }
  }

  private buildPosters(g: THREE.Group): void {
    const posters: Array<{ x: number; title: string; sub: string; bg: string; accent: string }> = [
      { x: -3.1, title: '力矩 = 质量 × 力臂', sub: 'MASS × ARM = TORQUE', bg: '#ffcf5c', accent: '#23324a' },
      { x: 3.1, title: '两边同时做，等式不变', sub: 'DO BOTH SIDES, KEEP IT FAIR', bg: '#7c5cff', accent: '#fff7e6' },
    ];
    for (const p of posters) {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 300;
      const ctx = canvas.getContext('2d')!;
      drawRoundRect(ctx, 8, 8, 624, 284, 36);
      ctx.fillStyle = p.bg;
      ctx.fill();
      ctx.strokeStyle = '#23324a';
      ctx.lineWidth = 16;
      ctx.stroke();
      ctx.fillStyle = p.accent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 58px ui-rounded, "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(p.title, 320, 126, 548);
      ctx.font = '700 28px ui-rounded, "Arial Rounded MT Bold", sans-serif';
      ctx.fillText(p.sub, 320, 206, 548);
      // little star
      ctx.fillStyle = p.accent;
      ctx.beginPath();
      ctx.arc(62, 58, 16, 0, Math.PI * 2);
      ctx.arc(578, 242, 12, 0, Math.PI * 2);
      ctx.fill();
      const tex = canvasTexture(canvas);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.5), new THREE.MeshBasicMaterial({ map: tex }));
      plane.position.set(p.x, 2.9, -5.93);
      g.add(plane);
    }
    // small sign above balances
    const sign = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.5, 0.06), material(PALETTE.ink));
    sign.position.set(0, 3.4, -5.95);
    g.add(sign);
    const signLabel = this.makeSprite('VARIABLE BALANCE', { bg: '#23324a', fg: '#ffc83d', scale: 2.6 });
    signLabel.position.set(0, 3.4, -5.86);
    g.add(signLabel);
  }

  private buildFurniture(g: THREE.Group): void {
    // central table
    const tableTop = this.box(4.9, 0.16, 3.0, PALETTE.wood, 0, TABLE_Y - 0.08, 0);
    tableTop.castShadow = true;
    tableTop.receiveShadow = true;
    g.add(tableTop);
    const rim = this.box(5.0, 0.04, 3.1, PALETTE.woodDark, 0, TABLE_Y - 0.165, 0);
    g.add(rim);
    for (const sx of [-2.05, 2.05]) {
      for (const sz of [-1.1, 1.1]) {
        const leg = this.box(0.22, 0.86, 0.22, 0x5b6b82, sx, 0.43, sz);
        leg.castShadow = true;
        g.add(leg);
      }
    }
    // balance stand column & base (beam itself is dynamic)
    const standBase = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.57, 0.16, 32), material(PALETTE.ink));
    standBase.position.set(0, TABLE_Y + 0.08, 0);
    standBase.castShadow = true;
    g.add(standBase);
    const standRing = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.035, 12, 40), material(PALETTE.yellow));
    standRing.rotation.x = Math.PI / 2;
    standRing.position.set(0, TABLE_Y + 0.165, 0);
    g.add(standRing);
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.11, 0.88, 24), material(PALETTE.teal));
    column.position.set(0, TABLE_Y + 0.54, 0);
    column.castShadow = true;
    g.add(column);
    const columnBand = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.08, 24), material(PALETTE.yellow));
    columnBand.position.set(0, TABLE_Y + 0.66, 0);
    g.add(columnBand);
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 28), material(0xfff7e6));
    dial.rotation.x = Math.PI / 2;
    dial.position.set(0, TABLE_Y + 0.46, 0.13);
    g.add(dial);
    const dialNeedle = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.14, 0.03), material(PALETTE.coral));
    dialNeedle.position.set(0, TABLE_Y + 0.5, 0.17);
    g.add(dialNeedle);

    // weight cabinet back-left
    g.add(this.box(4.9, 1.0, 0.85, 0x4dbbad, -3.25, 0.5, -4.33));
    g.add(this.box(5.0, 0.08, 0.95, PALETTE.yellow, -3.25, 1.0, -4.3));
    for (let i = 0; i < 3; i++) {
      g.add(this.box(1.2, 0.62, 0.06, i % 2 === 0 ? 0xfff7e6 : 0xffe0a3, -4.85 + i * 1.55, 0.52, -3.89));
    }
    const wSign = this.makeSprite('砝码 WEIGHTS', { bg: '#23324a', fg: '#fff7e6', scale: 1.6 });
    wSign.position.set(-3.25, 0.92, -3.85);
    g.add(wSign);

    // variable cabinet back-right
    g.add(this.box(4.9, 1.0, 0.85, 0x8d7bff, 3.25, 0.5, -4.33));
    g.add(this.box(5.0, 0.08, 0.95, PALETTE.yellow, 3.25, 1.0, -4.3));
    for (let i = 0; i < 3; i++) {
      g.add(this.box(1.2, 0.62, 0.06, i % 2 === 0 ? 0xfff7e6 : 0xf1d9ff, 1.65 + i * 1.55, 0.52, -3.89));
    }
    const vSign = this.makeSprite('变量 VARIABLES', { bg: '#23324a', fg: '#fff7e6', scale: 1.6 });
    vSign.position.set(3.25, 0.92, -3.85);
    g.add(vSign);

    // operations / gate cart right-front
    g.add(this.box(1.9, 0.9, 1.15, 0x2ba7a0, 4.3, 0.45, 1.55));
    g.add(this.box(2.0, 0.08, 1.25, PALETTE.yellow, 4.3, 0.95, 1.55));
    for (const [wx, wz] of [[-0.7, -0.42], [0.7, -0.42], [-0.7, 0.42], [0.7, 0.42]]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 20), material(PALETTE.ink));
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(4.3 + wx, 0.12, 1.55 + wz);
      g.add(wheel);
    }
    const cSign = this.makeSprite('运算块 · 逻辑门', { bg: '#23324a', fg: '#ffc83d', scale: 1.4 });
    cSign.position.set(4.3, 0.62, 2.14);
    g.add(cSign);

    // tabletop side racks: weights on the front-left corner, variables on the front-right corner
    const weightRackTop = this.box(0.98, 0.09, 1.0, PALETTE.yellow, -1.96, 1.0, 0.8);
    weightRackTop.castShadow = true;
    weightRackTop.receiveShadow = true;
    g.add(weightRackTop);
    g.add(this.box(0.92, 0.06, 0.94, 0xff8d8d, -1.96, 0.955, 0.8));
    const wRackSign = this.makeSprite('砝码 WEIGHTS', { bg: '#23324a', fg: '#fff7e6', scale: 0.95 });
    wRackSign.position.set(-1.96, 1.11, 1.36);
    g.add(wRackSign);

    const varRackTop = this.box(0.78, 0.09, 0.84, PALETTE.yellow, 2.02, 1.0, -0.55);
    varRackTop.castShadow = true;
    varRackTop.receiveShadow = true;
    g.add(varRackTop);
    g.add(this.box(0.72, 0.06, 0.78, 0xb8a8ff, 2.02, 0.955, -0.55));
    const vRackSign = this.makeSprite('变量 VARIABLES', { bg: '#23324a', fg: '#fff7e6', scale: 0.95 });
    vRackSign.position.set(2.02, 1.1, -1.0);
    g.add(vRackSign);

    // central table label
    const tSign = this.makeSprite('BALANCE', { bg: '#23324a', fg: '#ffc83d', scale: 1.15 });
    tSign.position.set(0, TABLE_Y - 0.17, 1.53);
    g.add(tSign);
  }

  private buildWeighTable(): void {
    const g = this.weighGroup;
    const top = this.box(1.9, 0.12, 1.45, 0xf2b56a, -4.3, 0.89, 1.6);
    top.castShadow = true;
    top.receiveShadow = true;
    g.add(top);
    g.add(this.box(2.0, 0.05, 1.55, 0xd58a45, -4.3, 0.81, 1.6));
    for (const [lx, lz] of [[-5.0, 1.0], [-3.6, 1.0], [-5.0, 2.2], [-3.6, 2.2]]) {
      g.add(this.box(0.15, 0.8, 0.15, 0x5b6b82, lx, 0.4, lz));
    }
    const label = this.makeSprite('称量台 A–H', { bg: '#23324a', fg: '#ffc83d', scale: 1.3 });
    label.position.set(-4.3, 1.38, 0.86);
    g.add(label);
    for (let i = 0; i < 8; i++) {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const x = -4.95 + col * 0.42;
      const z = 1.32 + row * 0.55;
      const cube = this.makeTexturedBox(
        0.2,
        blockLetterLocal(i),
        `#${blockColor(i).toString(16).padStart(6, '0')}`,
        '#fff7e6',
        126,
      );
      cube.position.set(x, 1.08, z);
      g.add(cube);
    }
    g.visible = false;
  }

  private buildDecor(g: THREE.Group): void {
    // potted plants
    const plantSpots: Array<[number, number, number]> = [
      [-7.0, -5.05, 1.0],
      [7.0, -5.05, 1.1],
      [7.0, 5.05, 1.0],
      [-6.95, 5.0, 0.9],
    ];
    for (const [x, z, s] of plantSpots) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.26 * s, 0.2 * s, 0.42 * s, 20), material(0xe07a5f));
      pot.position.set(x, 0.21 * s, z);
      pot.castShadow = true;
      g.add(pot);
      const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * s, 0.22 * s, 0.05 * s, 20), material(0x5b4030));
      soil.position.set(x, 0.43 * s, z);
      g.add(soil);
      const leafMat = material(0x3fbf7f, { roughness: 0.8 });
      for (let i = 0; i < 5; i++) {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.24 * s, 10, 8), leafMat);
        const a = (i / 5) * Math.PI * 2;
        leaf.scale.set(0.7, 1.25, 0.55);
        leaf.position.set(x + Math.cos(a) * 0.16 * s, 0.78 * s + (i % 2) * 0.18 * s, z + Math.sin(a) * 0.16 * s);
        leaf.rotation.y = a;
        g.add(leaf);
      }
    }
    // hanging lamps
    for (const [x, z, color] of [[-3.2, -2.4, 0xffc83d], [3.2, -2.4, 0xff8d8d], [0, 2.3, 0x7ce0d3]] as Array<[number, number, number]>) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.2, 8), material(PALETTE.ink));
      cord.position.set(x, 3.9, z);
      g.add(cord);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.36, 24, 1, true), material(color, { side: THREE.DoubleSide }));
      shade.position.set(x, 3.2, z);
      g.add(shade);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff4bc }));
      bulb.position.set(x, 3.05, z);
      g.add(bulb);
    }
    // floor mat near balance
    const mat = new THREE.Mesh(new THREE.CircleGeometry(1.5, 40), new THREE.MeshStandardMaterial({ color: 0xffe29a, roughness: 0.95 }));
    mat.rotation.x = -Math.PI / 2;
    mat.position.set(0, 0.012, 0.1);
    mat.scale.set(1.2, 0.75, 1);
    g.add(mat);
  }

  private buildLights(g: THREE.Group): void {
    const hemi = new THREE.HemisphereLight(0xffffff, 0x86d4cc, 1.25);
    g.add(hemi);
    const ambient = new THREE.AmbientLight(0xffffff, 0.42);
    g.add(ambient);
    const sun = new THREE.DirectionalLight(0xfff3d6, 2.0);
    sun.position.set(4.5, 8.5, 5.5);
    sun.target.position.set(0, 1.0, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -9;
    sun.shadow.camera.right = 9;
    sun.shadow.camera.top = 9;
    sun.shadow.camera.bottom = -9;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 25;
    sun.shadow.bias = -0.0005;
    g.add(sun);
    g.add(sun.target);
    const fill = new THREE.DirectionalLight(0xbfe9ff, 0.55);
    fill.position.set(-6, 5, 2);
    g.add(fill);
  }

  private box(w: number, h: number, d: number, color: number, x: number, y: number, z: number): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material(color));
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    return mesh;
  }

  // ---------------- utilities ----------------

  private applyRenderSettings(): void {
    const low = this.settings.lowGraphics;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.renderer.setPixelRatio(low ? 1 : Math.min(dpr, 2));
    this.renderer.shadowMap.enabled = !low;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.traverse((obj) => {
      const light = obj as THREE.DirectionalLight;
      if (light.isDirectionalLight) {
        light.castShadow = !low;
        light.shadow.map?.dispose();
        // reassigning mapSize triggers recreation on next shadow pass
        light.shadow.mapSize.set(low ? 512 : 1024, low ? 512 : 1024);
      }
    });
    this.resize();
  }

  private resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = this.fovForAspect(this.camera.aspect);
    this.camera.updateProjectionMatrix();
  }

  /** Keep a usable horizontal view on portrait phones without changing landscape FOV. */
  private fovForAspect(aspect: number): number {
    const base = this.settings.fov;
    if (aspect >= 1.15) return base;
    const half = (base * Math.PI) / 360;
    const portrait = (2 * Math.atan((Math.tan(half) * 1.15) / Math.max(aspect, 0.45)) * 180) / Math.PI;
    return Math.min(102, Math.max(base, portrait));
  }

  private disposeGroup(group: THREE.Group): void {
    const children = [...group.children];
    for (const child of children) {
      group.remove(child);
      child.traverse((obj) => {
        const mesh = obj as THREE.Mesh & { material?: THREE.Material | THREE.Material[] };
        if (mesh.geometry) mesh.geometry.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        for (const mat of mats) {
          const anyMat = mat as THREE.Material & { map?: THREE.Texture | null };
          if (anyMat.map) anyMat.map.dispose();
          mat.dispose();
        }
      });
    }
  }
}

function panLayout(index: number): [number, number, number] {
  const spots: Array<[number, number]> = [
    [0, 0],
    [-0.16, 0.1],
    [0.16, 0.1],
    [-0.16, -0.11],
    [0.16, -0.11],
    [0, 0.19],
    [0, -0.19],
    [-0.02, 0.03],
  ];
  const layer = Math.floor(index / 6);
  const spot = spots[index % 6];
  return [spot[0], 0.11 + layer * 0.14, spot[1]];
}

function itemPromptLabel(item: ItemView, view: EngineView): string {
  if (item.kind === 'variable' && item.symbol) {
    const revealed = view.state.revealed[item.symbol];
    return revealed ? `变量 ${item.symbol} = ${revealed}` : `变量 ${item.symbol}`;
  }
  if (item.kind === 'weight') return `${item.label} 砝码`;
  if (item.kind === 'gate') return `${item.gateType?.toUpperCase()} 门（+${item.bonus} kg）`;
  if (item.kind === 'op') return `运算块 ${item.label}`;
  return item.label;
}