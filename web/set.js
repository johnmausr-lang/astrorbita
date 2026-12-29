import * as T from "three";
import { GLTFLoader } from "/addons/loaders/GLTFLoader.js";
let screen,
  scene,
  camera,
  ready = false,
  shot = 0;
function render() {
  if (!ready || screen.domElement.hidden) return;
  camera.lookAt(0, 0, -1);
  screen.render(scene, camera);
}
function resize() {
  if (!screen) return;
  const w = innerWidth,
    h = innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  screen.setSize(w, h, false);
  render();
}
window.moveStudio = async (phase, i) => {
  const id = ++shot;
  if (phase === "off") {
    if (screen) screen.domElement.hidden = true;
    return;
  }
  if (!screen) {
    const canvas = document.createElement("canvas");
    if (!canvas.getContext("webgl2", { alpha: true, antialias: true })) return;
    screen = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
    document.getElementById("studio").append(canvas);
    scene = new T.Scene();
    camera = new T.PerspectiveCamera(51, 1, 0.1, 80);
    camera.position.set(0, 0.3, 7);
    resize();
    addEventListener("resize", resize);
    const gltf = await new GLTFLoader().loadAsync("/arena.glb");
    scene.add(gltf.scene);
    ready = true;
    render();
  }
  if (id !== shot) return;
  screen.domElement.hidden = false;
  const cut = phase === "break",
    x = (i % 2 ? 1 : -1) * (cut ? 4 : 0.45),
    z = cut ? 6.6 : 8;
  if (window.gsap && !matchMedia("(prefers-reduced-motion: reduce)").matches)
    gsap.to(camera.position, {
      x,
      y: cut ? 1.15 : 0.1,
      z,
      duration: cut ? 2.3 : 0.85,
      overwrite: true,
      ease: "power2.inOut",
      onUpdate: render,
    });
  else {
    camera.position.set(x, 0, z);
    render();
  }
};
