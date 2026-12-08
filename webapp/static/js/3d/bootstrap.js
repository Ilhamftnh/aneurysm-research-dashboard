/* Hands the two scene factories to the classic scripts that render the pages.
 *
 * `core.js` and `pages.js` are classic scripts declaring their globals with
 * `const`, which does not put them on `window`; the 3D code is ES modules
 * because three.js is only distributed that way. This file is the one seam
 * between the two worlds. Module scripts are deferred, so this has run before
 * DOMContentLoaded and `window.Scenes` exists by the time any page renders.
 *
 * WebGL is checked here rather than inside each scene. A machine without it
 * should get an explanation and the 2D viewer, not a blank rectangle, and the
 * pages need to know which to render before they build their markup.
 */
import { createAnatomyScene } from './anatomy.js';
import { createStudioScene } from './studio.js';

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return false;
    /* A context that exists but reports no renderer is the software
       fallback some remote sessions provide; it will draw, slowly, so it is
       allowed through rather than refused. */
    return true;
  } catch (e) { return false; }
}

/* Every scene this session creates, so navigating away can dispose of it.
 *
 * The shell renders a page by replacing the view element's innerHTML, which
 * detaches the canvas but does not stop the requestAnimationFrame loop driving
 * it. Left alone, each visit to a 3D page adds another live renderer drawing
 * into an orphaned node: WebGL contexts accumulate until the browser starts
 * discarding them, and a scene whose host is detached measures a width of
 * zero, which puts NaN into the camera's aspect ratio and throws inside
 * three.js on the next projection. That was not a hypothetical — it was
 * reproducible by going from the landing page to the anatomy page.
 *
 * So both factories are wrapped to register their scene, and the shell calls
 * disposeAll() immediately before it replaces the markup. */
const live = new Set();

function track(scene) {
  if (scene) live.add(scene);
  return scene;
}

window.Scenes = {
  createAnatomyScene: (host, opts) => track(createAnatomyScene(host, opts)),
  createStudioScene: (host, opts) => track(createStudioScene(host, opts)),

  /* Called by the shell on every navigation. Disposal is wrapped because a
     scene that has already lost its canvas can throw on teardown, and a
     failure to clean up must not prevent the next page from rendering. */
  disposeAll() {
    live.forEach(s => {
      try { s.destroy(); } catch (e) { console.warn('scene teardown:', e); }
    });
    live.clear();
  },
  active: () => live.size,

  webgl: webglAvailable(),
  /* Named so a page can say which library produced a figure in the thesis. */
  engine: 'three.js r169 (vendored, no CDN)',
};

window.dispatchEvent(new Event('scenes-ready'));
