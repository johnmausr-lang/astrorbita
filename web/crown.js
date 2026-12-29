import * as T from "/three/three.module.js";
const canvas = document.createElement("canvas");
if (canvas.getContext("webgl2", { alpha: true, antialias: true })) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
  });
  renderer.setSize(300, 220, false);
  const camera = new T.PerspectiveCamera(32, 300 / 220, 0.1, 30);
  camera.position.set(0, 1.35, 7);
  camera.lookAt(0, 0.15, 0);
  const scene = new T.Scene(),
    group = new T.Group();
  scene.add(group);
  const gold = new T.MeshStandardMaterial({
    metalness: 0.78,
    roughness: 0.23,
    color: 0xffae24,
    side: T.DoubleSide,
  });
  const gem = new T.MeshPhysicalMaterial({
    color: 0x2929ff,
    roughness: 0.11,
    metalness: 0.34,
    clearcoat: 1,
    flatShading: true,
  });
  const sky = new T.Scene();
  sky.background = new T.Color(0x482337);
  for (let i = 0; i < 12; i++) {
    let a = (i * Math.PI) / 6;
    let panel = new T.Mesh(
      new T.PlaneGeometry(i % 2 ? 1 : 3, 10),
      new T.MeshBasicMaterial({
        color: new T.Color().setScalar(i % 3 ? 3 : 9),
      }),
    );
    panel.position.set(6 * Math.cos(a), i % 2 ? 4 : -3, 6 * Math.sin(a));
    panel.lookAt(0, 0, 0);
    sky.add(panel);
  }
  scene.environment = new T.PMREMGenerator(renderer).fromScene(
    sky,
    0,
    0.1,
    25,
    { size: 64 },
  ).texture;
  function add(g, m = gold) {
    let o = new T.Mesh(g, m);
    group.add(o);
    return o;
  }
  let verts = [],
    idx = [];
  for (let i = 0; i <= 240; i++) {
    const a = (i / 240) * Math.PI * 2,
      h = 1 - Math.pow(Math.abs(Math.sin(3 * a)), 0.65);
    for (let [rad, y] of [
      [1.14, -0.94],
      [1.29 + 0.4 * h, 0.18 + 1.12 * h],
    ]) {
      verts.push(rad * Math.sin(a), y, rad * Math.cos(a));
    }
    const j = i * 2;
    if (i) idx.push(j - 2, j, j + 1, j - 2, j + 1, j - 1);
    if (i % 40 === 0 && i !== 240)
      add(new T.SphereGeometry(0.129, 24, 16)).position.set(
        1.69 * Math.sin(a),
        1.3,
        1.69 * Math.cos(a),
      );
    if (i % 20 === 0 && i !== 240) {
      let stone = add(
        new T.OctahedronGeometry(i % 40 ? 0.13 : 0.31),
        i % 40 ? gold : gem,
      );
      stone.scale.set(0.73, 1.22, 0.55);
      stone.rotation.y = a;
      stone.position.set(1.27 * Math.sin(a), -0.25, 1.27 * Math.cos(a));
    }
  }
  let g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  add(g);
  for (let y of [-0.95, -0.74]) {
    let ring = add(
      new T.TorusGeometry(y === -0.95 ? 1.15 : 1.19, 0.079, 16, 96),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
  }
  for (let [x, y, z, c] of [
    [4, 3, 5, 0xffe6bf],
    [-3, 4, 0, 0xffdc9e],
    [0, 2, -4, 0x697fff],
  ]) {
    let light = new T.DirectionalLight(c, 3);
    light.position.set(x, y, z);
    scene.add(light);
  }
  let last = -100;
  function frame(t) {
    const mount = document.querySelector(".crest");
    if (mount && t - last > 40) {
      if (!canvas.isConnected) mount.replaceChildren(canvas);
      last = t;
      let a = matchMedia("(prefers-reduced-motion:reduce)").matches
        ? 0
        : t / 1000;
      group.rotation.set(
        0.05,
        0.4 * Math.sin(a * 0.75),
        -0.09 + 0.045 * Math.cos(a),
      );
      group.position.y = 0.075 * Math.sin(a * 1.6);
      renderer.render(scene, camera);
    }
    requestAnimationFrame(frame);
  }
  frame(0);
}
