/**
 * HeritageLens — Virtual Tour: TRUE AR walking (WebXR / ARCore)
 * ============================================================
 * The most literal "walk toward the temple and it gets closer": the phone camera
 * tracks your REAL movement (6DoF), the temple is anchored in your real space, and
 * physically stepping toward it brings it closer.
 *
 * ⚠️ DEVICE-GATED: WebXR `immersive-ar` is Android Chrome + ARCore only. It does
 * NOT work on iPhone. The "Walk in AR" button only appears where it's supported;
 * everywhere else the tour uses step-sensing or the joystick. Force an attempt for
 * testing with `?walk=ar`.
 *
 * ⚠️ UNTESTED IN CI: this path needs a physical ARCore device with a camera, so it
 * could not be verified in the build environment — expect to iterate on a real
 * phone (placement distance, scale, reference space).
 *
 * This is see-through AR (temple in YOUR room), not the virtual Patan scene — so on
 * entry the virtual sky/ground/fog are hidden and restored on exit.
 */

import { loadTourDependencies } from '@/ar/deps';
import { TOUR_CONFIG } from './runtime-config.js';

const { THREE } = await loadTourDependencies();

export class ARWalk {
  /** True only on devices that actually support immersive-AR. */
  static async isSupported() {
    try {
      return !!(navigator.xr && (await navigator.xr.isSessionSupported('immersive-ar')));
    } catch (_) { return false; }
  }

  /** @param {import('./tour-controller.js').TourController} controller */
  constructor(controller) {
    this.c = controller;
    this.session = null;
    this._saved = null;
    this._exitBtn = null;
  }

  active() { return !!this.session; }

  /** Enter AR. Must be called from a user gesture (button tap). */
  async enter() {
    if (this.session) return;
    if (!(await ARWalk.isSupported())) throw new Error('immersive-ar not supported on this device');
    const c = this.c;
    const AR = TOUR_CONFIG.ar;

    // Pause the normal render loop; XR provides its own.
    c.stop();

    // Snapshot everything we mutate, to restore on exit.
    this._saved = {
      skyVisible: c._sky ? c._sky.visible : true,
      groundVisible: c._ground ? c._ground.visible : true,
      fog: c.scene.fog,
      background: c.scene.background,
      templeScale: c._temple.scale.clone(),
      templePos: c._temple.position.clone(),
      exposure: c.renderer.toneMappingExposure,
    };

    // See-through: hide the virtual environment so the real world shows behind.
    if (c._sky) c._sky.visible = false;
    if (c._ground) c._ground.visible = false;
    c.scene.fog = null;
    c.scene.background = null;
    c.nav.joystick.hide();
    c.nav._markers.forEach((m) => { m.visible = false; });
    if (c.life) c.life.setVisible(false); // don't float pigeons/people in your real room
    if (c.guide) c.guide.setVisible(false);
    if (c.hotspots) c.hotspots.setVisible(false);
    if (c._sfmPoints) c._sfmPoints.visible = false;
    if (c.surroundings) c.surroundings.setVisible(false); // [SURROUNDINGS] hide virtual-coord temples in real-room AR
    if (c.env) c.env.setVisible(false); // [WEATHER] hide virtual sky/ground/rain — real world shows through

    // Re-scale the temple to room scale and anchor it a few metres ahead at floor
    // level (local-floor origin ≈ your feet, −Z ≈ the way you start facing).
    const box = new THREE.Box3().setFromObject(c._temple);
    const size = new THREE.Vector3(); box.getSize(size);
    const curH = size.y || 1;
    const arScale = (AR.templeHeight / curH) * c._temple.scale.x;
    c._temple.scale.setScalar(arScale);
    c._temple.position.set(0, 0, -AR.placeDistance);

    // WebXR session.
    c.renderer.xr.enabled = true;
    c.renderer.setClearAlpha(0); // transparent → camera feed shows through
    const session = await navigator.xr.requestSession('immersive-ar', {
      requiredFeatures: ['local-floor'],
      optionalFeatures: ['dom-overlay'],
      domOverlay: { root: document.body },
    });
    this.session = session;
    c.renderer.xr.setReferenceSpaceType('local-floor');
    await c.renderer.xr.setSession(session);
    session.addEventListener('end', () => this._onEnd());

    // XR drives the camera pose from your real movement; we just render each frame.
    c.renderer.setAnimationLoop(() => {
      // Keep audio tracking the temple in AR too (temple pos in camera space).
      if (c.audio) {
        c._invCam.copy(c.camera.matrixWorld).invert();
        c._camSpaceTemple.copy(c._temple.position).applyMatrix4(c._invCam);
        c.audio.updatePosition(c._camSpaceTemple);
      }
      c.renderer.render(c.scene, c.camera);
    });

    this._buildExitButton();
    console.info('[tour/ar] entered immersive-ar');
  }

  /** Programmatic exit (also fired by the headset/system back gesture). */
  exit() { if (this.session) this.session.end(); }

  _onEnd() {
    const c = this.c;
    c.renderer.setAnimationLoop(null);
    c.renderer.xr.enabled = false;
    c.renderer.setClearAlpha(1);

    // Restore the virtual scene.
    const s = this._saved;
    if (s) {
      if (c._sky) c._sky.visible = s.skyVisible;
      if (c._ground) c._ground.visible = s.groundVisible;
      c.scene.fog = s.fog;
      c.scene.background = s.background;
      c._temple.scale.copy(s.templeScale);
      c._temple.position.copy(s.templePos);
      c.renderer.toneMappingExposure = s.exposure;
    }
    c.nav._applyModeVisibility();
    if (c.life) c.life.setVisible(true);
    if (c.guide) c.guide.setVisible(true);
    if (c.hotspots) c.hotspots.setVisible(true);
    if (c._sfmPoints) c._sfmPoints.visible = !!c._sfmMode;
    if (c.surroundings) c.surroundings.setVisible(true); // [SURROUNDINGS] restore on AR exit
    if (c.env) c.env.setVisible(true); // [WEATHER] restore virtual sky/ground/rain on AR exit
    this.session = null;
    if (this._exitBtn) { this._exitBtn.remove(); this._exitBtn = null; }

    // Resume the normal loop.
    c._resize();
    c.start();
    console.info('[tour/ar] exited immersive-ar');
  }

  _buildExitButton() {
    const btn = document.createElement('button');
    btn.textContent = 'Exit AR';
    btn.style.cssText =
      'position:fixed;top:calc(env(safe-area-inset-top) + .6rem);left:.8rem;z-index:30;' +
      'appearance:none;border:1px solid rgba(255,217,168,.5);background:rgba(18,14,10,.8);color:#f5efe6;' +
      'font:600 .9rem system-ui;padding:.5rem .8rem;border-radius:.6rem;cursor:pointer;';
    btn.addEventListener('click', () => this.exit());
    document.body.appendChild(btn);
    this._exitBtn = btn;
  }
}
