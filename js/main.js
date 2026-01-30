import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
import { initScene, scene, camera, renderer, updateRoad } from "./scene.js";
import { GameState } from "./gamestate.js";

/* ================== CONSTANTS ================== */
const lanes = [-3, 0, 3];
const laneSmooth = 0.15;

const BASE_SPEED = 0.25;
const SPEED_INCREMENT = 0.0005;
const MAX_SPEED = 1.2;

const obstacleSpawnBase = 1200;
const coinSpawnBase = 800;

const SWIPE_THRESHOLD = 40;

/* ================== JUMP PHYSICS ================== */
const JUMP_FORCE = 0.18;
const GRAVITY = 0.015;
const GROUND_LEVEL = 1;
const DUCK_LEVEL = 0.8;

let playerVelocityY = 0;
let isJumping = false;
let isDucking = false;

/* ================== GAME STATE ================== */
let player;
let police;
let currentLane = 1;

let obstacles = [];
let coins = [];
let sceneryObjects = [];

// Gifts / power-ups
let gifts = [];
let lastGiftTime = 0;
const giftSpawnBase = 12000; // ms

let powerUps = {
  shield: { active: false, expiresAt: 0 },
  skate: { active: false, expiresAt: 0 }
};

let skateboardMesh = null;
// Particles for pickups/expire
let particles = [];

// Audio
const audioCtx = typeof AudioContext !== 'undefined' ? new AudioContext() : null;

// Default speed boost multiplier
const SPEED_BOOST_MULTIPLIER = 1.6;
powerUps.speed = { active: false, expiresAt: 0, multiplier: SPEED_BOOST_MULTIPLIER };

let lastObstacleTime = 0;
let lastCoinTime = 0;
let lastScenerySpawn = 0;

let gameSpeed = BASE_SPEED;
let isRunning = false;

/* ================== UI ================== */
const startScreen = document.getElementById("startScreen");
const gameOverScreen = document.getElementById("gameOverScreen");
const hud = document.getElementById("hud");
const powerUpElem = document.getElementById("powerUp");

document.getElementById("startBtn").onclick = startGame;
document.getElementById("restartBtn").onclick = () => window.location.reload();

/* ================== INPUT (KEYBOARD) ================== */
window.addEventListener("keydown", (e) => {
  if (!isRunning) return;

  if (e.key === "ArrowLeft" || e.key === "a") {
    currentLane = Math.max(0, currentLane - 1);
  }

  if (e.key === "ArrowRight" || e.key === "d") {
    currentLane = Math.min(lanes.length - 1, currentLane + 1);
  }

  if (e.key === " " || e.key === "ArrowUp" || e.key === "w") {
    e.preventDefault();
    if (player.position.y <= GROUND_LEVEL + 0.1) {
      playerVelocityY = JUMP_FORCE;
      isJumping = true;
    }
  }

  if (e.key === "ArrowDown" || e.key === "s") {
    isDucking = true;
  }
});

window.addEventListener("keyup", (e) => {
  if (e.key === "ArrowDown" || e.key === "s") {
    isDucking = false;
  }
});

/* ================== INPUT (TOUCH) ================== */
let touchStartX = 0;
let touchStartY = 0;

window.addEventListener("touchstart", (e) => {
  touchStartX = e.changedTouches[0].screenX;
  touchStartY = e.changedTouches[0].screenY;
});

window.addEventListener("touchend", (e) => {
  if (!isRunning) return;

  const touchEndX = e.changedTouches[0].screenX;
  const touchEndY = e.changedTouches[0].screenY;
  const deltaX = touchEndX - touchStartX;
  const deltaY = touchStartY - touchEndY;

  // Jump on upward swipe
  if (deltaY > SWIPE_THRESHOLD && player.position.y <= GROUND_LEVEL + 0.1) {
    playerVelocityY = JUMP_FORCE;
    isJumping = true;
    return;
  }

  // Duck on downward swipe
  if (deltaY < -SWIPE_THRESHOLD) {
    isDucking = true;
    setTimeout(() => { isDucking = false; }, 500); // Duck for 0.5 seconds
    return;
  }

  if (Math.abs(deltaX) < SWIPE_THRESHOLD) return;

  if (deltaX > 0) {
    currentLane = Math.min(lanes.length - 1, currentLane + 1);
  } else {
    currentLane = Math.max(0, currentLane - 1);
  }
});

/* ================== PLAYER ================== */
let playerLimbs = {};

function initPlayer() {
  // Create a group to hold all player parts
  player = new THREE.Group();
  
  // Head
  const headGeometry = new THREE.SphereGeometry(0.35, 16, 16);
  const skinMaterial = new THREE.MeshStandardMaterial({ color: 0xf4a460 });
  const head = new THREE.Mesh(headGeometry, skinMaterial);
  head.position.y = 1.4;
  player.add(head);
  
  // Body
  const bodyGeometry = new THREE.CapsuleGeometry(0.3, 0.8, 4, 8);
  const clothMaterial = new THREE.MeshStandardMaterial({ color: 0x3498db });
  const body = new THREE.Mesh(bodyGeometry, clothMaterial);
  body.position.y = 0.6;
  player.add(body);
  
  // Left Arm
  const armGeometry = new THREE.CapsuleGeometry(0.15, 0.7, 4, 8);
  const leftArm = new THREE.Mesh(armGeometry, clothMaterial);
  leftArm.rotation.z = Math.PI / 6;
  leftArm.position.set(-0.5, 0.8, 0);
  player.add(leftArm);
  
  // Right Arm
  const rightArm = new THREE.Mesh(armGeometry, clothMaterial);
  rightArm.rotation.z = -Math.PI / 6;
  rightArm.position.set(0.5, 0.8, 0);
  player.add(rightArm);
  
  // Left Leg
  const legGeometry = new THREE.CapsuleGeometry(0.15, 0.7, 4, 8);
  const pantsMaterial = new THREE.MeshStandardMaterial({ color: 0x2c3e50 });
  const leftLeg = new THREE.Mesh(legGeometry, pantsMaterial);
  leftLeg.position.set(-0.25, 0, 0);
  player.add(leftLeg);
  
  // Right Leg
  const rightLeg = new THREE.Mesh(legGeometry, pantsMaterial);
  rightLeg.position.set(0.25, 0, 0);
  player.add(rightLeg);
  
  // Store limbs for animation
  playerLimbs = { leftArm, rightArm, leftLeg, rightLeg };
  
  // Position the player group
  player.position.set(lanes[currentLane], 1, 0);
  scene.add(player);
}

/* ================== POLICE ================== */
let policeLimbs = {};

function initPolice() {
  // Create a group to hold all police parts
  police = new THREE.Group();
  
  // Head
  const headGeometry = new THREE.SphereGeometry(0.35, 16, 16);
  const skinMaterial = new THREE.MeshStandardMaterial({ color: 0xf4a460 });
  const head = new THREE.Mesh(headGeometry, skinMaterial);
  head.position.y = 1.4;
  police.add(head);
  
  // Body (police uniform - dark blue)
  const bodyGeometry = new THREE.CapsuleGeometry(0.3, 0.8, 4, 8);
  const policeMaterial = new THREE.MeshStandardMaterial({ color: 0x1a472a });
  const body = new THREE.Mesh(bodyGeometry, policeMaterial);
  body.position.y = 0.6;
  police.add(body);
  
  // Left Arm
  const armGeometry = new THREE.CapsuleGeometry(0.15, 0.7, 4, 8);
  const leftArm = new THREE.Mesh(armGeometry, policeMaterial);
  leftArm.rotation.z = Math.PI / 6;
  leftArm.position.set(-0.5, 0.8, 0);
  police.add(leftArm);
  
  // Right Arm
  const rightArm = new THREE.Mesh(armGeometry, policeMaterial);
  rightArm.rotation.z = -Math.PI / 6;
  rightArm.position.set(0.5, 0.8, 0);
  police.add(rightArm);
  
  // Left Leg
  const legGeometry = new THREE.CapsuleGeometry(0.15, 0.7, 4, 8);
  const legMaterial = new THREE.MeshStandardMaterial({ color: 0x000000 });
  const leftLeg = new THREE.Mesh(legGeometry, legMaterial);
  leftLeg.position.set(-0.25, 0, 0);
  police.add(leftLeg);
  
  // Right Leg
  const rightLeg = new THREE.Mesh(legGeometry, legMaterial);
  rightLeg.position.set(0.25, 0, 0);
  police.add(rightLeg);
  
  // Store limbs for animation
  policeLimbs = { leftArm, rightArm, leftLeg, rightLeg };
  
  // Position the police closer behind the player to be visible and threatening
  police.position.set(lanes[currentLane], 1, 8);
  scene.add(police);
}

/* ================== OBSTACLES ================== */
function createHouse() {
  const house = new THREE.Group();
  
  // House body (main wall) - MUCH BIGGER
  const wallGeo = new THREE.BoxGeometry(2.0, 2.5, 2.0);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd4705f });
  const wall = new THREE.Mesh(wallGeo, wallMat);
  wall.position.y = 1.25;
  house.add(wall);
  
  // Roof (triangle/pyramid)
  const roofGeo = new THREE.ConeGeometry(1.5, 1.3, 4);
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x8b0000 });
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.position.y = 2.8;
  roof.rotation.y = Math.PI / 4;
  house.add(roof);
  
  // Door
  const doorGeo = new THREE.BoxGeometry(0.5, 1.0, 0.1);
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x654321 });
  const door = new THREE.Mesh(doorGeo, doorMat);
  door.position.set(0, 0.8, 1.01);
  house.add(door);
  
  // Window 1
  const windowGeo = new THREE.BoxGeometry(0.4, 0.4, 0.05);
  const windowMat = new THREE.MeshStandardMaterial({ color: 0x87ceeb });
  const window1 = new THREE.Mesh(windowGeo, windowMat);
  window1.position.set(-0.5, 1.6, 1.01);
  house.add(window1);
  
  // Window 2
  const window2 = new THREE.Mesh(windowGeo, windowMat);
  window2.position.set(0.5, 1.6, 1.01);
  house.add(window2);
  
  // Window 3 (upper)
  const window3 = new THREE.Mesh(windowGeo, windowMat);
  window3.position.set(-0.5, 2.2, 1.01);
  house.add(window3);
  
  // Window 4 (upper)
  const window4 = new THREE.Mesh(windowGeo, windowMat);
  window4.position.set(0.5, 2.2, 1.01);
  house.add(window4);
  
  return house;
}

function createCar() {
  const car = new THREE.Group();
  
  // Car body (main chassis) - MUCH BIGGER
  const bodyGeo = new THREE.BoxGeometry(1.4, 1.2, 2.8);
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xff4444 });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = 0.8;
  car.add(body);
  
  // Car top (cabin)
  const topGeo = new THREE.BoxGeometry(1.2, 0.9, 1.4);
  const topMat = new THREE.MeshStandardMaterial({ color: 0xcc0000 });
  const top = new THREE.Mesh(topGeo, topMat);
  top.position.y = 1.6;
  top.position.z = -0.3;
  car.add(top);
  
  // Wheel 1 (front left)
  const wheelGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.3, 16);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x333333 });
  const wheel1 = new THREE.Mesh(wheelGeo, wheelMat);
  wheel1.rotation.z = Math.PI / 2;
  wheel1.position.set(-0.8, 0.55, 0.8);
  car.add(wheel1);
  
  // Wheel 2 (front right)
  const wheel2 = new THREE.Mesh(wheelGeo, wheelMat);
  wheel2.rotation.z = Math.PI / 2;
  wheel2.position.set(0.8, 0.55, 0.8);
  car.add(wheel2);
  
  // Wheel 3 (back left)
  const wheel3 = new THREE.Mesh(wheelGeo, wheelMat);
  wheel3.rotation.z = Math.PI / 2;
  wheel3.position.set(-0.8, 0.55, -0.9);
  car.add(wheel3);
  
  // Wheel 4 (back right)
  const wheel4 = new THREE.Mesh(wheelGeo, wheelMat);
  wheel4.rotation.z = Math.PI / 2;
  wheel4.position.set(0.8, 0.55, -0.9);
  car.add(wheel4);
  
  // Windows
  const windowGeo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
  const windowMat = new THREE.MeshStandardMaterial({ color: 0x4db8ff });
  const window1 = new THREE.Mesh(windowGeo, windowMat);
  window1.position.set(-0.4, 1.4, 0.2);
  car.add(window1);
  
  const window2 = new THREE.Mesh(windowGeo, windowMat);
  window2.position.set(0.4, 1.4, 0.2);
  car.add(window2);
  
  // Headlights
  const lightGeo = new THREE.SphereGeometry(0.2, 8, 8);
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xffff00, emissive: 0xffff00 });
  const light1 = new THREE.Mesh(lightGeo, lightMat);
  light1.position.set(-0.4, 0.9, 1.4);
  car.add(light1);
  
  const light2 = new THREE.Mesh(lightGeo, lightMat);
  light2.position.set(0.4, 0.9, 1.4);
  car.add(light2);
  
  return car;
}

/* ================== SCENERY ================== */
function createShop() {
  const shop = new THREE.Group();
  
  // Shop building
  const buildingGeo = new THREE.BoxGeometry(2, 2.5, 1.2);
  const buildingMat = new THREE.MeshStandardMaterial({ color: 0xf4a460 });
  const building = new THREE.Mesh(buildingGeo, buildingMat);
  building.position.y = 1.25;
  shop.add(building);
  
  // Roof
  const roofGeo = new THREE.ConeGeometry(1.3, 0.8, 4);
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x8b4513 });
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.position.y = 2.5;
  roof.rotation.y = Math.PI / 4;
  shop.add(roof);
  
  // Large shop window 1
  const windowGeo = new THREE.BoxGeometry(0.8, 1, 0.05);
  const windowMat = new THREE.MeshStandardMaterial({ color: 0xffff99 });
  const window1 = new THREE.Mesh(windowGeo, windowMat);
  window1.position.set(-0.7, 1.2, 0.61);
  shop.add(window1);
  
  // Large shop window 2
  const window2 = new THREE.Mesh(windowGeo, windowMat);
  window2.position.set(0.7, 1.2, 0.61);
  shop.add(window2);
  
  // Door
  const doorGeo = new THREE.BoxGeometry(0.4, 1.2, 0.05);
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x654321 });
  const door = new THREE.Mesh(doorGeo, doorMat);
  door.position.set(0, 0.6, 0.61);
  shop.add(door);
  
  // Shop sign
  const signGeo = new THREE.BoxGeometry(1.5, 0.4, 0.1);
  const signMat = new THREE.MeshStandardMaterial({ color: 0xff0000 });
  const sign = new THREE.Mesh(signGeo, signMat);
  sign.position.set(0, 2.7, 0.6);
  shop.add(sign);
  
  return shop;
}

function createLamp() {
  const lamp = new THREE.Group();
  
  // Pole
  const poleGeo = new THREE.CylinderGeometry(0.08, 0.08, 2.5, 8);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x333333 });
  const pole = new THREE.Mesh(poleGeo, poleMat);
  pole.position.y = 1.25;
  lamp.add(pole);
  
  // Light bulb
  const bulbGeo = new THREE.SphereGeometry(0.15, 8, 8);
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffff00, emissive: 0xffff00 });
  const bulb = new THREE.Mesh(bulbGeo, bulbMat);
  bulb.position.y = 2.6;
  lamp.add(bulb);
  
  return lamp;
}

function createTree() {
  const tree = new THREE.Group();
  
  // Trunk
  const trunkGeo = new THREE.CylinderGeometry(0.2, 0.25, 1.5, 8);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8b4513 });
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 0.75;
  tree.add(trunk);
  
  // Foliage (green sphere)
  const foliageGeo = new THREE.SphereGeometry(0.8, 8, 8);
  const foliageMat = new THREE.MeshStandardMaterial({ color: 0x228b22 });
  const foliage = new THREE.Mesh(foliageGeo, foliageMat);
  foliage.position.y = 1.8;
  tree.add(foliage);
  
  return tree;
}

function spawnScenery() {
  // Create scenery on both sides of the road at regular intervals
  const sceneryTypes = ['shop', 'lamp', 'tree'];
  
  for (let z = -100; z < 100; z += 15) {
    // Left side
    const leftType = sceneryTypes[Math.floor(Math.random() * sceneryTypes.length)];
    let leftScenery;
    
    if (leftType === 'shop') {
      leftScenery = createShop();
    } else if (leftType === 'lamp') {
      leftScenery = createLamp();
    } else {
      leftScenery = createTree();
    }
    
    leftScenery.position.set(-7, 0, z);
    scene.add(leftScenery);
    sceneryObjects.push(leftScenery);
    
    // Right side
    const rightType = sceneryTypes[Math.floor(Math.random() * sceneryTypes.length)];
    let rightScenery;
    
    if (rightType === 'shop') {
      rightScenery = createShop();
    } else if (rightType === 'lamp') {
      rightScenery = createLamp();
    } else {
      rightScenery = createTree();
    }
    
    rightScenery.position.set(7, 0, z);
    scene.add(rightScenery);
    sceneryObjects.push(rightScenery);
  }
}

function spawnNewSceneryPair(z) {
  // Spawn a single pair of scenery at position z
  const sceneryTypes = ['shop', 'lamp', 'tree'];
  
  // Left side
  const leftType = sceneryTypes[Math.floor(Math.random() * sceneryTypes.length)];
  let leftScenery;
  
  if (leftType === 'shop') {
    leftScenery = createShop();
  } else if (leftType === 'lamp') {
    leftScenery = createLamp();
  } else {
    leftScenery = createTree();
  }
  
  leftScenery.position.set(-7, 0, z);
  scene.add(leftScenery);
  sceneryObjects.push(leftScenery);
  
  // Right side
  const rightType = sceneryTypes[Math.floor(Math.random() * sceneryTypes.length)];
  let rightScenery;
  
  if (rightType === 'shop') {
    rightScenery = createShop();
  } else if (rightType === 'lamp') {
    rightScenery = createLamp();
  } else {
    rightScenery = createTree();
  }
  
  rightScenery.position.set(7, 0, z);
  scene.add(rightScenery);
  sceneryObjects.push(rightScenery);
}

function spawnObstacle() {
  // Three obstacle types spawn based on game progression
  let obstacle;
  const random = Math.random();
  
  // Calculate score progression (0 to 1)
  const scoreProgression = Math.min(GameState.score / 500, 1.0);
  
  // High obstacles (duck): 20% early -> 35% late
  const highObstacleChance = 0.2 + (scoreProgression * 0.15);
  
  // Big obstacles (dodge): 30% early -> 45% late
  const bigObstacleChance = 0.3 + (scoreProgression * 0.15);
  
  // Small obstacles (jump): 50% early -> 20% late
  const smallObstacleChance = 1.0 - highObstacleChance - bigObstacleChance;
  
  // Determine which obstacle to spawn based on random value
  if (random < highObstacleChance) {
    // High obstacles that require ducking
    obstacle = createHighObstacle();
  } else if (random < highObstacleChance + bigObstacleChance) {
    // Large unjumpable obstacles (house or car) - need lane dodging
    const isBigObstacle = Math.random() > 0.5;
    obstacle = isBigObstacle ? createHouse() : createCar();
    obstacle.isBig = true;
  } else {
    // Small jumpable obstacles (crates and rocks)
    obstacle = createSmallObstacle();
  }

  obstacle.position.set(
    lanes[Math.floor(Math.random() * lanes.length)],
    0,
    -40
  );

  scene.add(obstacle);
  obstacles.push(obstacle);
}

function createSmallObstacle() {
  // Create small obstacles that can be jumped over
  const types = Math.random();
  const obstacle = new THREE.Group();
  
  if (types < 0.5) {
    // Small box (crate) - jumpable
    const geo = new THREE.BoxGeometry(0.8, 0.6, 0.8);
    const mat = new THREE.MeshStandardMaterial({ color: 0xcd853f });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 0.3;
    obstacle.add(mesh);
    
    // Add some visual detail with stripes
    const stripeGeo = new THREE.BoxGeometry(0.9, 0.1, 0.9);
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0x8b4513 });
    const stripe1 = new THREE.Mesh(stripeGeo, stripeMat);
    stripe1.position.y = 0.2;
    obstacle.add(stripe1);
  } else {
    // Small rock/boulder - jumpable
    const geo = new THREE.SphereGeometry(0.45, 8, 8);
    const mat = new THREE.MeshStandardMaterial({ color: 0x8b7355 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 0.45;
    obstacle.add(mesh);
  }
  
  // Mark as small obstacle (can be jumped over)
  obstacle.isSmall = true;
  
  return obstacle;
}

function createHighObstacle() {
  // Create high obstacles that require ducking to pass under
  // Tall structure with barrier at chest height that forces ducking
  const obstacle = new THREE.Group();
  
  // High beam/pipe structure - positioned at barrier height
  const mainGeo = new THREE.BoxGeometry(3.5, 0.5, 1.2);
  const mainMat = new THREE.MeshStandardMaterial({ color: 0x696969 });
  const mainBeam = new THREE.Mesh(mainGeo, mainMat);
  mainBeam.position.y = 1.5; // At chest/head height when running
  obstacle.add(mainBeam);
  
  // Support pillars - TALL pillars from ground to beam
  const pillarGeo = new THREE.BoxGeometry(0.4, 3.0, 0.4);
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x555555 });
  const pillar1 = new THREE.Mesh(pillarGeo, pillarMat);
  pillar1.position.set(-1.5, 1.5, 0);
  obstacle.add(pillar1);
  
  const pillar2 = new THREE.Mesh(pillarGeo, pillarMat);
  pillar2.position.set(1.5, 1.5, 0);
  obstacle.add(pillar2);
  
  // Add top section above the beam for more structure
  const topGeo = new THREE.BoxGeometry(3.5, 0.4, 1.2);
  const topMat = new THREE.MeshStandardMaterial({ color: 0x777777 });
  const topBeam = new THREE.Mesh(topGeo, topMat);
  topBeam.position.y = 2.8;
  obstacle.add(topBeam);
  
  // Mark as high obstacle
  obstacle.isHigh = true;
  
  return obstacle;
}

/* ================== COINS ================== */
function spawnCoin() {
  const geometry = new THREE.CylinderGeometry(0.5, 0.5, 0.2, 16);
  const material = new THREE.MeshStandardMaterial({ color: 0xf39c12 });
  const coin = new THREE.Mesh(geometry, material);

  coin.rotation.x = Math.PI / 2;
  coin.position.set(
    lanes[Math.floor(Math.random() * lanes.length)],
    1.5,
    -40
  );

  scene.add(coin);
  coins.push(coin);
}

function createSkateboardMesh() {
  const board = new THREE.Group();
  const baseGeo = new THREE.BoxGeometry(1.2, 0.1, 0.4);
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x222222 });
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.position.y = 0.15;
  board.add(base);
  return board;
}

function createGift(type) {
  if (type === "shield") {
    const geo = new THREE.SphereGeometry(0.6, 12, 12);
    const mat = new THREE.MeshStandardMaterial({ color: 0x00ffff, emissive: 0x00ffff });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(lanes[Math.floor(Math.random() * lanes.length)], 1.4, -40);
    mesh.giftType = "shield";
    scene.add(mesh);
    gifts.push(mesh);
  } else if (type === "skate") {
    const geo = new THREE.BoxGeometry(0.9, 0.18, 0.36);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffcc00, emissive: 0xffcc00 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(lanes[Math.floor(Math.random() * lanes.length)], 0.6, -40);
    mesh.giftType = "skate";
    scene.add(mesh);
    gifts.push(mesh);
  } else if (type === "speed") {
    const geo = new THREE.BoxGeometry(0.9, 0.9, 0.2);
    const mat = new THREE.MeshStandardMaterial({ color: 0xff66aa, emissive: 0xff66aa });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(lanes[Math.floor(Math.random() * lanes.length)], 0.9, -40);
    mesh.giftType = "speed";
    scene.add(mesh);
    gifts.push(mesh);
  }
}

function spawnGift(time) {
  const interval = Math.max(8000, giftSpawnBase - GameState.score * 10);
  if (time - lastGiftTime > interval) {
    // choose between shield, skate, speed
    const r = Math.random();
    const type = r < 0.34 ? "shield" : (r < 0.67 ? "skate" : "speed");
    createGift(type);
    lastGiftTime = time;
  }
}

function activatePowerUp(type, time) {
  if (!powerUps[type]) return;
  powerUps[type].active = true;
  powerUps[type].expiresAt = time + 30000; // 30s

  // pickup visual + sound
  createParticleBurst(player.position, type === 'skate' ? 0xffcc00 : (type === 'speed' ? 0xff66aa : 0x00ffff));
  playPickupSound(type);

  if (type === "skate") {
    if (!skateboardMesh) skateboardMesh = createSkateboardMesh();
    skateboardMesh.position.set(0, 0.12, 0);
    player.add(skateboardMesh);
  }
  if (type === "speed") {
    // speed multiplier already stored in powerUps.speed.multiplier
  }
}

function deactivatePowerUp(type) {
  if (!powerUps[type]) return;
  powerUps[type].active = false;
  powerUps[type].expiresAt = 0;

  // expire visual + sound
  createParticleBurst(player.position, type === 'skate' ? 0x777777 : (type === 'speed' ? 0xff4444 : 0x66ffff));
  playExpireSound(type);

  if (type === "skate" && skateboardMesh) {
    try { player.remove(skateboardMesh); } catch (e) {}
    skateboardMesh = null;
  }
}

function createParticleBurst(pos, color = 0xffffff) {
  for (let i = 0; i < 12; i++) {
    const geo = new THREE.SphereGeometry(0.06, 6, 6);
    const mat = new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 1 });
    const p = new THREE.Mesh(geo, mat);
    p.position.copy(pos);
    p.velocity = new THREE.Vector3((Math.random() - 0.5) * 0.8, Math.random() * 0.8, (Math.random() - 0.5) * 0.8);
    p.life = 600 + Math.random() * 400; // ms
    p.created = performance.now();
    scene.add(p);
    particles.push(p);
  }
}

function playPickupSound(type) {
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  o.connect(g);
  g.connect(audioCtx.destination);
  if (type === 'skate') { o.frequency.setValueAtTime(880, now); }
  else if (type === 'speed') { o.frequency.setValueAtTime(660, now); }
  else { o.frequency.setValueAtTime(1000, now); }
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(0.12, now + 0.01);
  o.start(now);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
  o.stop(now + 0.26);
}

function playExpireSound(type) {
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  o.connect(g);
  g.connect(audioCtx.destination);
  o.type = 'sine';
  if (type === 'skate') o.frequency.setValueAtTime(240, now);
  else if (type === 'speed') o.frequency.setValueAtTime(320, now);
  else o.frequency.setValueAtTime(200, now);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(0.08, now + 0.01);
  o.start(now);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
  o.stop(now + 0.52);
}

/* ================== COLLISION ================== */
function collide(a, b, dist = 1.4) {
  return a.position.distanceTo(b.position) < dist;
}

/* ================== GAME FLOW ================== */
function startGame() {
  startScreen.classList.add("hidden");
  hud.classList.remove("hidden");

  GameState.score = 0;
  GameState.coins = 0;

  gameSpeed = BASE_SPEED;
  isRunning = true;
  
  // Spawn scenery on game start
  spawnScenery();
}

function endGame() {
  isRunning = false;

  hud.classList.add("hidden");
  gameOverScreen.classList.remove("hidden");

  document.getElementById("finalScore").textContent =
    Math.floor(GameState.score);
  document.getElementById("finalCoins").textContent =
    GameState.coins;
}

/* ================== GAME LOOP ================== */
function gameLoop(time) {
  requestAnimationFrame(gameLoop);

  if (!isRunning) {
    renderer.render(scene, camera);
    return;
  }

  /* ---- SPEED PROGRESSION ---- */
  // base progression based on score
  let baseSpeed = Math.min(
    BASE_SPEED + GameState.score * SPEED_INCREMENT,
    MAX_SPEED
  );
  // apply speed boost multiplier when active
  if (powerUps.speed && powerUps.speed.active) {
    baseSpeed = Math.min(baseSpeed * powerUps.speed.multiplier, MAX_SPEED * powerUps.speed.multiplier);
  }
  gameSpeed = baseSpeed;
  

  /* ---- PLAYER MOVE ---- */
  const targetX = lanes[currentLane];
  player.position.x += (targetX - player.position.x) * laneSmooth;

  /* ---- JUMP PHYSICS ---- */
  if (isJumping || player.position.y > GROUND_LEVEL) {
    playerVelocityY -= GRAVITY;
    player.position.y += playerVelocityY;
    
    // Prevent going below ground level
    if (player.position.y <= GROUND_LEVEL) {
      player.position.y = GROUND_LEVEL;
      playerVelocityY = 0;
      isJumping = false;
    }
  }

  /* ---- DUCKING ---- */
  if (isDucking && player.position.y <= GROUND_LEVEL + 0.1) {
    player.position.y = DUCK_LEVEL;
  } else if (!isJumping && !isDucking) {
    player.position.y = GROUND_LEVEL;
  }

  /* ---- PLAYER RUNNING ANIMATION ---- */
  const runSpeed = gameSpeed * 8;
  const armSwing = Math.sin(time * runSpeed * 0.01) * 0.6;
  const legSwing = Math.sin(time * runSpeed * 0.01) * 0.8;
  
  playerLimbs.leftArm.rotation.x = armSwing;
  playerLimbs.rightArm.rotation.x = -armSwing;
  playerLimbs.leftLeg.rotation.x = legSwing;
  playerLimbs.rightLeg.rotation.x = -legSwing;

  /* ---- POLICE CHASE ---- */
  // Police moves forward with game speed + progressive boost based on score
  const policeSpeedMultiplier = 1.2 + (GameState.score * 0.001);
  police.position.z += gameSpeed * policeSpeedMultiplier;
  
  // Police follows player's lane with smooth transition
  const policeTargetX = lanes[currentLane];
  police.position.x += (policeTargetX - police.position.x) * laneSmooth;
  
  // Police gets more aggressive as they get closer
  const policeDistance = police.position.z - player.position.z;
  const policeSpeedBoost = Math.max(0, 1 - (policeDistance / 15)) * 0.3;
  
  // Police running animation
  const policeArmSwing = Math.sin(time * runSpeed * 0.01) * 0.6;
  const policeLegSwing = Math.sin(time * runSpeed * 0.01) * 0.8;
  
  policeLimbs.leftArm.rotation.x = policeArmSwing;
  policeLimbs.rightArm.rotation.x = -policeArmSwing;
  policeLimbs.leftLeg.rotation.x = policeLegSwing;
  policeLimbs.rightLeg.rotation.x = -policeLegSwing;
  
  // Check if police catches player (when they get very close in Z)
  if (police.position.z < player.position.z + 1) {
    endGame();
  }

  /* ---- SPAWN RATE ADJUSTMENT ---- */
  const obstacleInterval = Math.max(
    500,
    obstacleSpawnBase - GameState.score * 2
  );

  const coinInterval = Math.max(
    350,
    coinSpawnBase - GameState.score * 1
  );

  if (time - lastObstacleTime > obstacleInterval) {
    spawnObstacle();
    lastObstacleTime = time;
  }

  if (time - lastCoinTime > coinInterval) {
    spawnCoin();
    lastCoinTime = time;
  }

  // Spawn gifts
  spawnGift(time);

  /* ---- SPAWN NEW SCENERY ---- */
  // Spawn scenery every 800ms to maintain continuous environment
  if (time - lastScenerySpawn > 800) {
    // Spawn at z = -100 (far ahead where player will go)
    spawnNewSceneryPair(-100);
    lastScenerySpawn = time;
  }

  /* ---- OBSTACLES ---- */
  obstacles.forEach((o, i) => {
    o.position.z += gameSpeed;

    // Check collision with any obstacle
    if (collide(player, o)) {
      const clearedByJump = o.isSmall && isJumping && player.position.y > GROUND_LEVEL + 0.3;
      const clearedByDuck = o.isHigh && isDucking && player.position.y <= DUCK_LEVEL + 0.1;

      if (clearedByJump || clearedByDuck) {
        // allowed passage
      } else {
        // collision that would normally end the run
        if (powerUps.shield.active) {
          // shield active: ignore obstacle collisions
        } else if (powerUps.skate.active) {
          // skateboard absorbs the hit and disappears
          deactivatePowerUp("skate");
        } else if (powerUps.speed.active) {
          // speedboard doesn't protect, treat like normal (could be tuned)
          endGame();
        } else {
          endGame();
        }
      }
    }

    if (o.position.z > camera.position.z + 5) {
      scene.remove(o);
      obstacles.splice(i, 1);
    }
  });

  /* ---- GIFTS ---- */
  gifts.forEach((g, i) => {
    g.position.z += gameSpeed;

    if (collide(player, g, 1.4)) {
      // pick up
      activatePowerUp(g.giftType, time);
      scene.remove(g);
      gifts.splice(i, 1);
    }

    if (g.position.z > camera.position.z + 5) {
      scene.remove(g);
      gifts.splice(i, 1);
    }
  });

  /* ---- PARTICLES ---- */
  // update and remove particles
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    const age = performance.now() - p.created;
    if (age > p.life) {
      scene.remove(p);
      particles.splice(i, 1);
      continue;
    }
    // simple physics
    p.velocity.y -= 0.02;
    p.position.add(p.velocity.clone().multiplyScalar(0.016 * (gameSpeed * 6 + 1)));
    p.material.opacity = 1 - age / p.life;
  }

  /* ---- SCENERY ---- */
  sceneryObjects.forEach((s, i) => {
    s.position.z += gameSpeed;

    if (s.position.z > camera.position.z + 20) {
      scene.remove(s);
      sceneryObjects.splice(i, 1);
    }
  });

  /* ---- COINS ---- */
  coins.forEach((c, i) => {
    c.rotation.z += 0.1;
    c.position.z += gameSpeed;

    if (collide(player, c, 1.2)) {
      GameState.coins++;
      scene.remove(c);
      coins.splice(i, 1);
    }

    if (c.position.z > camera.position.z + 5) {
      scene.remove(c);
      coins.splice(i, 1);
    }
  });

  /* ---- SCORE ---- */
  GameState.score += gameSpeed * 0.6;
  document.getElementById("score").textContent =
    Math.floor(GameState.score);
  document.getElementById("coins").textContent =
    GameState.coins;

  // Update power-up HUD
  if (powerUpElem) {
    const now = time;
    // Build a list of active power-ups with remaining times
    const parts = [];
    for (const k of ['shield', 'skate', 'speed']) {
      if (powerUps[k] && powerUps[k].active && powerUps[k].expiresAt > now) {
        parts.push(`${k.charAt(0).toUpperCase() + k.slice(1)}: ${Math.ceil((powerUps[k].expiresAt - now) / 1000)}s`);
      }
    }
    powerUpElem.textContent = parts.length ? parts.join(' | ') : 'None';
    // Auto-expire
    if (powerUps.shield.active && powerUps.shield.expiresAt <= now) deactivatePowerUp("shield");
    if (powerUps.skate.active && powerUps.skate.expiresAt <= now) deactivatePowerUp("skate");
    if (powerUps.speed.active && powerUps.speed.expiresAt <= now) deactivatePowerUp("speed");
  }

  renderer.render(scene, camera);
}

/* ================== START ================== */
initScene();
initPlayer();
initPolice();
gameLoop();
