/**
 * 3D laptop: scene, spin transform and render loop. No scroll logic of its own, the hero timeline in
 * scroll-controls.js feeds it a 0–1 progress via setLaptopSpinProgress(). Also poses #intro #screen
 * from the same eased values, so the DOM screen content stays locked to the model's screen. On desktop the spin
 * itself ends with the model's screen filling the window (measureOpen), so there's no zoom after it. Phones
 * (banded) still zoom after the spin: a second 0–1 from setLaptopZoomProgress(), #laptop scales up and #screen
 * grows to full size.
 *
 * The live model on every device, phones included.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createRenderLoop } from '/jslucas/js/modules/render-loop.js';

// [closed, open] values, eased together by spin progress (scale and y use easeInExpo instead, so most of the
// growth, the zoom in, comes at the end). On desktop the open scale, x and y are re-solved per viewport so the
// screen fills the window (measureOpen); the values here are the starting guess. The rest are yours to tune.
const SPIN = {
	scale: [.92, 5], // multiplier of base model size. .92: Figma 1862:8998's laptop, 420 of 1512 wide
	x: [-.8, 0],
	y: [-.3, -5],
	rotationY: [Math.PI * -1.24, 0],
	rotationX: [.2, -.42],
	lidAngle: [30, 80], // degrees, drives the "Bevels_2" hinge node directly
	backLight: [.3, .3] // rim light intensity
};

// Zoom phase. #laptop scales/moves until its screen sits on #screen's untransformed box (cover > 1 overshoots).
// Through the spin the model's screen shows a drawing of #screen (addScreenOverlay); #screen itself takes over
// at the spin's end, flat at its unstretched fit. The zoom is then a plain scale to full size.
const ZOOM = { cover: 1, pushFrom: .6 };
const LID_CLEAR = 6; // px the banded zoom carries the screen's top edge past the viewport's top, so no lid shows above it
// Where only a band of #screen shows on the laptop (phones), after the mobile prototype (Dec 2026). PHONE_POSE is in
// viewport widths: the open laptop's screen, endWidth wide with its top endTop down, under the hero's logo row, and
// the title alone on it, centred. The zoom then grows it over 0–pushFrom until it's the full width, its top come up
// to fullTop; then pushes on in over pushFrom–1, about the point that takes its top edge off the top of the viewport
// as its bottom edge (and the keyboard under it) goes off the bottom. #screen rides it at its fit until it's full
// width, then stays at full size while the title rises from the screen's middle to where it rests.
const PHONE_POSE = { endWidth: .71, endTop: .372, fullTop: .307 };
const OPEN_SCALE = 5; // SPIN.scale's open value; banded viewports scale it to PHONE_POSE.endWidth (measureOpen)
const OPEN_X = SPIN.x[1], OPEN_Y = SPIN.y[1];

// Closed laptop's resting offset from the viewport's middle (centreRestPose): REST_DROP down, in design px (1512
// wide, so it scales with the width as vw() does); REST_SHIFT right, as a fraction of viewport width (so -0.03 is
// 3vw left). Desktop only: phones place it on restSlot(). Shadow sits separately (.laptop-shadow).
const REST_DROP = 64; // Figma 1862:8998: the laptop centred at 50% + 64 (2026-12-10; was centred, and 0.12vh up before)
const REST_SHIFT = 0;
const restRaiseNdc = () => -2 * (REST_DROP * window.innerWidth / 1512) / window.innerHeight; // NDC spans 2 down the view

// Below this aspect the camera widens, so the laptop scales with viewport width instead of height.
const FIT = { fov: 45, aspect: 16 / 10 };

// Idle bob. Its clock only runs at rest, so the instant scroll starts the bob freezes where it is (no wobble mid-scroll),
// and that frozen offset eases out over the first REST_FADE of spin progress (no jolt). Scroll back up and it carries on.
const FLOAT = { amount: 0.1, speed: 0.0005 };
const REST_FADE = 0.15; // spin progress over which the idle bob and hover pose hand over to the scroll pose

// Mouse over the closed laptop: lifts it and opens the lid a little. Eased in/out, faded out by scroll like the bob.
const HOVER = { lift: 0.18, lid: 16.5, ease: 0.12 }; // world units, extra lid degrees, per-frame approach (at 60fps)
const HOVER_PAD = 0.02; // NDC padding round the resting silhouette that still counts as over the laptop

// Magnetic (mouse only, so desktop): near the closed laptop it leans towards the cursor, moving pull of the way to it
// and turning to face it, full strength over it and fading out reach (NDC) past its edges. Eased like the hover, and
// faded out by scroll like the bob. The shadow follows it across (--laptop-magnet-x, _3d-laptop.scss)
const MAGNET = { pull: 0.12, reach: 0.6, turn: 0.22, tip: 0.12, ease: 0.1 }; // share of the gap, NDC, radians per NDC

const LOADING_NOTE_DELAY = 2500; // ms before #laptop-3d-loading may show

// Idle frames are throttled to 24fps, but never within SCRUB_IDLE_MS of the last scroll input.
const FLOAT_FRAME_MS = 1000 / 24;
const SCRUB_IDLE_MS = 200;

const LID_HINGE_AXIS = new THREE.Vector3(-1, 0, 0); // matches the GLB's baked clip

// Screen overlays, measured from the GLB's own mesh bounds (screen "Object_7", camera light "Object_12").
const SCREEN = { width: 1.0433, height: 0.6544, x: 0.0004, y: 0.0104, z: 0.396 };
const CAMERA_COVER = { width: 0.012, height: 0.012, x: 0.0112, y: 0.0083, z: 0.7401 };

// Corners in lid space, TL TR BR BL, of the largest centred area of the model's screen with #screen's own
// aspect: where #screen's band sits when the spin hands over, so it's never stretched whatever the viewport ratio.
// The rest of the model's screen is filled with --screen-color. Rebuilt on resize (setScreenCorners).
let screenCorners = [];
// That area's size as shares of the model's screen, [width, height].
function screenFit(aspect) {
	const meshAspect = SCREEN.width / SCREEN.height;
	return aspect < meshAspect ? [SCREEN.height * aspect / SCREEN.width, 1] : [1, SCREEN.width / aspect / SCREEN.height];
}
function setScreenCorners(aspect) {
	const [fw, fh] = screenFit(aspect);
	const w = SCREEN.width * fw, h = SCREEN.height * fh;
	screenCorners = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([sx, sz]) =>
		new THREE.Vector3(SCREEN.x + sx * w / 2, SCREEN.y, SCREEN.z + sz * h / 2));
}
const corner = new THREE.Vector3();

// ─── Module state ───────────────────────────────────────────────────────
let scene, camera, renderer, loop;
let laptop = null;
let laptopEl = null;
let canvasEl = null; // the WebGL canvas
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
let bobClock = 0; // ms of rest time, drives the bob
let lastPoseTime = 0;
let restRect = null; // the resting silhouette's NDC bounds, for the hover hit test
let pointerNdc = null; // last mouse position in NDC, null when off the page
let hover = 0; // 0–1, eased towards hoverTarget()
let magnet = [0, 0]; // NDC, eased towards magnetTarget()
let magnetShadowX = 0;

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

// Called when the resting laptop is clicked. scroll-controls.js scrolls to where #main gains .active.
let clickHandler = null;
export function onLaptopClick(fn) {
	clickHandler = fn;
}

// Where the zoom's push starts (ZOOM.pushFrom), when this viewport has one (banded: phones); else null.
// scroll-controls.js plays the push through on a timer rather than scrubbing it.
export function laptopPushFrom() {
	return domScreen && isBanded(screenBand()) ? ZOOM.pushFrom : null;
}

// Desktop: the spin ends with the screen filling the window, so there's no zoom phase (scroll-controls.js).
export function laptopSpinFills() {
	return !!domScreen && !isBanded(screenBand());
}

// Zoom after the spin, 0–1. Same input bookkeeping as the spin so the DOM screen keeps re-posing while idle-open.
export function setLaptopZoomProgress(progress) {
	if (!loop) return;
	if (progress !== zoomProgress) lastInputTime = performance.now();
	zoomProgress = progress;
	loop.start();
	// The DOM side (#laptop zoom, #screen scale) must land even when the canvas has stopped rendering (scrolled
	// past, or scaled mostly off screen), or #screen freezes part-zoomed
	if (laptop && !loop.isVisible()) updateLaptopTransform();
}

// ─── Scene pieces ───────────────────────────────────────────────────────
function setLidAngle(degrees) {
	lidNode?.quaternion.setFromAxisAngle(LID_HINGE_AXIS, THREE.MathUtils.degToRad(degrees));
}

// Plane parented to the lid, facing +Y like the screen mesh. polygonOffset lifts it clear of the
// coincident screen so depthTest can stay on. Front side only: from behind, depth alone didn't hide it on iPhones,
// where that pull forward is strong enough at a slant to beat the lid's back, so the screen showed through mirrored.
function overlayPlane(url, { width, height, x, y, z }, renderOrder) {
	const map = new THREE.TextureLoader().load(url);
	map.minFilter = THREE.LinearFilter; // NPOT SVG source; mipmaps were banding into blocky squares
	map.generateMipmaps = false;
	const mesh = new THREE.Mesh(
		new THREE.PlaneGeometry(width, height),
		new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 })
	);
	mesh.position.set(x, y, z);
	mesh.rotation.x = Math.PI / 2;
	mesh.renderOrder = renderOrder;
	return mesh;
}

// ─── Screen texture ────────────────────────────────────
// A plane over the model's screen showing a drawing of #screen: the band that's pinned to the screen (screenBand),
// centred in it as #screen's own fit is (screenFit), and --screen-color round it. Drawn from #screen's live layout
// (paintScreen), so it follows the markup and styles, not a copy of them. Only the header and the title are drawn:
// everything else in #screen is hidden until the hero hands over. Always as the screen is when the spin hands over,
// whenever it's redrawn (a resize, maybe well down the page): without the badge and underline, which come in on
// #screen itself after (scroll-controls.js, initIntroAccents), and with the title's characters at rest.
const SCREEN_PAINT_ROOTS = '.header, .intro-heading';
const SCREEN_PAINT_SKIP = '.intro-title__badge, .intro-title__underline, #header-connect'; // all three come in after the hand-off
const SCREEN_PAINT_AT_REST = '[split-text] *'; // their transforms are animation states, never drawn
const MAX_TEXTURE_PX = 4096;
let screenOverlay = null;

function addScreenOverlay(color) {
	const mesh = new THREE.Mesh(
		new THREE.PlaneGeometry(SCREEN.width, SCREEN.height),
		new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: false, side: THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })
	);
	// Just in front of the model's screen (toward the viewer is -y here; that face is a hair off flat, y 0.0103 to
	// 0.0105, so a plane at SCREEN.y cuts through it and the two fight), still behind the camera cover (0.0083)
	mesh.position.set(SCREEN.x, SCREEN.y - 0.0006, SCREEN.z);
	mesh.rotation.x = Math.PI / 2;
	mesh.renderOrder = 10; // under the camera cover (11)
	mesh.visible = false; // until there's a drawing to show
	lidNode.add(mesh);
	screenOverlay = { mesh, color, canvas: document.createElement('canvas') };
}

// The effective opacity of el, up to (not including) #screen.
function opacityWithin(el) {
	let o = 1;
	for (let n = el; n && n !== domScreen; n = n.parentElement) o *= parseFloat(getComputedStyle(n).opacity);
	return o;
}

// Whether el is drawn at all: shown, not faded out, not wiped out by a clip, not masked to a band (those only
// show over dark sections, never on the screen).
function painted(el) {
	const cs = getComputedStyle(el);
	if (cs.display === 'none' || cs.visibility === 'hidden') return false;
	if (cs.maskImage && cs.maskImage !== 'none') return false;
	if (cs.webkitMaskImage && cs.webkitMaskImage !== 'none') return false;
	if (/100%/.test(cs.clipPath)) return false; // the underline, wiped out until the hero hands over
	return opacityWithin(el) > 0.01;
}

const isTransparent = (colour) => colour === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(colour);

// Outline of a box with its border-radius, for fills and strokes. 50% (or more) radii make an ellipse.
function boxPath(ctx, x, y, w, h, cs) {
	ctx.beginPath();
	const radius = cs.borderTopLeftRadius;
	if (radius.endsWith('%') && parseFloat(radius) >= 50) {
		ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
	} else {
		ctx.roundRect(x, y, w, h, Math.min(parseFloat(radius) || 0, w / 2, h / 2));
	}
}

// Draws the band of #screen (band-local CSS px) into ctx. Layout is read with #screen and any transformed element
// inside it set flat, then each transform is put back on the canvas, so rotated pieces (the "Hire a" badge) come
// out as they look. One level of transform deep, which is all the header and title use.
function paintScreen(ctx, band) {
	const roots = [...domScreen.querySelectorAll(SCREEN_PAINT_ROOTS)];
	const saved = {
		visibility: domScreen.style.visibility,
		transform: domScreen.style.transform,
		clipPath: domScreen.style.clipPath,
		bandTop: domScreen.style.getPropertyValue('--screen-band-top')
	};
	// Flat, but still a containing block for the fixed header, as it is while transformed
	domScreen.style.visibility = 'visible';
	domScreen.style.transform = 'matrix(1, 0, 0, 1, 0, 0)';
	domScreen.style.clipPath = 'none';
	domScreen.style.setProperty('--screen-band-top', spinBandTop(band) + 'px'); // as through the spin
	// Anything moving the roots from between them and #screen goes back to rest, as at the hand-off: .intro-scroll,
	// which rides the title up once the hero has landed, so a redraw (a resize) from further down the page would
	// otherwise catch the title up there
	const movers = [...new Set(roots.flatMap((root) => {
		const up = [];
		for (let n = root.parentElement; n && n !== domScreen; n = n.parentElement) up.push(n);
		return up;
	}))].map((el) => ({ el, transform: el.style.transform, translate: el.style.translate }));
	movers.forEach(({ el }) => Object.assign(el.style, { transform: 'none', translate: 'none' }));

	// Banded: the title alone, centred; the logo comes in after the zoom (_mobile.scss)
	// "My solution / is simple." (.intro-solution) in place of the title's lines, unless it's hidden
	const solution = domScreen.querySelector('.intro-solution');
	const solutionShown = solution && getComputedStyle(solution).display !== 'none';
	const skip = [SCREEN_PAINT_SKIP, isBanded(band) && '#brand-mark', solutionShown && '.intro-title__line'].filter(Boolean).join(', ');
	const els = roots.flatMap((root) => [root, ...root.querySelectorAll('*')]).filter((el) => !el.closest(skip));
	const transformed = els
		.map((el) => ({ el, cs: getComputedStyle(el) }))
		.filter(({ cs }) => cs.transform && cs.transform !== 'none')
		.map(({ el, cs }) => ({ el, matrix: el.matches(SCREEN_PAINT_AT_REST) ? new DOMMatrix() : new DOMMatrix(cs.transform), origin: cs.transformOrigin.split(' ').map(parseFloat), inline: el.style.transform }));
	transformed.forEach(({ el }) => (el.style.transform = 'none'));

	const box = domScreen.getBoundingClientRect();
	const left = box.left, top = box.top + band.top;
	const local = (r) => ({ x: r.left - left, y: r.top - top, w: r.width, h: r.height });
	transformed.forEach((t) => (t.rect = local(t.el.getBoundingClientRect())));
	const transformOf = (el) => transformed.find((t) => t.el === el || t.el.contains(el));

	// Measured first, drawn after, so nothing is laid out again between reads
	const ops = [];
	for (const el of els) {
		if (!painted(el)) continue;
		const cs = getComputedStyle(el);
		const r = local(el.getBoundingClientRect());
		const t = transformOf(el);
		const alpha = opacityWithin(el);
		const fill = !isTransparent(cs.backgroundColor);
		const border = parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none' && !isTransparent(cs.borderTopColor);
		if (fill || border) ops.push({ kind: 'box', r, cs, t, alpha, fill, border, bw: parseFloat(cs.borderTopWidth) });
		if (el.tagName === 'IMG' && el.complete && el.naturalWidth) ops.push({ kind: 'img', r, el, t, alpha });
		for (const node of el.childNodes) {
			if (node.nodeType !== Node.TEXT_NODE || !node.data.trim()) continue;
			const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
			// One character at a time, from its own laid-out box, so letter-spacing, kerning and line breaks are the
			// browser's, not the canvas's
			const range = document.createRange();
			for (let i = 0; i < node.data.length; i++) {
				const ch = node.data[i];
				if (!ch.trim()) continue;
				range.setStart(node, i);
				range.setEnd(node, i + 1);
				const cr = range.getClientRects()[0];
				if (cr) ops.push({ kind: 'char', r: local(cr), ch, font, color: cs.color, t, alpha });
			}
		}
	}

	transformed.forEach(({ el, inline }) => (el.style.transform = inline));
	movers.forEach(({ el, transform, translate }) => Object.assign(el.style, { transform, translate }));
	domScreen.style.visibility = saved.visibility;
	domScreen.style.transform = saved.transform;
	domScreen.style.clipPath = saved.clipPath;
	domScreen.style.setProperty('--screen-band-top', saved.bandTop);

	ctx.save();
	ctx.beginPath();
	ctx.rect(0, 0, band.W, band.h);
	ctx.clip();
	for (const op of ops) {
		ctx.save();
		ctx.globalAlpha = op.alpha;
		if (op.t) {
			const { rect, origin: [ox, oy], matrix: m } = op.t;
			ctx.translate(rect.x + ox, rect.y + oy);
			ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
			ctx.translate(-(rect.x + ox), -(rect.y + oy));
		}
		const { x, y, w, h } = op.r;
		if (op.kind === 'box') {
			if (op.fill) {
				boxPath(ctx, x, y, w, h, op.cs);
				ctx.fillStyle = op.cs.backgroundColor;
				ctx.fill();
			}
			if (op.border) {
				boxPath(ctx, x + op.bw / 2, y + op.bw / 2, w - op.bw, h - op.bw, op.cs);
				ctx.lineWidth = op.bw;
				ctx.strokeStyle = op.cs.borderTopColor;
				ctx.stroke();
			}
		} else if (op.kind === 'img') {
			ctx.drawImage(op.el, x, y, w, h);
		} else {
			ctx.font = op.font;
			ctx.fillStyle = op.color;
			ctx.textBaseline = 'alphabetic';
			// A text box is the font's ascent over its descent, so the baseline sits the ascent down from its top
			const ascent = ctx.measureText(op.ch).fontBoundingBoxAscent;
			ctx.fillText(op.ch, x, y + ascent);
		}
		ctx.restore();
	}
	ctx.restore();
}

// Redraws the screen texture at the current band size. Called once the model, fonts and images are in, and on resize.
function updateScreenTexture() {
	if (!screenOverlay || !domScreen) return;
	const band = screenBand();
	const [fw, fh] = screenFit(band.W / band.h); // the band's share of the model's screen
	const k = Math.min(window.devicePixelRatio || 1, 2);
	const width = Math.min(MAX_TEXTURE_PX, Math.round((band.W / fw) * k));
	const height = Math.round((width * SCREEN.height) / SCREEN.width);
	const { canvas, mesh, color } = screenOverlay;
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext('2d');
	ctx.fillStyle = color;
	ctx.fillRect(0, 0, width, height);
	const s = (fw * width) / band.W;
	ctx.setTransform(s, 0, 0, s, ((1 - fw) * width) / 2, ((1 - fh) * height) / 2);
	paintScreen(ctx, band);
	ctx.setTransform(1, 0, 0, 1, 0, 0);

	// A new texture each time: a texture's size is fixed once it's on the GPU
	const texture = new THREE.CanvasTexture(canvas);
	texture.colorSpace = THREE.SRGBColorSpace;
	texture.minFilter = THREE.LinearFilter;
	texture.generateMipmaps = false;
	texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
	mesh.material.map?.dispose();
	mesh.material.map = texture;
	mesh.material.needsUpdate = true;
	mesh.visible = spinProgress < 1;
	loop?.start();
}

// Once fonts and the header and title's images are ready: everything paintScreen measures.
function whenScreenReady() {
	const images = [...domScreen.querySelectorAll(`${SCREEN_PAINT_ROOTS.split(', ').map((s) => s + ' img').join(', ')}`)];
	return Promise.all([document.fonts.ready, ...images.map((img) => img.decode().catch(() => {}))]);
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
	if (lidNode && domScreen) addScreenOverlay(screenColor || '#000');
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

// Phones and tablets (_mobile.scss $mobile-max): the closed laptop is sized and placed onto the hero's
// .hero__laptop-slot instead (Figma 1983:10877: 210 × 160 over the scroll cue), so it never overlaps the text
// whatever the phone. The slot gives up height first on short phones (_mobile.scss), and the laptop with it.
const REST_SCALE = SPIN.scale[0];
const MOBILE_MAX = 1023.98;

// .hero__laptop-slot in NDC (top, bottom, and its width as NDC spans), or null on desktop (where it isn't shown)
function restSlot() {
	if (window.innerWidth > MOBILE_MAX) return null;
	const stage = document.querySelector('#hero .hero'); // the canvas fills it from its top; never transformed
	const slot = stage?.querySelector('.hero__laptop-slot');
	const r = slot?.getBoundingClientRect();
	if (!r || !r.height) return null;
	// Not the canvas's own rect: that includes the --laptop-zoom transform once scrolled into the zoom
	const stageTop = stage.getBoundingClientRect().top, height = canvasEl.clientHeight;
	const toNdcY = (y) => 1 - (y - stageTop) / height * 2;
	return { top: toNdcY(r.top), bottom: toNdcY(r.bottom), width: r.width / canvasEl.clientWidth * 2 };
}

// Phones: how far the resting laptop's image is moved up into restSlot(), in NDC y. A lens shift (off-axis
// projection), not a move of the model: raising the model itself puts it above the camera's eye line, and with
// the wide portrait fov you then see it from underneath, with the base hiding the bottom of the lid (and #screen,
// which can't be hidden, poking out below it). Faded out through the spin as SPIN.y[0] is (applyPose).
let restLensY = 0;
function setLens(y) {
	const e = camera.projectionMatrix.elements;
	if (e[9] === -y) return;
	e[9] = -y; // shifts every projected point by +y in NDC, whatever its depth
	camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

// Rewrites SPIN.x[0]/y[0] so the closed laptop's on-screen silhouette sits REST_SHIFT/REST_DROP from the viewport's
// middle. On mobile SPIN.scale[0] too, so it fills restSlot(), and restLensY lifts that image into the slot.
// Re-solved on every real resize.
function centreRestPose() {
	const p = new THREE.Vector3(), target = new THREE.Vector3();
	const slot = restSlot();
	SPIN.scale[0] = REST_SCALE;
	restLensY = 0; // measured and placed unshifted: the same viewing angle as desktop
	for (let i = 0; i < 4; i++) {
		let s = restSilhouette();
		if (!s) return;
		if (slot) { // NDC spans 2 across the viewport
			const fit = Math.min(slot.width / (s.maxX - s.minX), (slot.top - slot.bottom) / (s.maxY - s.minY));
			SPIN.scale[0] *= fit;
			s = restSilhouette();
		}
		// Shift by the world-space gap between the silhouette's centre and its target, at the laptop's depth.
		// NDC spans 2 across the viewport, so an offset of r viewports is 2r in NDC.
		// Phones: centred here, then lens-shifted onto the slot (below)
		target.set((slot ? 0 : REST_SHIFT) * 2, slot ? 0 : restRaiseNdc(), s.depth).unproject(camera);
		p.set((s.minX + s.maxX) / 2, (s.minY + s.maxY) / 2, s.depth).unproject(camera);
		SPIN.x[0] += target.x - p.x;
		SPIN.y[0] += target.y - p.y;
	}
	if (slot) {
		const s = restSilhouette();
		if (s) restLensY = (slot.top + slot.bottom) / 2 - (s.minY + s.maxY) / 2;
	}
	restRect = restSilhouette(); // with the lens, as drawn
	placeShadow();
}

// Hands the resting silhouette to CSS (.laptop-shadow sits under it on mobile), in px from the canvas's top-left.
function placeShadow() {
	if (!laptopEl || !restRect) return;
	const { clientWidth: width, clientHeight: height } = canvasEl; // untransformed, unlike its rect
	laptopEl.style.setProperty('--laptop-rest-bottom', (1 - restRect.minY) / 2 * height + 'px');
	laptopEl.style.setProperty('--laptop-rest-width', (restRect.maxX - restRect.minX) / 2 * width + 'px');
}

// The closed, still laptop's on-screen bounds in NDC, and its mean depth.
function restSilhouette() {
	const p = new THREE.Vector3();
	applyPose(0);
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
	return n ? { minX, maxX, minY, maxY, depth: sumZ / n } : null;
}

// Over the resting silhouette, at rest. Uses the resting bounds (not the lifted pose) so it can't flicker.
function hoverTarget() {
	if (!pointerNdc || !restRect || spinProgress > 0) return 0;
	const [x, y] = pointerNdc;
	return x > restRect.minX - HOVER_PAD && x < restRect.maxX + HOVER_PAD &&
		y > restRect.minY - HOVER_PAD && y < restRect.maxY + HOVER_PAD ? 1 : 0;
}

// The cursor's offset from the resting laptop's centre in NDC, faded to nothing reach past its edges. At rest only
function magnetTarget() {
	if (!pointerNdc || !restRect || spinProgress > 0) return [0, 0];
	const cx = (restRect.minX + restRect.maxX) / 2, cy = (restRect.minY + restRect.maxY) / 2;
	const dx = pointerNdc[0] - cx, dy = pointerNdc[1] - cy;
	const out = Math.hypot(
		Math.max(0, Math.abs(dx) - (restRect.maxX - restRect.minX) / 2),
		Math.max(0, Math.abs(dy) - (restRect.maxY - restRect.minY) / 2));
	const f = Math.max(0, 1 - out / MAGNET.reach), k = f * f * (3 - 2 * f);
	return [dx * k, dy * k];
}

const magnetSettling = () => {
	const [tx, ty] = magnetTarget();
	return Math.abs(tx - magnet[0]) > 0.0005 || Math.abs(ty - magnet[1]) > 0.0005;
};

// Leans the posed laptop towards the cursor by magnet, scaled by rest (the scroll fade)
const magnetFrom = new THREE.Vector3(), magnetTo = new THREE.Vector3();
function applyMagnet(rest) {
	const [mx, my] = magnet;
	let shadowX = 0;
	if (restRect && (mx || my) && rest) {
		const cx = (restRect.minX + restRect.maxX) / 2, cy = (restRect.minY + restRect.maxY) / 2;
		magnetFrom.set(cx, cy, restRect.depth).unproject(camera);
		magnetTo.set(cx + mx * MAGNET.pull, cy + my * MAGNET.pull, restRect.depth).unproject(camera);
		laptop.position.x += (magnetTo.x - magnetFrom.x) * rest;
		laptop.position.y += (magnetTo.y - magnetFrom.y) * rest;
		laptop.rotation.y += mx * MAGNET.turn * rest;
		laptop.rotation.x -= my * MAGNET.tip * rest;
		shadowX = mx * MAGNET.pull * rest / 2 * canvasEl.clientWidth; // NDC spans 2 across it
	}
	if (laptopEl && Math.abs(shadowX - magnetShadowX) > 0.1) {
		magnetShadowX = shadowX;
		laptopEl.style.setProperty('--laptop-magnet-x', shadowX.toFixed(1) + 'px');
	}
}

// ─── Render ─────────────────────────────────────────────────────────────
function updateLaptopTransform() {
	if (!openNdc && lidNode) openNdc = measureOpen();
	const now = performance.now();
	const dt = Math.min(now - (lastPoseTime || now), 100); // capped, so a hidden tab doesn't jump the bob
	lastPoseTime = now;
	if (spinProgress === 0) bobClock += dt; // frozen while scrolled
	syncHoverCursor();
	hover += (hoverTarget() - hover) * (1 - (1 - HOVER.ease) ** (dt / (1000 / 60)));
	if (Math.abs(hoverTarget() - hover) < 0.001) hover = hoverTarget();
	const pull = magnetTarget(), m = 1 - (1 - MAGNET.ease) ** (dt / (1000 / 60));
	magnet = magnetSettling() ? magnet.map((v, i) => v + (pull[i] - v) * m) : pull;

	const time = bobClock * FLOAT.speed;
	const bob = Math.sin(time) * FLOAT.amount + Math.sin(time * 0.5) * FLOAT.amount * 0.6;
	const k = Math.min(spinProgress / REST_FADE, 1);
	const rest = 1 - k * k * (3 - 2 * k); // smoothstep out over the first REST_FADE of the spin
	const h = hover * hover * (3 - 2 * hover);
	applyPose(spinProgress, (bob + HOVER.lift * h) * rest, HOVER.lid * h * rest);
	applyMagnet(rest);
	poseDomScreen();
}

// The open screen's corners in NDC, with SPIN's open values set for this viewport. Banded, the screen is
// PHONE_POSE.endWidth of the viewport wide (NDC spans 2 across it). Otherwise it fills the window: its bounds
// cover the viewport, centred, so #screen takes over at full size, untransformed. A few passes, for the perspective.
function measureOpen() {
	SPIN.scale[1] = OPEN_SCALE;
	SPIN.x[1] = OPEN_X;
	SPIN.y[1] = OPEN_Y;
	applyPose(1);
	let ndc = projectScreenNDC();
	if (domScreen && !isBanded(screenBand())) {
		const p = new THREE.Vector3(), target = new THREE.Vector3();
		for (let i = 0; i < 8; i++) {
			const xs = ndc.map(([x]) => x), ys = ndc.map(([, y]) => y);
			const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
			// NDC spans 2 each way. The tighter of the two is the one that must reach the edges
			SPIN.scale[1] *= 2 / Math.min(x1 - x0, y1 - y0);
			// Centre it, at the screen's own depth
			corner.set(0, 0, 0);
			screenCorners.forEach((c) => corner.add(c));
			lidNode.localToWorld(corner.multiplyScalar(1 / 4)).project(camera);
			target.set(0, 0, corner.z).unproject(camera);
			p.set((x0 + x1) / 2, (y0 + y1) / 2, corner.z).unproject(camera);
			SPIN.x[1] += target.x - p.x;
			SPIN.y[1] += target.y - p.y;
			applyPose(1);
			ndc = projectScreenNDC();
		}
	}
	if (domScreen && isBanded(screenBand())) {
		for (let i = 0; i < 3; i++) {
			const xs = ndc.map(([x]) => x);
			SPIN.scale[1] *= PHONE_POSE.endWidth * 2 / (Math.max(...xs) - Math.min(...xs));
			applyPose(1);
			ndc = projectScreenNDC();
		}
	}
	return ndc;
}

// lift and lidExtra are the idle extras (bob, hover). Measurements pass none, so they're never baked in.
function applyPose(progress, lift = 0, lidExtra = 0) {
	const t = easeInOutCubic(progress);

	laptop.rotation.y = lerp(SPIN.rotationY, t);
	laptop.rotation.x = lerp(SPIN.rotationX, t);
	laptop.scale.setScalar(baseScale * lerp(SPIN.scale, easeInExpo(progress)));
	laptop.position.x = lerp(SPIN.x, t);
	setLidAngle(lerp(SPIN.lidAngle, t) + lidExtra);
	if (backLight) backLight.intensity = lerp(SPIN.backLight, t);
	laptop.position.y = lerp(SPIN.y, easeInExpo(progress)) + lift;
	setLens(restLensY * (1 - easeInExpo(progress)));
}

const hoverSettling = () => hover !== hoverTarget();

// The canvas takes no pointer events, so the pointer cursor is set page-wide while over the laptop (_3d-laptop.scss).
function syncHoverCursor() {
	document.documentElement.classList.toggle('laptop-hover', hoverTarget() === 1 && !!clickHandler);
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
	const box = laptopEl.getBoundingClientRect(), ox = box.left + box.width / 2 - sx, oy = box.top - heroUnpinned() + box.height / 2 - sy; // transform-origin
	const band = screenBand();
	const cx = band.W / 2, x = cx - ox - ((x0 + x1) / 2 - ox) * scale;
	// Banded: full width, the screen's top edge at PHONE_POSE.fullTop (the push takes it on up, pushPlan)
	if (isBanded(band)) return { scale, ox, oy, x, y: PHONE_POSE.fullTop * band.W - oy - (y0 - oy) * scale };
	return { scale, ox, oy, x, y: band.H / 2 - oy - ((y0 + y1) / 2 - oy) * scale };
}

// Banded zoom phases, 0–1: the grow to full width (to ZOOM.pushFrom), and the push in after it.
const zoomMove = () => isBanded(screenBand()) ? Math.min(zoomProgress / ZOOM.pushFrom, 1) : zoomProgress;
const zoomPush = () => isBanded(screenBand()) ? Math.max(0, (zoomProgress - ZOOM.pushFrom) / (1 - ZOOM.pushFrom)) : 0;
// The push: a scale by M, geometrically, about the height p that takes the full-width screen (h tall, top at t0) to
// LID_CLEAR above the viewport's top and its bottom to where the intro's cream ends once landed: the viewport's
// bottom less #intro's --intro-gap (scroll-controls.js setIntroGap), so nothing changes height at the hand-off.
// The keyboard stays under it until then
function pushPlan() {
	const { W, H, h } = screenBand();
	const gap = parseFloat(domScreen.parentElement?.style.getPropertyValue('--intro-gap')) || 0;
	const t0 = PHONE_POSE.fullTop * W, M = Math.max(1.01, (H - gap + LID_CLEAR) / h);
	return { t0, h, M, p: (M * t0 + LID_CLEAR) / (M - 1) };
}
const pushGrowth = () => Math.pow(pushPlan().M, zoomPush());
// The model's screen's top and bottom edges through the push, in #screen px
function pushedScreen() {
	const { t0, h, p } = pushPlan(), m = pushGrowth();
	return { top: p + (t0 - p) * m, bottom: p + (t0 + h - p) * m };
}

function applyLaptopZoom() {
	if (!laptopEl) return;
	const p = zoomMove(), { scale, x, y } = zoomEnd ?? { scale: 1, x: 0, y: 0 };
	let S = 1 + (scale - 1) * p, tx = x * p, ty = y * p;
	const m = zoomEnd ? pushGrowth() : 1;
	if (m !== 1) {
		// The push: a further scale about pushPlan's point, centred across, folded into #laptop's
		// translate-then-scale-about-its-centre
		const ax = screenBand().W / 2, ay = pushPlan().p, { ox, oy } = zoomEnd;
		tx = ax + (ox - ax + tx) * m - ox;
		ty = ay + (oy - ay + ty) * m - oy;
		S *= m;
	}
	laptopEl.style.setProperty('--laptop-zoom', S);
	laptopEl.style.setProperty('--laptop-zoom-x', tx + 'px');
	laptopEl.style.setProperty('--laptop-zoom-y', ty + 'px');
}

// The spin's lift (to PHONE_POSE.endTop), on the canvas so #laptop's box, the zoom's origin, doesn't move. px, up < 0.
let spinLift = 0;
let endLift = 0; // the lift at the spin's end, measured with the zoom (poseDomScreen)
function setSpinLift(px) {
	if (px === spinLift) return;
	spinLift = px;
	canvasEl.style.translate = px ? `0 ${px}px` : '';
}
const quadMidY = (quad) => quad.reduce((sum, [, y]) => sum + y, 0) / 4;
// The band's fit on the open screen at the spin's end (as measureZoomFrom), which the lift doesn't change
let endFit = null;
function endFitScale() {
	if (endFit === null) {
		const quad = toScreenPx(openNdc), xs = quad.map(([x]) => x), ys = quad.map(([, y]) => y);
		const { W, h } = screenBand();
		endFit = Math.min((Math.max(...xs) - Math.min(...xs)) / W, (Math.max(...ys) - Math.min(...ys)) / h);
	}
	return endFit;
}
// The lift that puts the screen's centre (at unliftedY without one) on its way to where the spin ends, at spin t
function liftFor(t, unliftedY) {
	const band = screenBand();
	if (!isBanded(band) || !openNdc) return 0;
	const goal = PHONE_POSE.endTop * band.W + endFitScale() * band.h / 2; // the screen's centre at the spin's end
	// Most of it late, as the laptop grows towards the screen: early on, it held the turning laptop up by the logo,
	// well above where it rests. The spin's own drift down is late too (SPIN.y, easeInExpo), so this still covers it
	const e = t * t * t;
	return e * (goal - unliftedY);
}

// The laptop and #screen are each in their own sticky layer (#hero's .sticky-inner, and #screen itself), both
// pinned to the viewport's top all through the spin and zoom. Everything here is measured as they sit there,
// whatever the scroll: the zoom's measurements are kept until the next resize, and a resize can come while
// the page is scrolled well past the hero, where the two layers have scrolled away by different amounts.
// Measured from there, every later zoom would be thrown off (the laptop flying up, #screen dropping down).

// How far #hero's sticky layer, which holds the canvas and #laptop, is from where it's pinned (0 while pinned).
const heroUnpinned = () => canvasEl.closest('.sticky-inner')?.getBoundingClientRect().top ?? 0;

// #screen's untransformed top-left in viewport px, pinned (sticky top: 0).
function screenOrigin() {
	return [domScreen.parentElement.getBoundingClientRect().left, 0];
}

// NDC to px, relative to #screen's untransformed top-left.
function toScreenPx(ndc) {
	const canvas = canvasEl.getBoundingClientRect(); // includes the --laptop-zoom transform
	const [sx, sy] = screenOrigin();
	const top = canvas.top - heroUnpinned();
	return ndc.map(([x, y]) => [canvas.left + (x + 1) / 2 * canvas.width - sx, top + (1 - y) / 2 * canvas.height - sy]);
}

// The part of #screen that's pinned to the model's screen: a band through its middle, full width and in the
// screen's own ratio, so the laptop's screen is filled edge to edge on any viewport. On a viewport wider than the
// screen, that's all of #screen. Centred, so it holds the title (centred in #screen), and so fitting the band
// is fitting #screen about the same centre. The rest is clipped off until the zoom opens it out (poseDomScreen).
function screenBand() {
	const W = domScreen.offsetWidth, H = domScreen.offsetHeight;
	const h = Math.min(H, W * SCREEN.height / SCREEN.width);
	return { W, H, h, top: (H - h) / 2 };
}
const isBanded = (band) => band.top > 0.5;
let heroCopyEls = null;
const heroCopy = () => (heroCopyEls ??= [...document.querySelectorAll('#hero .hero__top, #hero .hero__heading, #hero .hero__scroll, #hero .hero__id')]);

// Banded: how far down to hold the intro (--screen-band-top) for the title's two lines to sit centred in a band
// whose top is bandTop, in #screen px. From layout, so the title's own transforms (the ticker) don't count.
let titleLines = null; // { top, height } at rest, from #screen's top
function titleLinesAtRest() {
	if (!titleLines) {
		const lines = [...domScreen.querySelectorAll('.intro-title__line')];
		const scroller = domScreen.querySelector('.intro-scroll');
		const topOf = (el) => {
			let y = 0;
			for (let n = el; n && n !== scroller && n !== domScreen; n = n.offsetParent) y += n.offsetTop;
			return y;
		};
		if (!lines.length) return { top: 0, height: 0 };
		const top = topOf(lines[0]), last = lines[lines.length - 1];
		titleLines = { top, height: topOf(last) + last.offsetHeight - top };
	}
	return titleLines;
}
function centredTitleTop(bandTop, band) {
	const { top, height } = titleLinesAtRest();
	return bandTop + (band.h - height) / 2 - top;
}
// Where the band's content is held through the spin: the title centred on banded viewports, else the top edge
const spinBandTop = (band) => isBanded(band) ? centredTitleTop(band.top, band) : band.top;
const bandAspect = () => {
	const { W, h } = screenBand();
	return W / h;
};

// Unstretched fit of the band (W×h, band-local) inside quad, centred, as a 2D transform for #screen (transform-origin
// 0 0), with #screen moved up by the band's top so the band is what lands in the quad.
function fitTransform(quad, { W, h, top }) {
	const xs = quad.map(([x]) => x), ys = quad.map(([, y]) => y);
	const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
	const s = Math.min((x1 - x0) / W, (y1 - y0) / h);
	return `matrix(${s}, 0, 0, ${s}, ${(x0 + x1) / 2 - s * W / 2}, ${(y0 + y1) / 2 - s * h / 2 - s * top})`;
}

// The same fit on the open screen, as a scale + origin for the zoom.
function measureZoomFrom(quad) {
	const xs = quad.map(([x]) => x), ys = quad.map(([, y]) => y);
	const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
	const { W, H, h } = screenBand();
	const scale = Math.min((x1 - x0) / W, (y1 - y0) / h); // the band fits; centring #screen centres the band too
	const tx = (x0 + x1) / 2 - scale * W / 2, ty = (y0 + y1) / 2 - scale * H / 2;
	return {
		scale,
		origin: `${tx / (1 - scale)}px ${ty / (1 - scale)}px`,
		matrix: [scale, 0, 0, 0, 0, scale, 0, 0, 0, 0, 1, 0, tx, ty, 0, 1]
	};
}

// Spin: hidden behind the drawing until the screen's flat, then at its unstretched fit. Zoom: scale only.
function poseDomScreen() {
	if (!domScreen || !openNdc) return;
	if (!zoomEnd || !zoomFrom) {
		const p = zoomProgress;
		zoomProgress = 0; // measure against the unzoomed laptop
		applyLaptopZoom();
		endLift = liftFor(1, quadMidY(toScreenPx(openNdc)) - spinLift);
		setSpinLift(endLift); // and lifted as at the spin's end
		const quad = toScreenPx(openNdc); // #screen-relative, which is the viewport once it's stuck
		zoomFrom = measureZoomFrom(quad);
		zoomEnd = measureZoomEnd(quad, zoomFrom.scale);
		zoomProgress = p;
	}
	applyLaptopZoom();
	if (screenOverlay?.mesh.material.map) screenOverlay.mesh.visible = spinProgress < 1; // once it's drawn

	const band = screenBand(), banded = isBanded(band);
	const zooming = zoomProgress > 0 && spinProgress === 1;
	// The zoom was measured with the laptop lifted as at the spin's end. A fast scroll can skip the spin's last
	// frames, leaving the lift short of that, and the laptop's screen below #screen's
	if (zooming) setSpinLift(endLift);
	// The resting see-through (#main at .95, #screen at .96, until the hero hands over) is invisible over the
	// model's cream screen, but greys what the zoom fades in over the dark page
	const opaque = banded && zooming ? '1' : '';
	domScreen.style.opacity = opaque;
	const main = domScreen.closest('main');
	if (main) main.style.opacity = opaque;

	// Banded: through the spin, the band is pinned to the model's screen with the rest clipped off, and the
	// header and intro (fixed and absolute, so on #screen while it's transformed) held down to it by
	// --screen-band-top. Through the zoom, #screen's own top band (where they rest) rides the model's screen up
	// to the top of the viewport; then #screen stays put while the push grows the screen down over it, until
	// the screen's bottom edge (and the keyboard under it) has gone off the bottom.
	if (banded && zooming) {
		const move = zoomMove();
		domScreen.style.visibility = '';
		// No fade on the hero copy (Jason, 2026-12-14): the screen grows up over the nav, and the skill cards' dark
		// band slides up over the rest and the keyboard as the hero lands (_mobile.scss #usps)
		if (move >= 1) {
			// Full size, clipped to the model's screen as it grows; the title rises from the middle of where the screen
			// was when it reached full width to where it rests
			const { top, bottom } = pushedScreen(), push = zoomPush();
			domScreen.style.transform = 'none'; // none, not scale(1): see below
			domScreen.style.setProperty('--screen-band-top', centredTitleTop(pushPlan().t0, band) * (1 - push) + 'px');
			const above = Math.max(0, top), below = Math.max(0, band.H - bottom);
			domScreen.style.clipPath = above > 0.5 || below > 0.5 ? `inset(${above}px 0 ${below}px 0)` : '';
			return;
		}
		domScreen.style.setProperty('--screen-band-top', centredTitleTop(0, band) + 'px');
		// The laptop's zoom (translate, then scale about its box's centre) applied to the band's fit on the screen
		const S = 1 + (zoomEnd.scale - 1) * move, s = zoomFrom.scale;
		const fx = zoomFrom.matrix[12], fy = zoomFrom.matrix[13] + s * band.top; // the band's top-left at spin 1
		const tx = zoomEnd.ox + (fx - zoomEnd.ox) * S + zoomEnd.x * move;
		const ty = zoomEnd.oy + (fy - zoomEnd.oy) * S + zoomEnd.y * move;
		domScreen.style.transformOrigin = '0 0';
		domScreen.style.transform = `matrix(${s * S}, 0, 0, ${s * S}, ${tx}, ${ty})`;
		domScreen.style.clipPath = `inset(0 0 ${band.H - band.h}px 0)`;
		return;
	}
	heroCopy().forEach((el) => (el.style.opacity = '')); // clears any left from before (the fade's gone)

	// Outside the band is clipped off through the spin; the header and intro ride the band's top edge
	const edge = spinProgress === 1 && zoomProgress > 0 ? 0 : band.top;
	domScreen.style.clipPath = edge > 0.5 ? `inset(${edge}px 0)` : '';
	domScreen.style.setProperty('--screen-band-top', edge > 0.5 ? spinBandTop(band) + 'px' : '0px');

	if (zooming) {
		domScreen.style.visibility = '';
		domScreen.style.transformOrigin = zoomFrom.origin;
		// none, not scale(1): any transform makes #screen the containing block for #brand-mark/#dock's position: fixed
		domScreen.style.transform = zoomProgress < 1 ? `scale(${zoomFrom.scale + (1 - zoomFrom.scale) * zoomProgress})` : 'none';
		return;
	}

	domScreen.style.transformOrigin = ''; // back to the SCSS 0 0 for fitTransform
	let quad = toScreenPx(projectScreenNDC());
	const lift = liftFor(spinProgress, quadMidY(quad) - spinLift), dy = lift - spinLift;
	setSpinLift(lift);
	if (dy) quad = quad.map(([x, y]) => [x, y + dy]);
	// The drawing is the screen through the spin. #screen takes over once it's done, at the same flat fit the
	// zoom starts from, so there's nothing to keep in step with the model while it turns
	const flat = spinProgress >= 1;
	domScreen.style.visibility = flat ? '' : 'hidden';
	if (flat) domScreen.style.transform = fitTransform(quad, band);
}

function renderFrame() {
	const now = performance.now();
	const idle = now - lastInputTime >= SCRUB_IDLE_MS && !hoverSettling() && !magnetSettling(); // both ease at full frame rate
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
// 0–1, read by preloader.js. 1 once the model is on screen (or has failed). Pages without the laptop count as loaded.
let modelLoadProgress = 0;
export const getLaptopLoadProgress = () => (document.getElementById('laptop-3d-canvas') ? modelLoadProgress : 1);

function initWebGL(container) {
	scene = new THREE.Scene();
	camera = new THREE.PerspectiveCamera(FIT.fov, window.innerWidth / window.innerHeight, 0.1, 1000);
	camera.position.set(0, 2, 8);
	camera.lookAt(0, 0, 0);

	const isMobile = window.innerWidth < 768;
	// No shadows. MSAA on phones only: their canvas is a quarter of a laptop's pixels, so it's cheap there, and at
	// phone sizes the model's edges otherwise step and crawl as it bobs and spins (reads as shaking). Desktop's
	// larger, 2× canvas doesn't need it, and its frame budget goes to scroll
	renderer = new THREE.WebGLRenderer({ antialias: isMobile, alpha: true, powerPreference: 'high-performance' });
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	canvasEl = renderer.domElement;
	container.appendChild(canvasEl);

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

	// Only shown if the model is genuinely slow: a cached or quick load never flashes it
	const loadingDiv = document.getElementById('laptop-3d-loading');
	const loadingTimer = setTimeout(() => loadingDiv?.classList.add('is-visible'), LOADING_NOTE_DELAY);
	const modelFile = container.dataset.modelsPath + '/macbook-lg-optimized.glb';

	new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(modelFile, (gltf) => {
		prepareModel(gltf);
		if (screenOverlay) whenScreenReady().then(updateScreenTexture);
		// The mobile slot is bounded by the hero heading, which moves once its web fonts land
		document.fonts?.ready.then(() => {
			if (!restSlot()) return;
			centreRestPose();
			updateLaptopTransform();
			if (loop.isVisible()) renderer.render(scene, camera);
		});
		clearTimeout(loadingTimer);
		loadingDiv?.remove();
		updateLaptopTransform();
		renderer.render(scene, camera); // visible before any scroll arrives
		loop.start();
		modelLoadProgress = 1;
	}, (e) => {
		if (e.lengthComputable) modelLoadProgress = Math.min(e.loaded / e.total, 0.99); // 1 waits for the first render
	}, (error) => {
		modelLoadProgress = 1; // don't hold the preloader on a failed model
		console.error('[laptop-3d] Failed to load', modelFile, error);
		clearTimeout(loadingTimer);
		loadingDiv?.remove(); // the preloader's already let go of it. Nothing useful to show
	});
}

export function initLaptop3D() {
	const container = document.getElementById('laptop-3d-canvas');
	if (!container) return;
	domScreen = document.querySelector('#screen');
	if (domScreen) domScreen.style.visibility = 'hidden'; // until the model's there to pin it to
	laptopEl = document.getElementById('laptop');

	initWebGL(container);

	// Sized to 100vh (the sticky stage's height), not innerHeight. On iOS innerHeight changes as the address bar
	// shows and hides mid-scroll, firing resize; 100vh is the large viewport and holds still. A resize that changes
	// neither width nor that height (address bar only) is ignored, so nothing re-measures or jumps mid-scroll.
	const vhProbe = document.createElement('div');
	vhProbe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100vh;visibility:hidden;pointer-events:none';
	document.body.appendChild(vhProbe);
	let lastSize = '';

	// Render buffer fills the stage, no CSS scaling
	function handleResize() {
		const width = window.innerWidth, height = vhProbe.offsetHeight || window.innerHeight;
		if (`${width}x${height}` === lastSize) return;
		lastSize = `${width}x${height}`;
		camera.aspect = width / height;
		camera.fov = fitFov(camera.aspect);
		camera.updateProjectionMatrix();
		renderer.setSize(width, height);
		renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // 2× on phones too: 1× stepped its edges
		if (domScreen) setScreenCorners(bandAspect());
		if (!laptop) return;
		// REST_DROP/SHIFT are shares of the view, so the pose moves with any resize; on mobile it also follows the
		// hero's layout. Cheap enough here: address-bar resizes no longer reach this far.
		centreRestPose();
		zoomEnd = zoomFrom = openNdc = endFit = titleLines = null; // re-measured for the new viewport
		updateScreenTexture(); // the band's size and shape follow the viewport
		updateLaptopTransform(); // re-fits #screen to the new sizes
		if (loop.isVisible()) renderer.render(scene, camera);
	}
	window.addEventListener('resize', handleResize);
	handleResize();

	// Mouse only: touch has no hover. The canvas fills the viewport, so viewport px map straight to NDC.
	window.addEventListener('pointermove', (e) => {
		if (e.pointerType !== 'mouse') return;
		pointerNdc = [e.clientX / window.innerWidth * 2 - 1, 1 - e.clientY / window.innerHeight * 2];
		syncHoverCursor();
		if (hoverSettling() || magnetSettling()) loop.start();
	}, { passive: true });
	document.documentElement.addEventListener('pointerleave', () => {
		pointerNdc = null;
		syncHoverCursor();
		if (hoverSettling() || magnetSettling()) loop.start();
	});
	window.addEventListener('click', (e) => {
		if (e.button !== 0 || e.defaultPrevented || e.target.closest('a, button, input, textarea, select, label')) return;
		// A tap has no hover before it: hit-test where it landed
		if (e.pointerType && e.pointerType !== 'mouse') {
			const r = canvasEl.getBoundingClientRect(); // 100vh tall, not innerHeight, on iOS
			pointerNdc = [(e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2];
			setTimeout(() => { pointerNdc = null; }, 0); // no lingering hover lift after the tap
		}
		if (hoverTarget() !== 1 || !clickHandler) return;
		e.preventDefault();
		clickHandler();
	});
}
