/**
 * 3D Laptop Animation Module — scene, transform targets, render loop.
 * Driven by scroll-controls.js's initLaptopSpin() via setLaptopSpinTarget(); no scroll logic of its own.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// ===== DEVELOPMENT TOGGLE =====
const ANIMATIONS_ENABLED = true; // set false to disable the 3D laptop
// ==============================

// ============================================
// ANIMATION CONTROLS
// ============================================
// Visual target values only — timing/duration comes from scroll-controls.js via setLaptopSpinTarget().
const animationControls = {
	// Scale (multiplier of base model size), tracks spinProgress.
	startScale: .9,
	endScale: 3,

	// X position (horizontal), tracks spinProgress.
	startX: -.5,
	endX: 0,

	// Y position (vertical), tracks spinProgress.
	startY: 0,
	endY: -2.9,

	// Y-rotation (left/right spin), tracks spinProgress.
	startRotationY: Math.PI * -1.24,
	endRotationY: 0,

	// X-rotation (tilt), tracks spinProgress.
	startRotationX: .2,
	endRotationX: -.62,

	// Floating animation
	floatingEnabled: true,
	floatingAmount: 0.1,
	floatingSpeed: 0.0005,

	// Lid hinge (degrees) — drives the "Bevels_2" node directly, tracks spinProgress.
	startLidAngle: 45,
	endLidAngle: 80
};

// ============================================
// LIGHTING CONTROLS
// ============================================
// Five lights total: ambient fill, key, animated back/rim, a fill on the
// shadow side, and a light aimed only at the open interior. Dropped the lid
// light (was pure black — no visible effect).
const lightingControls = {
	// Flat ambient fill — keeps unlit faces from going pure black.
	ambientIntensity: 1.2,

	// Key light — primary directional light.
	mainIntensity: 2.2,
	mainPosition: { x: 5, y: 10, z: 7 },

	// Back/rim light — separates the lid from the background; intensity
	// animated on scroll (dynamicBackLight below), so no static fallback needed.
	backLightEnabled: true,
	dynamicBackLight: true,
	backLightStartIntensity: 1,
	backLightEndIntensity: .5,
	backPosition: { x: 0, y: 5, z: -10 },

	// Fill light — lifts the shadowed side so the case doesn't look flat.
	fillIntensity: .8,
	fillPosition: { x: -5, y: 5, z: -5 },

	// Interior light — aimed down into the open keyboard/interior side only.
	// Dimmed 20% (1.1 -> 0.88) on top of the material darkening below.
	interiorIntensity: 0.1,
	interiorPosition: { x: 0, y: 10, z: 2 }
};

// ============================================
// MODULE STATE
// ============================================
let container = null;
let initialized = false; // guards setters/render loop when there's no laptop canvas on the page

let isVisible = false;
let animationFrameId = null;
let isTabVisible = true;

let scene, camera, renderer, isMobile;
let laptop = null;
let lidNode = null; // "Bevels_2" — the lid/screen assembly, hinge-rotated directly
let backLight = null;
let baseScale = 1;

// Spin stage — spinProgress advances toward spinTarget at a constant rate over spinDurationMs.
// Set via setLaptopSpinTarget(), called by scroll-controls.js's initLaptopSpin().
let spinProgress = 0;
let spinTarget = 0;
let spinDurationMs = 2000; // fallback only

let lastFrameTime = null; // for computing dt; reset on render-loop restart to avoid a big first-frame jump

// Floating-only frames (no scroll input arriving) are throttled well below display
// refresh — the bob is slow and subtle, so this is invisible but cuts idle GPU work a lot.
const FLOAT_FPS = 24;
const FLOAT_FRAME_MS = 1000 / FLOAT_FPS;
let lastFloatRenderTime = 0;

// setLaptopSpinProgress jumps spinProgress/spinTarget together each call, so scroll
// scrubbing never trips the spinProgress!==spinTarget check — track real input recency instead.
let lastSpinInputTime = 0;
const SCRUB_IDLE_MS = 200; // no throttling until this long after the last scroll update

// Keeps rendering briefly once fully open, rather than cutting off the instant progress hits 1.
let spinCompleteAt = null;
const SPIN_COMPLETE_GRACE_MS = 500;

// Lid hinge rotates purely around local axis (-1, 0, 0), matching the GLB's baked clip.
const LID_HINGE_AXIS = new THREE.Vector3(-1, 0, 0);

function setLidAngle(degrees) {
	if (!lidNode) return;
	lidNode.quaternion.setFromAxisAngle(LID_HINGE_AXIS, THREE.MathUtils.degToRad(degrees));
}

// ============================================
// LID STICKERS — single plane parented to the lid node ("Bevels_2") so it
// moves with it as it opens. Coordinates are local to the lid mesh, whose
// exterior (back) face sits at y ≈ 0.0255 — confirmed against the logo mesh
// ("Object_9"), which sits at the same y. Plane matches the panel exactly:
// x:[-0.55, 0.55], z:[0, 0.77] (z=0 is the hinge edge, z=0.77 the top edge).
// Artwork is one transparent PNG at that aspect ratio (1.1 : 0.77) — edit
// stickers-lid.png directly in Photoshop, no code changes needed.
// ============================================
const STICKER_WIDTH = 1.1;
const STICKER_HEIGHT = 0.77;
// colorSpace must be set explicitly — TextureLoader defaults to linear, which washes out an sRGB PNG.
const stickerTexture = new THREE.TextureLoader().load('/jslucas/images/stickers-lid.png');
stickerTexture.colorSpace = THREE.SRGBColorSpace;

// Called once lidNode is available. Plane faces +Y (the lid's true outward
// normal, matching the logo mesh's side) and sits just proud of the shell, so
// it's properly occluded once open and only visible pre-open.
function addLidStickers() {
	// MeshStandardMaterial (not Basic) so the sticker responds to the scene's
	// lights instead of rendering at flat, unlit full brightness.
	const material = new THREE.MeshStandardMaterial({
		map: stickerTexture,
		transparent: true,
		side: THREE.DoubleSide,
		roughness: 0.7,
		metalness: 0
	});
	const sticker = new THREE.Mesh(new THREE.PlaneGeometry(STICKER_WIDTH, STICKER_HEIGHT), material);
	sticker.position.set(0, 0.027, STICKER_HEIGHT / 2);
	sticker.rotation.x = -Math.PI / 2;
	sticker.rotation.z = Math.PI; // corrects for the 180° flip the x-rotation introduces
	lidNode.add(sticker);
}

// ============================================
// SCREEN OVERLAYS — vignette gradient + camera-dot cover, both parented to
// the lid node. Positions/sizes measured directly from the GLB's own mesh
// bounding boxes (screen = "Object_7", camera light = "Object_12"), so they
// track exactly regardless of hinge angle.
// depthTest is on so the lid's own solid mesh correctly hides these when the
// screen is facing away from the camera (closed/back view) — see fix below.
// ============================================
const SCREEN_SIZE = { width: 1.0433, height: 0.6544 };
const SCREEN_CENTER = { x: 0.0004, y: 0.0104, z: 0.3859 };
const CAMERA_COVER_SIZE = 0.012;
const CAMERA_COVER_CENTER = { x: 0.0112, y: 0.0083, z: 0.7401 };

const gradientTexture = new THREE.TextureLoader().load('/jslucas/images/screen-gradient.svg');
const cameraCoverTexture = new THREE.TextureLoader().load('/jslucas/images/camera-cover.svg');

function addScreenOverlays() {
	// polygonOffset nudges these in front of the coincident screen mesh — same fix as
	// "Object_4" below, needed now depthTest is on (avoids both z-fighting and lid bleed-through).
	const gradient = new THREE.Mesh(
		new THREE.PlaneGeometry(SCREEN_SIZE.width, SCREEN_SIZE.height),
		new THREE.MeshBasicMaterial({
			map: gradientTexture, transparent: true, side: THREE.DoubleSide,
			polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8
		})
	);
	gradient.position.set(SCREEN_CENTER.x, SCREEN_CENTER.y, SCREEN_CENTER.z);
	gradient.rotation.x = Math.PI / 2;
	gradient.renderOrder = 10;
	lidNode.add(gradient);

	const cameraCover = new THREE.Mesh(
		new THREE.PlaneGeometry(CAMERA_COVER_SIZE, CAMERA_COVER_SIZE),
		new THREE.MeshBasicMaterial({
			map: cameraCoverTexture, transparent: true, side: THREE.DoubleSide,
			polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8
		})
	);
	cameraCover.position.set(CAMERA_COVER_CENTER.x, CAMERA_COVER_CENTER.y, CAMERA_COVER_CENTER.z);
	cameraCover.rotation.x = Math.PI / 2;
	cameraCover.renderOrder = 11;
	lidNode.add(cameraCover);
}

// Gentle at both ends, steady through the middle — quintic in either direction crammed
// nearly all the motion into one end of the spin's scroll range and felt like a sudden flick.
function easeInOutCubic(t) {
	return t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
}

// ============================================
// PUBLIC API
// ============================================

// Sets the spin target (1 = open, 0 = closed) and optional duration (ms). Called by initLaptopSpin().
export function setLaptopSpinTarget(target, durationMs) {
	if (!initialized) return;
	if (typeof durationMs === 'number') spinDurationMs = durationMs;
	spinTarget = target;
	lastSpinInputTime = performance.now();
	startRenderLoop();
}

// Jumps spinProgress straight to a scroll-driven value (0–1) — no ramp, so it can't lag behind scrub input.
export function setLaptopSpinProgress(progress) {
	if (!initialized) return;
	// scroll-controls.js keeps calling this at progress===1 for the rest of the hero's pinned
	// range (the grow stage, past SPIN_END) — only treat it as "still spinning" if it actually moved.
	const stillMoving = progress !== spinProgress;
	spinProgress = progress;
	spinTarget = progress;
	if (stillMoving) lastSpinInputTime = performance.now();
	startRenderLoop();
}

// ============================================
// RENDER LOOP — only runs when needed
// ============================================
function shouldRender() {
	if (!isVisible || !isTabVisible || !laptop) return false;
	if (spinProgress !== spinTarget) return true; // eased setLaptopSpinTarget() path still moving
	if (performance.now() - lastSpinInputTime < SCRUB_IDLE_MS) return true; // scroll input still arriving
	if (spinProgress < 1) return animationControls.floatingEnabled; // idle pre-open — floating bob only
	// Fully open and idle — keep rendering briefly past completion, then stop.
	return spinCompleteAt !== null && performance.now() - spinCompleteAt < SPIN_COMPLETE_GRACE_MS;
}

function startRenderLoop() {
	if (!initialized) return;
	if (!animationFrameId && shouldRender()) {
		console.log('▶ Starting render loop');
		lastFrameTime = null; // avoid one huge dt jump on the first frame after being stopped
		animate();
	}
}

function stopRenderLoop() {
	if (animationFrameId && !shouldRender()) {
		console.log('⏸ Stopping render loop');
		cancelAnimationFrame(animationFrameId);
		animationFrameId = null;
	}
}

// Applies the current transform for spinProgress. Shared by the render loop and the initial render.
function updateLaptopTransform() {
	const now = performance.now();
	const dt = lastFrameTime === null ? 0 : now - lastFrameTime;
	lastFrameTime = now;

	// spinProgress advances toward spinTarget at a constant rate so it can reverse cleanly mid-flight.
	if (spinProgress !== spinTarget) {
		const step = dt / spinDurationMs;
		spinProgress = spinTarget > spinProgress
			? Math.min(spinProgress + step, spinTarget)
			: Math.max(spinProgress - step, spinTarget);
	}

	const easedProgress = easeInOutCubic(spinProgress);

	laptop.rotation.y = animationControls.startRotationY -
		(easedProgress * (animationControls.startRotationY - animationControls.endRotationY));

	laptop.rotation.x = animationControls.startRotationX + (easedProgress * animationControls.endRotationX);

	// Lid hinge angle, same progress curve as rotation above.
	if (lidNode) {
		const lidAngle = animationControls.startLidAngle +
			(easedProgress * (animationControls.endLidAngle - animationControls.startLidAngle));
		setLidAngle(lidAngle);
	}

	// Scale: startScale -> endScale.
	const currentScaleMultiplier = animationControls.startScale +
		(easedProgress * (animationControls.endScale - animationControls.startScale));
	const currentScale = baseScale * currentScaleMultiplier;
	laptop.scale.setScalar(currentScale);

	// X position (horizontal): startX -> endX.
	const baseX = animationControls.startX +
		(easedProgress * (animationControls.endX - animationControls.startX));
	laptop.position.x = baseX;

	// Y position (vertical): startY -> endY.
	const baseY = animationControls.startY +
		(easedProgress * (animationControls.endY - animationControls.startY));

	// Floating animation on top, fades out as spin nears its end.
	let floatingOffset = 0;
	if (animationControls.floatingEnabled) {
		const floatingFade = 1 - spinProgress;
		const time = Date.now() * animationControls.floatingSpeed;
		floatingOffset = (Math.sin(time) * animationControls.floatingAmount +
			Math.sin(time * 0.5) * (animationControls.floatingAmount * 0.6)) * floatingFade;
	}

	laptop.position.y = baseY + floatingOffset;

	// Dynamic back light intensity
	if (backLight && lightingControls.dynamicBackLight) {
		backLight.intensity = lightingControls.backLightStartIntensity -
			(easedProgress * (lightingControls.backLightStartIntensity - lightingControls.backLightEndIntensity));
	}
}

// Optimized animation loop - only runs when needed
function animate() {
	if (!shouldRender()) {
		stopRenderLoop();
		return;
	}

	animationFrameId = requestAnimationFrame(animate);

	// Mark the moment the spin first reaches fully open, so the grace period above has a start time.
	if (spinProgress >= 1) {
		if (spinCompleteAt === null) spinCompleteAt = performance.now();
	} else {
		spinCompleteAt = null;
	}

	// Only throttle once scroll input has genuinely stopped — never during an active scrub,
	// even though setLaptopSpinProgress() sets spinProgress === spinTarget on every call.
	const now = performance.now();
	if (now - lastSpinInputTime >= SCRUB_IDLE_MS) {
		if (now - lastFloatRenderTime < FLOAT_FRAME_MS) return;
		lastFloatRenderTime = now;
	}

	if (laptop) {
		updateLaptopTransform();
	}

	renderer.render(scene, camera);
}

// ============================================
// ENTRY POINT
// ============================================
export function initLaptop3D() {
	// Early exit if animations disabled
	if (!ANIMATIONS_ENABLED) {
		console.log('🎨 3D Laptop animation disabled for development');
		return;
	}

	container = document.getElementById('laptop-3d-canvas-inner');

	// Exit if container doesn't exist (not on this page)
	if (!container) return;

	initialized = true;

	console.log('Initializing OPTIMIZED 3D Laptop Animation...');

	// Get asset paths from data attributes
	const assetsPath = {
		models: container.dataset.modelsPath
	};

	// Helper function to show errors
	function showError(message) {
		console.error(message);
		const errorDiv = document.getElementById('laptop-3d-error-message');
		const loadingDiv = document.getElementById('laptop-3d-loading');
		if (loadingDiv) loadingDiv.style.display = 'none';
		if (errorDiv) {
			errorDiv.style.display = 'block';
			errorDiv.innerHTML = `<strong>Error Loading Model</strong><br><br>${message}<br><br>Check browser console (F12) for details`;
		}
	}

	// Scene setup
	scene = new THREE.Scene();
	scene.background = null;

	// Camera
	camera = new THREE.PerspectiveCamera(
		45,
		window.innerWidth / window.innerHeight,
		0.1,
		1000
	);
	camera.position.set(0, 2, 8);
	camera.lookAt(0, 0, 0);

	// Renderer with lower pixel ratio on mobile for better performance
	isMobile = window.innerWidth < 768;
	renderer = new THREE.WebGLRenderer({
		// MSAA is costly here and competes with scroll for frame budget — traded off for smoother scroll.
		antialias: false,
		alpha: true,
		powerPreference: 'high-performance'
	});
	renderer.setSize(window.innerWidth, window.innerHeight);
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1 : 2));
	// Shadows are off entirely — no shadow map, so no shadow-related config below.
	renderer.shadowMap.enabled = false;
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	renderer.toneMappingExposure = 1.0;

	container.appendChild(renderer.domElement);

	// Lighting setup
	const ambientLight = new THREE.AmbientLight(0xffffff, lightingControls.ambientIntensity);
	scene.add(ambientLight);

	const mainLight = new THREE.DirectionalLight(0xffffff, lightingControls.mainIntensity);
	mainLight.position.set(
		lightingControls.mainPosition.x,
		lightingControls.mainPosition.y,
		lightingControls.mainPosition.z
	);
	scene.add(mainLight);

	if (lightingControls.backLightEnabled) {
		backLight = new THREE.DirectionalLight(0xffffff, lightingControls.backLightStartIntensity);
		backLight.position.set(
			lightingControls.backPosition.x,
			lightingControls.backPosition.y,
			lightingControls.backPosition.z
		);
		scene.add(backLight);
	}

	const fillLight = new THREE.DirectionalLight(0xffffff, lightingControls.fillIntensity);
	fillLight.position.set(
		lightingControls.fillPosition.x,
		lightingControls.fillPosition.y,
		lightingControls.fillPosition.z
	);
	scene.add(fillLight);

	const interiorLight = new THREE.DirectionalLight(0xffffff, lightingControls.interiorIntensity);
	interiorLight.position.set(
		lightingControls.interiorPosition.x,
		lightingControls.interiorPosition.y,
		lightingControls.interiorPosition.z
	);
	scene.add(interiorLight);

	// GLB embeds its own textures/materials — no separate loading pass needed.
	const modelFile = assetsPath.models + '/macbook-lg.glb';

	loadLaptopModel();

	function loadLaptopModel() {
		const loader = new GLTFLoader();
		console.log('Starting to load model from:', modelFile);

		loader.load(
			modelFile,
			(gltf) => {
				console.log('✓ Model loaded successfully!');
				laptop = gltf.scene;

				// "Bevels_2" is the lid/screen hinge node — angle driven manually via setLidAngle(), not the baked clip.
				lidNode = laptop.getObjectByName('Bevels_2');
				if (lidNode) {
					setLidAngle(animationControls.startLidAngle);
					// addLidStickers(); // disabled for now — re-enable once artwork's ready
					addScreenOverlays();
				} else {
					console.warn('⚠ Could not find "Bevels_2" lid node on this model — lid angle controls will have no effect.');
				}

				// Screen ("Material.002") is unlit flat colour — a real screen shouldn't catch scene lighting.
				const screenMaterial = new THREE.MeshBasicMaterial({ color: 0xDCD3C6 });

				// Base/keyboard-deck meshes only (not the lid's own "Object_5"/"Object_8") —
				// their baseColor is set directly in the GLB, so lighting can't touch them; scaled here instead.
				const INTERIOR_DARK_MESHES = ['Object_18', 'Object_19', 'Object_20', 'Object_29'];

				laptop.traverse((child) => {
					if (child.isMesh) {
						if (child.material && child.material.name === 'Material.002') {
							child.material = screenMaterial;
						}

						// "Object_4" z-fights with the screen at scroll-scale — polygonOffset nudges it behind.
						if (child.name === 'Object_4') {
							child.material = child.material.clone();
							child.material.polygonOffset = true;
							child.material.polygonOffsetFactor = 4;
							child.material.polygonOffsetUnits = 4;
						}

						if (INTERIOR_DARK_MESHES.includes(child.name)) {
							child.material = child.material.clone();
							child.material.color.multiplyScalar(0.8);
						}
					}
				});

				// Center and scale the model
				const box = new THREE.Box3().setFromObject(laptop);
				const center = box.getCenter(new THREE.Vector3());
				const size = box.getSize(new THREE.Vector3());

				console.log('Model size:', size);
				console.log('Model center:', center);

				const maxDim = Math.max(size.x, size.y, size.z);
				baseScale = 3 / maxDim;

				const initialScale = baseScale * animationControls.startScale;
				laptop.scale.setScalar(initialScale);

				laptop.position.sub(center.multiplyScalar(baseScale * animationControls.startScale));
				laptop.position.y = animationControls.startY;

				laptop.rotation.y = animationControls.startRotationY;
				laptop.rotation.x = animationControls.startRotationX;

				scene.add(laptop);

				console.log('✓ Model added to scene successfully!');

				const loadingDiv = document.getElementById('laptop-3d-loading');
				if (loadingDiv) loadingDiv.style.display = 'none';

				// Render once immediately so the laptop is visible before spin triggers.
				updateLaptopTransform();
				renderer.render(scene, camera);

				// No-op unless setLaptopSpinTarget() has already set a different target.
				startRenderLoop();
			},
			(xhr) => {
				const percentComplete = xhr.total > 0 ? (xhr.loaded / xhr.total) * 100 : 0;
				console.log(`Loading progress: ${Math.round(percentComplete)}%`);
				const loadingDiv = document.getElementById('laptop-3d-loading');
				if (loadingDiv) {
					loadingDiv.textContent = `Loading: ${Math.round(percentComplete)}%`;
				}
			},
			(error) => {
				console.error('✗ Error loading GLB model:', error);
				showError(`Failed to load macbook-lg.glb file.<br><br>Expected location: ${modelFile}<br><br>Error: ${error.message || 'Unknown error'}`);
			}
		);
	}

	// ============================================
	// VISIBILITY OBSERVERS
	// ============================================

	// IntersectionObserver - only render when laptop is visible
	const observer = new IntersectionObserver((entries) => {
		entries.forEach(entry => {
			isVisible = entry.isIntersecting;
			console.log('Laptop visibility changed:', isVisible);

			if (isVisible) {
				startRenderLoop();
			} else {
				stopRenderLoop();
			}
		});
	}, {
		threshold: 0.1 // Trigger when 10% visible
	});

	observer.observe(container);

	// Page Visibility API - pause when tab is inactive
	document.addEventListener('visibilitychange', () => {
		isTabVisible = !document.hidden;
		console.log('Tab visibility changed:', isTabVisible);

		if (isTabVisible && isVisible) {
			startRenderLoop();
		} else {
			stopRenderLoop();
		}
	});

	// Resize the actual render buffer to fill the viewport — no fixed aspect, no CSS scaling.
	function handleResize() {
		const currentWidth = window.innerWidth;
		const currentHeight = window.innerHeight;

		camera.aspect = currentWidth / currentHeight;
		camera.updateProjectionMatrix();

		renderer.setSize(currentWidth, currentHeight);
		renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1 : 2));

		if (laptop && isVisible && isTabVisible) {
			renderer.render(scene, camera);
		}
	}

	window.addEventListener('resize', handleResize);
	handleResize();
}
