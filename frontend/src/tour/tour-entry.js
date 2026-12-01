/**
 * HeritageLens — Virtual Tour entry point
 * =======================================
 * The SINGLE seam between the optional tour feature and the rest of the app.
 * `main.js` dynamically imports this only when the user chooses the tour, so if
 * this folder is deleted the AR path is entirely unaffected (the import never
 * runs for AR).
 *
 * Exposes `launchTour()` and a small `window.HeritageLensTour` runtime handle,
 * mirroring the AR path's `window.HeritageLens`, ready for a future
 * frontend/backend to drive (change preset, jump to a viewpoint, tear down).
 */

import { TourController } from './tour-controller.js';

let controller = null;

/**
 * Boot the virtual tour. MUST be called from within a user-gesture handler
 * (click/tap) so audio and iOS motion sensors can unlock.
 * @param {(msg:string)=>void} [setStatus] optional status reporter
 */
export async function launchTour(setStatus = () => {}) {
  if (controller) return controller;

  // The tour renders into its own full-screen container — it never touches the
  // AR path's #ar-root, so the two modes stay fully independent.
  let root = document.getElementById('tour-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'tour-root';
    root.style.cssText = 'position:fixed;inset:0;overflow:hidden;background:#000;';
    document.body.appendChild(root);
  }

  setStatus('Loading temple…');
  controller = new TourController(root);
  await controller.init();
  await controller.unlockAudio(); // inside the gesture call-stack
  controller.start();
  setStatus('');

  window.HeritageLensTour = {
    goToNext: () => controller && controller.nav.goToNext(),
    goTo: (i) => controller && controller.nav.move.goTo(i),
    setMode: (m) => controller && controller.nav.setMode(m),            // 'waypoint' | 'walk'
    setWalkEngine: (e) => controller && controller.nav.setWalkEngine(e), // 'step' | 'joystick'
    enterAR: () => controller && controller.ar.enter(),                  // WebXR AR walk (supported devices)
    dispose: () => { if (controller) { controller.dispose(); controller = null; delete window.HeritageLensTour; } },
  };

  return controller;
}
