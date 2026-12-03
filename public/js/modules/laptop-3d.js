/**
 * 3D laptop: scene, spin transform and render loop. No scroll logic of its own, the hero timeline in
 * scroll-controls.js feeds it a 0–1 progress via setLaptopSpinProgress(). Also poses #intro #screen
 * from the same eased values, so the DOM screen content stays locked to the model's screen. A second 0–1 from
 * setLaptopZoomProgress() pushes in after the spin: #laptop scales up and #screen grows to full size.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createRenderLoop } from '/jslucas/js/modules/render-loop.js';

// [closed, open] values, eased together by spin progress (scale and y use easeInExpo instead).
const SPIN = {
	scale: [.95, 5], // multiplier of base model size
	x: [-.8, 0],
	y: [-.3, -5],
	rotationY: [Math.PI * -1.24, 0],
	rotationX: [.2, -.42],
	lidAngle: [40, 80], // degrees, drives the "Bevels_2" hinge node directly
	backLight: [.3, .3] // rim light intensity
};

// Zoom phase. #laptop scales/moves until its screen sits on #screen's untransformed box (cover > 1 overshoots).
// #screen: matrix3d on the model through the spin, easing to an unstretched fit from settleFrom (spin 0–1).
// The zoom is then a plain scale to full size.
const ZOOM = { cover: 1, settleFrom: .6 };

// #screen is shrunk by this fraction towards the model screen's centre through the spin, so its edges sit inside
// the model's screen rather than over the bezel. Eases out over the settle, so it's exact by the end of the spin.
const SPIN_INSET = 0.03;

// Closed laptop's resting height above the viewport's middle, as a fraction of viewport height (centreRestPose).
// Shadow sits separately at 65vh (.laptop-shadow).
const REST_RAISE = 0.15;

// Below this aspect the camera widens, so the laptop scales with viewport width instead of height.
const FIT = { fov: 45, aspect: 16 / 10 };

const FLOAT = { amount: 0.1, speed: 0.0005 }; // idle bob, cut dead the instant scroll starts (not faded — a lingering wobble mid-scroll read as broken)

// Idle frames are throttled to 24fps, but never within SCRUB_IDLE_MS of the last scroll input.
const FLOAT_FRAME_MS = 1000 / 24;
const SCRUB_IDLE_MS = 200;

const LID_HINGE_AXIS = new THREE.Vector3(-1, 0, 0); // matches the GLB's baked clip

// Screen overlays, measured from the GLB's own mesh bounds (screen "Object_7", camera light "Object_12").
const SCREEN = { width: 1.0433, height: 0.6544, x: 0.0004, y: 0.0104, z: 0.396 };
const CAMERA_COVER = { width: 0.012, height: 0.012, x: 0.0112, y: 0.0083, z: 0.7401 };

// Corners in lid space, TL TR BR BL, of the largest centred area of the model's screen with #screen's own
// aspect. #screen is mapped onto these, so it's never stretched whatever the viewport ratio. The rest of the
// model's screen is filled with --screen-color. Rebuilt on resize (setScreenCorners).
let screenCorners = [];
function setScreenCorners(aspect) {
	const meshAspect = SCREEN.width / SCREEN.height;
	const w = aspect < meshAspect ? SCREEN.height * aspect : SCREEN.width;
	const h = aspect < meshAspect ? SCREEN.height : SCREEN.width / aspect;
	screenCorners = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([sx, sz]) =>
		new THREE.Vector3(SCREEN.x + sx * w / 2, SCREEN.y, SCREEN.z + sz * h / 2));
}
const corner = new THREE.Vector3();

// ─── Module state ───────────────────────────────────────────────────────
let scene, camera, renderer, loop, isMobile;
let laptop = null;
let laptopEl = null;
let domScreen = null;
let lidNode = null;
let backLight = null;
let baseScale = 1;
let spinProgress = 0;
let zoomProgress = 0;
let zoomEnd = null; // { scale, x, y } for --laptop-zoom*, measured once from the open pose
let zoomFrom = null; // { scale, origin, matrix } for #screen's zoom, from the same pose
let openNdc = null; // screen corners at spin 1, cached per viewport
let lastInputTime = 0;
let lastRenderTime = 0;

const lerp = ([a, b], t) => a + (b - a) * t;

// Gentle at both ends, steady through the middle. Quintic felt like a sudden flick
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
// Scale and y: ≈ cubic-bezier(.7, 0, .84, 0). Hold through the spin, then rush to their open values
const easeInExpo = (t) => (t === 0 ? 0 : 2 ** (10 * t - 10));

// ─── Public API ─────────────────────────────────────────────────────────
// Jumps straight to a scroll-driven 0–1 value, so it can't lag behind scrub input.
export function setLaptopSpinProgress(progress) {
	if (!loop) return;
	if (progress !== spinProgress) lastInputTime = performance.now(); // called repeatedly at 1 past SPIN_END. Only real movement counts
	spinProgress = progress;
	loop.start();
}

// Zoom after the spin, 0–1. Same input bookkeeping as the spin so the DOM screen keeps re-posing while idle-open.
export function setLaptopZoomProgress(progress) {
	if (!loop) return;
	if (progress !== zoomProgress) lastInputTime = performance.now();
	zoomProgress = progress;
	loop.start();
}

// ─── Scene pieces ───────────────────────────────────────────────────────
function setLidAngle(degrees) {
	lidNode?.quaternion.setFromAxisAngle(LID_HINGE_AXIS, THREE.MathUtils.degToRad(degrees));
}

// Plane parented to the lid, facing +Y like the screen mesh. polygonOffset lifts it clear of the
// coincident screen so depthTest can stay on (hides it correctly from the back view).
function overlayPlane(url, { width, height, x, y, z }, renderOrder) {
	const map = new THREE.TextureLoader().load(url);
	map.minFilter = THREE.LinearFilter; // NPOT SVG source; mipmaps were banding into blocky squares
	map.generateMipmaps = false;
	const mesh = new THREE.Mesh(
		new THREE.PlaneGeometry(width, height),
		new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 })
	);
	mesh.position.set(x, y, z);
	mesh.rotation.x = Math.PI / 2;
	mesh.renderOrder = renderOrder;
	return mesh;
}

function addLight(intensity, x, y, z) {
	const light = new THREE.DirectionalLight(0xffffff, intensity);
	light.position.set(x, y, z);
	scene.add(light);
	return light;
}

function prepareModel(gltf) {
	laptop = gltf.scene;

	lidNode = laptop.getObjectByName('Bevels_2');
	if (lidNode) {
		lidNode.add(overlayPlane('/jslucas/images/camera-cover.svg', CAMERA_COVER, 11));
	} else {
		console.warn('[laptop-3d] "Bevels_2" lid node missing, lid angle has no effect');
	}

	// Unlit, untone-mapped, so it matches #screen's --screen-color exactly where #screen's fit leaves gaps.
	const screenColor = domScreen && getComputedStyle(domScreen).getPropertyValue('--screen-color').trim();
	const screenMaterial = new THREE.MeshBasicMaterial({ color: screenColor || 0x000000, toneMapped: false });
	const interiorDarkMeshes = ['Object_18', 'Object_19', 'Object_20', 'Object_29']; // baseColor baked in GLB, so darken here

	laptop.traverse((child) => {
		if (!child.isMesh) return;
		if (child.material?.name === 'Material.002') child.material = screenMaterial;
		if (child.name === 'Object_4') { // z-fights with the screen at scroll scale
			child.material = child.material.clone();
			Object.assign(child.material, { polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 });
		}
		if (interiorDarkMeshes.includes(child.name)) {
			child.material = child.material.clone();
			child.material.color.multiplyScalar(0.8);
		}
	});

	// Normalise size, then centre depth only. x/y are owned by updateLaptopTransform
	const box = new THREE.Box3().setFromObject(laptop);
	const size = box.getSize(new THREE.Vector3());
	baseScale = 3 / Math.max(size.x, size.y, size.z);
	laptop.position.z = -box.getCenter(new THREE.Vector3()).z * baseScale * SPIN.scale[0];

	scene.add(laptop);
	centreRestPose();
}

// Rewrites SPIN.x[0]/y[0] so the closed laptop's on-screen silhouette is centred across the viewport and
// REST_RAISE of the viewport height above its middle. Re-solved whenever the camera's fov changes.
function centreRestPose() {
	const p = new THREE.Vector3(), target = new THREE.Vector3();
	for (let i = 0; i < 3; i++) {
		applyPose(0, 0);
		laptop.updateMatrixWorld(true);
		camera.updateMatrixWorld();
		let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, sumZ = 0, n = 0;
		laptop.traverse((child) => {
			const pos = child.isMesh && child.geometry.attributes.position;
			if (!pos) return;
			for (let v = 0; v < pos.count; v++) {
				p.fromBufferAttribute(pos, v).applyMatrix4(child.matrixWorld).project(camera);
				minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
				minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
				sumZ += p.z; n++;
			}
		});
		if (!n) return;
		// Shift by the world-space gap between the silhouette's centre and its target, at the laptop's depth.
		// NDC spans 2 for the full viewport height, so a raise of r viewport heights is 2r in NDC.
		const depth = sumZ / n;
		target.set(0, REST_RAISE * 2, depth).unproject(camera);
		p.set((minX + maxX) / 2, (minY + maxY) / 2, depth).unproject(camera);
		SPIN.x[0] += target.x - p.x;
		SPIN.y[0] += target.y - p.y;
	}
}

// ─── Render ─────────────────────────────────────────────────────────────
function updateLaptopTransform() {
	if (!openNdc && lidNode) {
		applyPose(1, 0);
		openNdc = projectScreenNDC();
	}
	const time = Date.now() * FLOAT.speed;
	const bob = spinProgress > 0 ? 0 : Math.sin(time) * FLOAT.amount + Math.sin(time * 0.5) * FLOAT.amount * 0.6;
	applyPose(spinProgress, bob);
	poseDomScreen();
}

function applyPose(progress, bob) {
	const t = easeInOutCubic(progress);

	laptop.rotation.y = lerp(SPIN.rotationY, t);
	laptop.rotation.x = lerp(SPIN.rotationX, t);
	laptop.scale.setScalar(baseScale * lerp(SPIN.scale, easeInExpo(progress)));
	laptop.position.x = lerp(SPIN.x, t);
	setLidAngle(lerp(SPIN.lidAngle, t));
	if (backLight) backLight.intensity = lerp(SPIN.backLight, t);
	laptop.position.y = lerp(SPIN.y, easeInExpo(progress)) + bob;
}

// Model's screen corners in NDC (-1 to 1), before any CSS scale.
function projectScreenNDC() {
	laptop.updateMatrixWorld(true);
	camera.updateMatrixWorld(); // project() needs this, and render() hasn't run yet on the first call
	return screenCorners.map((c) => {
		corner.copy(c);
		lidNode.localToWorld(corner).project(camera);
		return [corner.x, corner.y];
	});
}

// Scale and offset that land the open screen on #screen's untransformed box, where #screen's own zoom ends.
// Scale is the inverse of #screen's starting fit, so both grow at the same rate and stay locked the whole way.
// Everything in #screen-relative px (as toScreenPx). Translate is pre-scale px.
function measureZoomEnd(quad, fromScale) {
	const xs = quad.map(([x]) => x), ys = quad.map(([, y]) => y);
	const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
	const scale = ZOOM.cover / fromScale;
	const [sx, sy] = screenOrigin();
	const box = laptopEl.getBoundingClientRect(), ox = box.left + box.width / 2 - sx, oy = box.top + box.height / 2 - sy; // transform-origin
	const cx = domScreen.offsetWidth / 2, cy = domScreen.offsetHeight / 2;
	return { scale, x: cx - ox - ((x0 + x1) / 2 - ox) * scale, y: cy - oy - ((y0 + y1) / 2 - oy) * scale };
}

function applyLaptopZoom() {
	if (!laptopEl) return;
	const p = zoomProgress, { scale, x, y } = zoomEnd ?? { scale: 1, x: 0, y: 0 };
	laptopEl.style.setProperty('--laptop-zoom', 1 + (scale - 1) * p);
	laptopEl.style.setProperty('--laptop-zoom-x', x * p + 'px');
	laptopEl.style.setProperty('--laptop-zoom-y', y * p + 'px');
}

// #screen's untransformed top-left in viewport px.
function screenOrigin() {
	const parent = domScreen.parentElement.getBoundingClientRect();
	return [parent.left, Math.min(Math.max(parent.top, 0), parent.bottom - domScreen.offsetHeight)]; // sticky top: 0
}

// NDC to px, relative to #screen's untransformed top-left.
function toScreenPx(ndc) {
	const canvas = renderer.domElement.getBoundingClientRect(); // includes the --laptop-zoom transform
	const [sx, sy] = screenOrigin();
	return ndc.map(([x, y]) => [canvas.left + (x + 1) / 2 * canvas.width - sx, canvas.top + (1 - y) / 2 * canvas.height - sy]);
}

// Maps a W×H box onto quad TL TR BR BL (Heckbert square-to-quad), as column-major matrix3d values.
function quadMatrix([[x0, y0], [x1, y1], [x2, y2], [x3, y3]], W, H) {
	const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
	const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
	const den = dx1 * dy2 - dx2 * dy1;
	const g = (dx3 * dy2 - dx2 * dy3) / den, h = (dx1 * dy3 - dx3 * dy1) / den;
	const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3;
	return [a / W, d / W, 0, g / W, b / H, e / H, 0, h / H, 0, 0, 1, 0, x0, y0, 0, 1];
}

// Unstretched fit inside quad, centred, as matrix3d values (transform-origin 0 0).
function fitMatrix(quad) {
	const xs = quad.map(([x]) => x), ys = quad.map(([, y]) => y);
	const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
	const W = domScreen.offsetWidth, H = domScreen.offsetHeight;
	const s = Math.min((x1 - x0) / W, (y1 - y0) / H);
	return [s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1, 0, (x0 + x1) / 2 - s * W / 2, (y0 + y1) / 2 - s * H / 2, 0, 1];
}

// The same fit on the open screen, as a scale + origin for the zoom.
function measureZoomFrom(quad) {
	const xs = quad.map(([x]) => x), ys = quad.map(([, y]) => y);
	const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
	const W = domScreen.offsetWidth, H = domScreen.offsetHeight;
	const scale = Math.min((x1 - x0) / W, (y1 - y0) / H);
	const tx = (x0 + x1) / 2 - scale * W / 2, ty = (y0 + y1) / 2 - scale * H / 2;
	return {
		scale,
		origin: `${tx / (1 - scale)}px ${ty / (1 - scale)}px`,
		matrix: [scale, 0, 0, 0, 0, scale, 0, 0, 0, 0, 1, 0, tx, ty, 0, 1]
	};
}

// Spin: pinned to the model's screen, eased to the unstretched fit by the end. Zoom: scale only.
function poseDomScreen() {
	if (!domScreen || !openNdc) return;
	if (!zoomEnd || !zoomFrom) {
		const p = zoomProgress;
		zoomProgress = 0; // measure against the unzoomed laptop
		applyLaptopZoom();
		const quad = toScreenPx(openNdc); // #screen-relative, which is the viewport once it's stuck
		zoomFrom = measureZoomFrom(quad);
		zoomEnd = measureZoomEnd(quad, zoomFrom.scale);
		zoomProgress = p;
	}
	applyLaptopZoom();

	if (zoomProgress > 0 && spinProgress === 1) {
		domScreen.style.visibility = '';
		domScreen.style.transformOrigin = zoomFrom.origin;
		// none, not scale(1): any transform makes #screen the containing block for #brand-mark/#dock's position: fixed
		domScreen.style.transform = zoomProgress < 1 ? `scale(${zoomFrom.scale + (1 - zoomFrom.scale) * zoomProgress})` : 'none';
		return;
	}

	domScreen.style.transformOrigin = ''; // back to the SCSS 0 0 for matrix3d
	let quad = toScreenPx(projectScreenNDC());
	const [[x0, y0], [x1, y1], , [x3, y3]] = quad;
	const facing = (x1 - x0) * (y3 - y0) - (y1 - y0) * (x3 - x0) > 0;
	domScreen.style.visibility = facing ? '' : 'hidden';
	if (!facing) return;
	const k = Math.min(Math.max((spinProgress - ZOOM.settleFrom) / (1 - ZOOM.settleFrom), 0), 1);
	const settle = k * k * (3 - 2 * k); // smoothstep
	const inset = SPIN_INSET * (1 - settle);
	if (inset > 0) {
		const cx = quad.reduce((s, [x]) => s + x, 0) / 4, cy = quad.reduce((s, [, y]) => s + y, 0) / 4;
		quad = quad.map(([x, y]) => [x + (cx - x) * inset, y + (cy - y) * inset]);
	}
	const m = quadMatrix(quad, domScreen.offsetWidth, domScreen.offsetHeight);
	const fit = fitMatrix(quad); // follows the laptop's growth, lands on zoomFrom at spin 1
	domScreen.style.transform = `matrix3d(${m.map((v, i) => v + (fit[i] - v) * settle).join()})`;
}

function renderFrame() {
	const now = performance.now();
	const idle = now - lastInputTime >= SCRUB_IDLE_MS;
	if (idle && now - lastRenderTime < FLOAT_FRAME_MS) return;
	lastRenderTime = now;

	updateLaptopTransform();
	renderer.render(scene, camera);
}

// Holds the horizontal FOV of FIT.aspect on narrower screens. Wider screens keep FIT.fov.
function fitFov(aspect) {
	if (aspect >= FIT.aspect) return FIT.fov;
	const half = THREE.MathUtils.degToRad(FIT.fov / 2);
	return THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(half) * FIT.aspect / aspect));
}

// ─── Entry point ────────────────────────────────────────────────────────
export function initLaptop3D() {
	const container = document.getElementById('laptop-3d-canvas');
	if (!container) return;
	domScreen = document.querySelector('#screen');
	if (domScreen) domScreen.style.visibility = 'hidden'; // until the model's there to pin it to
	laptopEl = document.getElementById('laptop');

	scene = new THREE.Scene();
	camera = new THREE.PerspectiveCamera(FIT.fov, window.innerWidth / window.innerHeight, 0.1, 1000);
	camera.position.set(0, 2, 8);
	camera.lookAt(0, 0, 0);

	isMobile = window.innerWidth < 768;
	// No MSAA or shadows. Both cost frame budget that scroll needs more
	renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance' });
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	container.appendChild(renderer.domElement);

	scene.add(new THREE.AmbientLight(0xffffff, 1.2));
	addLight(2.2, 5, 10, 7); // key
	backLight = addLight(SPIN.backLight[0], 0, 5, -10); // rim, animated on scroll
	addLight(.8, -5, 5, -5); // fill for the shadow side
	addLight(.1, 0, 10, 2); // interior, aimed into the open keyboard

	loop = createRenderLoop(container, {
		render: renderFrame,
		// Still rendering while scroll input arrives, or idle-bobbing pre-open. Fully open and idle is static
		shouldRender: () => !!laptop && (performance.now() - lastInputTime < SCRUB_IDLE_MS || spinProgress < 1)
	});

	const loadingDiv = document.getElementById('laptop-3d-loading');
	const modelFile = container.dataset.modelsPath + '/macbook-lg-optimized.glb';

	new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(modelFile, (gltf) => {
		prepareModel(gltf);
		loadingDiv?.remove();
		updateLaptopTransform();
		renderer.render(scene, camera); // visible before any scroll arrives
		loop.start();
	}, undefined, (error) => {
		console.error('[laptop-3d] Failed to load', modelFile, error);
		if (loadingDiv) loadingDiv.textContent = '3D model failed to load';
	});

	// Render buffer fills the viewport, no CSS scaling
	function handleResize() {
		camera.aspect = window.innerWidth / window.innerHeight;
		const prevFov = camera.fov;
		camera.fov = fitFov(camera.aspect);
		camera.updateProjectionMatrix();
		renderer.setSize(window.innerWidth, window.innerHeight);
		renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1 : 2));
		if (domScreen) setScreenCorners(domScreen.offsetWidth / domScreen.offsetHeight);
		if (!laptop) return;
		if (camera.fov !== prevFov) centreRestPose(); // REST_RAISE is a share of the view, so it moves with fov
		zoomEnd = zoomFrom = openNdc = null; // re-measured for the new viewport
		updateLaptopTransform(); // re-fits #screen to the new sizes
		if (loop.isVisible()) renderer.render(scene, camera);
	}
	window.addEventListener('resize', handleResize);
	handleResize();
}
