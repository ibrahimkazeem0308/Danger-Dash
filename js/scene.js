import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

export let scene, camera, renderer;

let road;
let laneLines = [];

export function initScene() {
  console.log("initScene started");
  try {
    scene = new THREE.Scene();
    console.log("Scene created");
    scene.background = new THREE.Color(0x0f172a);

    camera = new THREE.PerspectiveCamera(
      60,
      window.innerWidth / window.innerHeight,
      0.1,
      200
    );
    console.log("Camera created");
    camera.position.set(0, 6, 10);
    camera.lookAt(0, 1, 0);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    console.log("Renderer created");
    renderer.setSize(window.innerWidth, window.innerHeight);
    document.body.appendChild(renderer.domElement);
    console.log("Renderer appended to DOM");

    /* -------- LIGHTS -------- */
    const ambient = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambient);

    const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
    dirLight.position.set(5, 10, 5);
  scene.add(dirLight);

  /* -------- ROAD -------- */
  const roadGeo = new THREE.PlaneGeometry(12, 200);
  const roadMat = new THREE.MeshStandardMaterial({ color: 0x1e293b });

  road = new THREE.Mesh(roadGeo, roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.z = -90;
  scene.add(road);

  /* -------- LANE LINES -------- */
  createLaneLines();

  window.addEventListener("resize", onResize);
  console.log("initScene completed successfully");
  } catch (error) {
    console.error("Error in initScene:", error);
    throw error;
  }
}

function createLaneLines() {
  const lineGeo = new THREE.PlaneGeometry(0.15, 8);
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xffffff });

  const xPositions = [-2, 2];

  for (let x of xPositions) {
    for (let i = 0; i < 20; i++) {
      const line = new THREE.Mesh(lineGeo, lineMat);
      line.rotation.x = -Math.PI / 2;
      line.position.set(x, 0.01, -i * 10);
      scene.add(line);
      laneLines.push(line);
    }
  }
}

/* -------- ROAD MOVEMENT (CALLED FROM GAME LOOP) -------- */
export function updateRoad(speed) {
  road.position.z += speed;

  if (road.position.z > 0) {
    road.position.z = -90;
  }

  laneLines.forEach((line) => {
    line.position.z += speed;

    if (line.position.z > 5) {
      line.position.z = -200;
    }
  });
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
