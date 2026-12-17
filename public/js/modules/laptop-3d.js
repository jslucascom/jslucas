import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createRenderLoop } from '/js/modules/render-loop.js';

const SPIN = {
	scale: [.92, 5],
	x: [0, 0],
	y: [0, -5],
	rotationY: [Math.PI * -1.24, 0],
	rotationX: [.2, -.42],
	lidAngle: [30, 80],
	backLight: [.3, .3]
};
const LAND_FROM = .8;

const ZOOM = { cover: 1, pushFrom: .6 };
const LID_CLEAR = 6;
const rest = { scale: SPIN.scale[0], x: 0, y: 0 };
const land = { scale: SPIN.scale[1], x: SPIN.x[1], y: SPIN.y[1] };
const SPIN_AS_WRITTEN_FROM = 1512;
const landing = (p) => {
	if (window.innerWidth < SPIN_AS_WRITTEN_FROM) return 1;
	const k = Math.min(Math.max((p - LAND_FROM) / (1 - LAND_FROM), 0), 1);
	return k * k * (3 - 2 * k);
};

const REST_DROP = 64;
const REST_SHIFT = 0;
const restRaiseNdc = () => -2 * (REST_DROP * window.innerWidth / 1512) / window.innerHeight;

const FIT = { fov: 45, aspect: 16 / 10 };

const FLOAT = { amount: 0.1, speed: 0.0005 };
const REST_FADE = 0.15;
const CUE_FADE = 0.2;
const CUE_SCALE = 1.1;

const HOVER = { lift: 0.18, lid: 16.5, ease: 0.12 };
const HOVER_PAD = 0.02;

const MAGNET = { pull: 0.12, reach: 0.6, turn: 0.22, tip: 0.12, ease: 0.1 };

const LOADING_NOTE_DELAY = 2500;

// Once the preloader has gone the lid opens from shut (0°) to its rest angle while the laptop
// scales from `scale` down to its rest size
const LID_INTRO = { closed: 0, ms: 1800, scale: 1.2 };
const easeOutCubic = (t) => 1 - (1 - t) ** 3;

const FLOAT_FRAME_MS = 1000 / 24;
const SCREEN_OVERLAP_MS = 150;
let flatSince = 0;
const SCRUB_IDLE_MS = 200;

const LID_HINGE_AXIS = new THREE.Vector3(-1, 0, 0);

const SCREEN = { width: 1.0433, height: 0.6544, x: 0.0004, y: 0.0104, z: 0.396 };
const CAMERA_COVER = { width: 0.012, x: 0.0112, y: 0.0083, z: 0.7401 };

let screenCorners = [];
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

let scene, camera, renderer, loop;
let laptop = null;
let laptopEl = null;
let canvasEl = null;
let domScreen = null;
let lidNode = null;
let backLight = null;
let baseScale = 1;
let spinProgress = 0;
let zoomProgress = 0;
let zoomEnd = null;
let zoomFrom = null;
let openNdc = null;
let restNdc = null;
let lastInputTime = 0;
let lastRenderTime = 0;
let bobClock = 0;
let lastPoseTime = 0;
let restRect = null;
let pointerNdc = null;
let hover = 0;
let magnet = [0, 0];
let magnetShadowX = 0;
// Intro progress, 0 (shut and raised) until playLaptopIntro(), then animated to 1 (rest)
let intro = 0;
let introStart = null;
let introWanted = false;

const lerp = ([a, b], t) => a + (b - a) * t;

const easeInOutCubic = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const easeInExpo = (t) => (t === 0 ? 0 : 2 ** (10 * t - 10));

const introPlaying = () => intro < 1;

// Called when the preloader goes. Skipped (lid straight to rest) under reduced motion, for a section link, or once scrolled
export function playLaptopIntro({ animate = true } = {}) {
	if (introWanted || !introPlaying()) return;
	const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	if (!animate || reduced || spinProgress > 0) intro = 1;
	else introWanted = true;
	loop?.start();
}

// Lid degrees off its rest angle, and how much bigger than its rest size the laptop still is
const introLid = () => (LID_INTRO.closed - SPIN.lidAngle[0]) * (1 - easeOutCubic(intro));
const introGrow = () => (LID_INTRO.scale - 1) * (1 - easeOutCubic(intro));

export function setLaptopSpinProgress(progress) {
	if (!loop) return;
	if (progress !== spinProgress) lastInputTime = performance.now();
	spinProgress = progress;
	loop.start();
}

let clickHandler = null;
export function onLaptopClick(fn) {
	clickHandler = fn;
}

export function laptopPushFrom() {
	return domScreen && isBanded(screenBand()) ? ZOOM.pushFrom : null;
}

export function laptopSpinFills() {
	return !!domScreen && !isBanded(screenBand());
}

export function setLaptopZoomProgress(progress) {
	if (!loop) return;
	if (progress !== zoomProgress) lastInputTime = performance.now();
	zoomProgress = progress;
	loop.start();
	if (laptop && !loop.isVisible()) updateLaptopTransform();
}

function setLidAngle(degrees) {
	lidNode?.quaternion.setFromAxisAngle(LID_HINGE_AXIS, THREE.MathUtils.degToRad(degrees));
}

// A flat black disc over the webcam on the lid
function cameraCover({ width, x, y, z }, renderOrder) {
	const mesh = new THREE.Mesh(
		new THREE.CircleGeometry(width / 2, 32),
		new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 })
	);
	mesh.position.set(x, y, z);
	mesh.rotation.x = Math.PI / 2;
	mesh.renderOrder = renderOrder;
	return mesh;
}

const SCREEN_PAINT_ROOTS = '.header, .intro-heading';
// .visually-hidden: screen-reader copies (split-text.js adds one per split line). Their 1px clip hides them on the page,
// but the painter draws each character at its laid-out position and ignores the clip, which doubled the text
const SCREEN_PAINT_SKIP = '.intro-title__badge, .intro-title__underline, #header-connect, .visually-hidden';
const SCREEN_PAINT_AT_REST = '[split-text] *';
const MAX_TEXTURE_PX = 4096;
let screenOverlay = null;

function addScreenOverlay(color) {
	const mesh = new THREE.Mesh(
		new THREE.PlaneGeometry(SCREEN.width, SCREEN.height),
		new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: false, side: THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })
	);
	mesh.position.set(SCREEN.x, SCREEN.y - 0.0006, SCREEN.z);
	mesh.rotation.x = Math.PI / 2;
	mesh.renderOrder = 10;
	mesh.visible = false;
	lidNode.add(mesh);
	screenOverlay = { mesh, color, canvas: document.createElement('canvas') };
}

function opacityWithin(el) {
	let o = 1;
	for (let n = el; n && n !== domScreen; n = n.parentElement) o *= parseFloat(getComputedStyle(n).opacity);
	return o;
}

function painted(el) {
	const cs = getComputedStyle(el);
	if (cs.display === 'none' || cs.visibility === 'hidden') return false;
	if (cs.maskImage && cs.maskImage !== 'none') return false;
	if (cs.webkitMaskImage && cs.webkitMaskImage !== 'none') return false;
	if (/100%/.test(cs.clipPath)) return false;
	return opacityWithin(el) > 0.01;
}

const isTransparent = (colour) => colour === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(colour);

function boxPath(ctx, x, y, w, h, cs) {
	ctx.beginPath();
	const radius = cs.borderTopLeftRadius;
	if (radius.endsWith('%') && parseFloat(radius) >= 50) {
		ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
	} else {
		ctx.roundRect(x, y, w, h, Math.min(parseFloat(radius) || 0, w / 2, h / 2));
	}
}

function paintScreen(ctx, band) {
	const roots = [...domScreen.querySelectorAll(SCREEN_PAINT_ROOTS)];
	const saved = {
		visibility: domScreen.style.visibility,
		transform: domScreen.style.transform,
		clipPath: domScreen.style.clipPath,
		bandTop: domScreen.style.getPropertyValue('--screen-band-top')
	};
	domScreen.style.visibility = 'visible';
	domScreen.style.transform = 'matrix(1, 0, 0, 1, 0, 0)';
	domScreen.style.clipPath = 'none';
	domScreen.style.setProperty('--screen-band-top', spinBandTop(band) + 'px');
	const movers = [...new Set(roots.flatMap((root) => {
		const up = [];
		for (let n = root.parentElement; n && n !== domScreen; n = n.parentElement) up.push(n);
		return up;
	}))].map((el) => ({ el, transform: el.style.transform, translate: el.style.translate }));
	movers.forEach(({ el }) => Object.assign(el.style, { transform: 'none', translate: 'none' }));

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
			const ascent = ctx.measureText(op.ch).fontBoundingBoxAscent;
			ctx.fillText(op.ch, x, y + ascent);
		}
		ctx.restore();
	}
	ctx.restore();
}

function updateScreenTexture() {
	if (!screenOverlay || !domScreen) return;
	const band = screenBand();
	const [fw, fh] = screenFit(band.W / band.h);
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
		lidNode.add(cameraCover(CAMERA_COVER, 11));
	} else {
		console.warn('[laptop-3d] "Bevels_2" lid node missing, lid angle has no effect');
	}

	const screenColor = domScreen && getComputedStyle(domScreen).getPropertyValue('--screen-color').trim();
	const screenMaterial = new THREE.MeshBasicMaterial({ color: screenColor || 0x000000, toneMapped: false });
	if (lidNode && domScreen) addScreenOverlay(screenColor || '#000');
	const interiorDarkMeshes = ['Object_18', 'Object_19', 'Object_20', 'Object_29'];

	laptop.traverse((child) => {
		if (!child.isMesh) return;
		if (child.material?.name === 'Material.002') child.material = screenMaterial;
		if (child.name === 'Object_4') {
			child.material = child.material.clone();
			Object.assign(child.material, { polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 });
		}
		if (interiorDarkMeshes.includes(child.name)) {
			child.material = child.material.clone();
			child.material.color.multiplyScalar(0.8);
		}
	});
	collectBodyMaterials(screenMaterial);

	const box = new THREE.Box3().setFromObject(laptop);
	const size = box.getSize(new THREE.Vector3());
	baseScale = 3 / Math.max(size.x, size.y, size.z);
	laptop.position.z = -box.getCenter(new THREE.Vector3()).z * baseScale * rest.scale;

	scene.add(laptop);
	warmBodyFade();
	centreRestPose();
}

// Fading the body switches its materials to transparent, which needs new shader
// programs. Built mid-handover they stalled the 3D layer for a frame (a visible flash
// on phones), so build them now: three keeps both versions on each material.
function warmBodyFade() {
	if (!renderer || !bodyMaterials.length) return;
	setBodyFade(0.5);
	renderer.compile(scene, camera);
	setBodyFade(1);
}

// Everything but the screen fades out over the end of the zoom, so the laptop melts
// away around the page rather than vanishing when the hero is hidden.
let bodyMaterials = [];
let bodyFade = 1;
function collectBodyMaterials(screenMaterial) {
	const found = new Set();
	laptop.traverse((child) => {
		if (!child.isMesh || child === screenOverlay?.mesh) return;
		[].concat(child.material).forEach((m) => m && m !== screenMaterial && found.add(m));
	});
	bodyMaterials = [...found].map((m) => ({ m, opacity: m.opacity, transparent: m.transparent }));
}
function setBodyFade(o) {
	if (o === bodyFade) return;
	const toggled = (o < 1) !== (bodyFade < 1);
	bodyFade = o;
	laptopEl?.style.setProperty('--laptop-body-fade', o);
	bodyMaterials.forEach(({ m, opacity, transparent }) => {
		m.opacity = opacity * o;
		m.transparent = transparent || o < 1;
		if (toggled) m.needsUpdate = true;
	});
}
const smooth = (k) => k * k * (3 - 2 * k);

const MOBILE_MAX = 1023.98;

function restSlot() {
	if (window.innerWidth > MOBILE_MAX) return null;
	const stage = document.querySelector('#hero .hero');
	const slot = stage?.querySelector('.hero__laptop-slot');
	const r = slot?.getBoundingClientRect();
	if (!r || !r.height) return null;
	const stageTop = stage.getBoundingClientRect().top, height = canvasEl.clientHeight;
	const toNdcY = (y) => 1 - (y - stageTop) / height * 2;
	return { top: toNdcY(r.top), bottom: toNdcY(r.bottom), width: r.width / canvasEl.clientWidth * 2 };
}

let restLensY = 0;
function setLens(y) {
	const e = camera.projectionMatrix.elements;
	if (e[9] === -y) return;
	e[9] = -y;
	camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

function centreRestPose() {
	unlifted(centreRestPoseUnlifted);
}

function centreRestPoseUnlifted() {
	const p = new THREE.Vector3(), target = new THREE.Vector3();
	const slot = restSlot();
	rest.scale = SPIN.scale[0];
	rest.x = rest.y = 0;
	restLensY = 0;
	for (let i = 0; i < 4; i++) {
		let s = restSilhouette();
		if (!s) return;
		if (slot) {
			const fit = Math.min(slot.width / (s.maxX - s.minX), (slot.top - slot.bottom) / (s.maxY - s.minY));
			rest.scale *= fit;
			s = restSilhouette();
		}
		target.set((slot ? 0 : REST_SHIFT) * 2, slot ? 0 : restRaiseNdc(), s.depth).unproject(camera);
		p.set((s.minX + s.maxX) / 2, (s.minY + s.maxY) / 2, s.depth).unproject(camera);
		rest.x += target.x - p.x;
		rest.y += target.y - p.y;
	}
	if (slot) {
		const s = restSilhouette();
		if (s) restLensY = (slot.top + slot.bottom) / 2 - (s.minY + s.maxY) / 2;
	}
	rest.x += SPIN.x[0];
	rest.y += SPIN.y[0];
	restRect = restSilhouette();
	placeShadow();
}

function placeShadow() {
	if (!laptopEl || !restRect) return;
	const { clientWidth: width, clientHeight: height } = canvasEl;
	laptopEl.style.setProperty('--laptop-rest-bottom', (1 - restRect.minY) / 2 * height + 'px');
	laptopEl.style.setProperty('--laptop-rest-width', (restRect.maxX - restRect.minX) / 2 * width + 'px');
}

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

function hoverTarget() {
	if (!pointerNdc || !restRect || spinProgress > 0) return 0;
	const [x, y] = pointerNdc;
	return x > restRect.minX - HOVER_PAD && x < restRect.maxX + HOVER_PAD &&
		y > restRect.minY - HOVER_PAD && y < restRect.maxY + HOVER_PAD ? 1 : 0;
}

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
		shadowX = mx * MAGNET.pull * rest / 2 * canvasEl.clientWidth;
	}
	if (laptopEl && Math.abs(shadowX - magnetShadowX) > 0.1) {
		magnetShadowX = shadowX;
		laptopEl.style.setProperty('--laptop-magnet-x', shadowX.toFixed(1) + 'px');
	}
}

function updateLaptopTransform() {
	if (!openNdc && lidNode) openNdc = unlifted(measureOpen);
	const now = performance.now();
	const dt = Math.min(now - (lastPoseTime || now), 100);
	lastPoseTime = now;
	if (spinProgress === 0) bobClock += dt;
	syncHoverCursor();
	hover += (hoverTarget() - hover) * (1 - (1 - HOVER.ease) ** (dt / (1000 / 60)));
	if (Math.abs(hoverTarget() - hover) < 0.001) hover = hoverTarget();
	const pull = magnetTarget(), m = 1 - (1 - MAGNET.ease) ** (dt / (1000 / 60));
	magnet = magnetSettling() ? magnet.map((v, i) => v + (pull[i] - v) * m) : pull;

	const time = bobClock * FLOAT.speed;
	const bob = Math.sin(time) * FLOAT.amount + Math.sin(time * 0.5) * FLOAT.amount * 0.6;
	const k = Math.min(spinProgress / REST_FADE, 1);
	const rest = 1 - k * k * (3 - 2 * k);
	const h = hover * hover * (3 - 2 * hover);
	if (introPlaying() && introWanted) {
		// The clock starts on the first drawn frame, so a model still decoding doesn't eat the opening
		if (introStart === null) introStart = now;
		intro = Math.min((now - introStart) / LID_INTRO.ms, 1);
	}
	// Like the hover, the intro hands over to the spin as the visitor scrolls rather than snapping
	applyPose(spinProgress, (bob + HOVER.lift * h) * rest, (HOVER.lid * h + introLid()) * rest, 1 + introGrow() * rest);
	applyMagnet(rest);
	poseDomScreen();
}

function measureOpen() {
	applyPose(0);
	restNdc = projectScreenNDC();
	land.scale = SPIN.scale[1];
	land.x = SPIN.x[1];
	land.y = SPIN.y[1];
	applyPose(1);
	let ndc = projectScreenNDC();
	if (domScreen) {
		const banded = isBanded(screenBand());
		const p = new THREE.Vector3(), target = new THREE.Vector3();
		for (let i = 0; i < 8; i++) {
			const xs = ndc.map(([x]) => x), ys = ndc.map(([, y]) => y);
			const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
			land.scale *= 2 / (banded ? x1 - x0 : Math.min(x1 - x0, y1 - y0));
			corner.set(0, 0, 0);
			screenCorners.forEach((c) => corner.add(c));
			lidNode.localToWorld(corner.multiplyScalar(1 / 4)).project(camera);
			target.set(0, 0, corner.z).unproject(camera);
			p.set((x0 + x1) / 2, (y0 + y1) / 2, corner.z).unproject(camera);
			land.x += target.x - p.x;
			land.y += target.y - p.y;
			applyPose(1);
			ndc = projectScreenNDC();
		}
	}
	return ndc;
}

// grow: size multiplier for the intro. Measurement poses leave it at 1 so rest/open fits ignore the intro
function applyPose(progress, lift = 0, lidExtra = 0, grow = 1) {
	const t = easeInOutCubic(progress);
	const w = landing(progress);
	const scale = [rest.scale, lerp([SPIN.scale[1], land.scale], w)];
	const x = [rest.x, lerp([SPIN.x[1], land.x], w)];
	const y = [rest.y, lerp([SPIN.y[1], land.y], w)];

	laptop.rotation.y = lerp(SPIN.rotationY, t);
	laptop.rotation.x = lerp(SPIN.rotationX, t);
	laptop.scale.setScalar(baseScale * lerp(scale, easeInExpo(progress)) * grow);
	laptop.position.x = lerp(x, t);
	setLidAngle(lerp(SPIN.lidAngle, t) + lidExtra);
	if (backLight) backLight.intensity = lerp(SPIN.backLight, t);
	laptop.position.y = lerp(y, easeInExpo(progress)) + lift;
	lensBase = restLensY * (1 - easeInExpo(progress));
	setLens(lensBase - liftNdc());
}

const hoverSettling = () => hover !== hoverTarget();

function syncHoverCursor() {
	document.documentElement.classList.toggle('laptop-hover', hoverTarget() === 1 && !!clickHandler);
}

function projectScreenNDC() {
	laptop.updateMatrixWorld(true);
	camera.updateMatrixWorld();
	return screenCorners.map((c) => {
		corner.copy(c);
		lidNode.localToWorld(corner).project(camera);
		return [corner.x, corner.y];
	});
}

function measureZoomEnd(quad, fromScale) {
	const xs = quad.map(([x]) => x), ys = quad.map(([, y]) => y);
	const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
	const scale = ZOOM.cover / fromScale;
	const [sx, sy] = screenOrigin();
	const box = laptopEl.getBoundingClientRect(), ox = box.left + box.width / 2 - sx, oy = box.top - heroUnpinned() + box.height / 2 - sy;
	const band = screenBand();
	const cx = band.W / 2, x = cx - ox - ((x0 + x1) / 2 - ox) * scale;
	if (isBanded(band)) return { scale, ox, oy, x, y: fullTopPx(band) - oy - (y0 - oy) * scale };
	return { scale, ox, oy, x, y: band.H / 2 - oy - ((y0 + y1) / 2 - oy) * scale };
}

const zoomMove = () => isBanded(screenBand()) ? Math.min(zoomProgress / ZOOM.pushFrom, 1) : zoomProgress;
const zoomPush = () => isBanded(screenBand()) ? Math.max(0, (zoomProgress - ZOOM.pushFrom) / (1 - ZOOM.pushFrom)) : 0;
function pushPlan() {
	const band = screenBand(), { H, h } = band;
	const gap = parseFloat(domScreen.parentElement?.style.getPropertyValue('--intro-gap')) || 0;
	const t0 = fullTopPx(band), M = Math.max(1.01, (H - gap + LID_CLEAR) / h);
	return { t0, h, M, p: (M * t0 + LID_CLEAR) / (M - 1) };
}
const pushGrowth = () => Math.pow(pushPlan().M, zoomPush());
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
		const ax = screenBand().W / 2, ay = pushPlan().p, { ox, oy } = zoomEnd;
		tx = ax + (ox - ax + tx) * m - ox;
		ty = ay + (oy - ay + ty) * m - oy;
		S *= m;
	}
	setBodyFade(1 - smooth(isBanded(screenBand()) ? zoomPush() : zoomProgress));
	laptopEl.style.setProperty('--laptop-zoom', S);
	laptopEl.style.setProperty('--laptop-zoom-x', tx + 'px');
	laptopEl.style.setProperty('--laptop-zoom-y', ty + 'px');
}

let spinLift = 0;
let endLift = 0;
let lensBase = 0;
const liftNdc = () => 2 * spinLift / (canvasEl.clientHeight || 1);
function setSpinLift(px) {
	if (px === spinLift) return;
	spinLift = px;
	setLens(lensBase - liftNdc());
}
function unlifted(fn) {
	const was = spinLift;
	spinLift = 0;
	try { return fn(); } finally { spinLift = was; }
}
const quadMidY = (quad) => quad.reduce((sum, [, y]) => sum + y, 0) / 4;
// Where the full-width screen band sits once the zoom has moved it: centred, unless the
// spin ended above the centre, in which case it keeps that height rather than dropping.
let openTop = null;
const fullTopPx = (band) => openTop ?? band.top;
function liftFor(t, unliftedY) {
	const band = screenBand();
	if (!isBanded(band) || !openNdc || !restNdc) return 0;
	// The screen only ever rises (or holds) into the open pose: when it rests above
	// the centre, it opens at that height instead of dropping to the centre.
	const from = quadMidY(toScreenPx(restNdc)), goal = Math.min(quadMidY(toScreenPx(openNdc)), from);
	const k = Math.min(t / REST_FADE, 1), hold = k * k * (3 - 2 * k);
	return hold * (from + (goal - from) * t * t * (3 - 2 * t) - unliftedY);
}

const heroUnpinned = () => canvasEl.closest('.sticky-inner')?.getBoundingClientRect().top ?? 0;

function screenOrigin() {
	return [domScreen.parentElement.getBoundingClientRect().left, 0];
}

function toScreenPx(ndc) {
	const canvas = canvasEl.getBoundingClientRect();
	const [sx, sy] = screenOrigin();
	const top = canvas.top - heroUnpinned();
	return ndc.map(([x, y]) => [canvas.left + (x + 1) / 2 * canvas.width - sx, top + (1 - y) / 2 * canvas.height - sy]);
}

function screenBand() {
	const W = domScreen.offsetWidth, H = domScreen.offsetHeight;
	const h = Math.min(H, W * SCREEN.height / SCREEN.width);
	return { W, H, h, top: (H - h) / 2 };
}
const isBanded = (band) => band.top > 0.5;
let heroFadeEls = null;
const heroFade = () => (heroFadeEls ??= [...document.querySelectorAll('#hero .hero__top, #hero .hero__heading, #hero .hero__bottom')]);

let titleLines = null;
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
const spinBandTop = (band) => isBanded(band) ? centredTitleTop(band.top, band) : band.top;
const bandAspect = () => {
	const { W, h } = screenBand();
	return W / h;
};

function fitTransform(quad, { W, h, top }) {
	const xs = quad.map(([x]) => x), ys = quad.map(([, y]) => y);
	const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
	const s = Math.min((x1 - x0) / W, (y1 - y0) / h);
	return `matrix(${s}, 0, 0, ${s}, ${(x0 + x1) / 2 - s * W / 2}, ${(y0 + y1) / 2 - s * h / 2 - s * top})`;
}

function measureZoomFrom(quad) {
	const xs = quad.map(([x]) => x), ys = quad.map(([, y]) => y);
	const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
	const { W, H, h } = screenBand();
	const scale = Math.min((x1 - x0) / W, (y1 - y0) / h);
	const tx = (x0 + x1) / 2 - scale * W / 2, ty = (y0 + y1) / 2 - scale * H / 2;
	return {
		scale,
		origin: `${tx / (1 - scale)}px ${ty / (1 - scale)}px`,
		matrix: [scale, 0, 0, 0, 0, scale, 0, 0, 0, 0, 1, 0, tx, ty, 0, 1]
	};
}

function poseDomScreen() {
	if (!domScreen || !openNdc) return;
	if (!zoomEnd || !zoomFrom) {
		const p = zoomProgress;
		zoomProgress = 0;
		applyLaptopZoom();
		endLift = liftFor(1, quadMidY(toScreenPx(openNdc)));
		setSpinLift(endLift);
		const quad = toScreenPx(openNdc).map(([x, y]) => [x, y + endLift]);
		const band = screenBand();
		openTop = Math.max(0, Math.min(band.top, quadMidY(quad) - band.h / 2));
		zoomFrom = measureZoomFrom(quad);
		zoomEnd = measureZoomEnd(quad, zoomFrom.scale);
		zoomProgress = p;
	}
	applyLaptopZoom();
	if (spinProgress < 1) flatSince = 0;
	else if (!flatSince) flatSince = performance.now();
	if (screenOverlay?.mesh.material.map) screenOverlay.mesh.visible = (!flatSince || performance.now() - flatSince < SCREEN_OVERLAP_MS) && zoomPush() === 0;

	const band = screenBand(), banded = isBanded(band);
	const fade = spinProgress > 0 ? String(1 - spinProgress) : '';
	heroFade().forEach((el) => (el.style.opacity = fade));
	const scrollCue = document.querySelector('#hero .hero__scroll');
	if (scrollCue) {
		// Desktop: the cue fades with the heading. Phones: the circle fades out and grows
		// 1 → CUE_SCALE over the start of the spin, driven per frame rather than by a CSS
		// transition (which iOS Safari skipped, so the circle just vanished).
		const desktop = window.innerWidth > MOBILE_MAX;
		const k = smooth(Math.min(spinProgress / CUE_FADE, 1));
		scrollCue.style.opacity = desktop ? fade : spinProgress > 0 ? String(1 - k) : '';
		scrollCue.style.scale = !desktop && spinProgress > 0 ? String(1 + (CUE_SCALE - 1) * k) : '';
	}
	const zooming = zoomProgress > 0 && spinProgress === 1;
	if (zooming) setSpinLift(endLift);
	const opaque = banded && zooming ? '1' : '';
	domScreen.style.opacity = opaque;
	const main = domScreen.closest('main');
	if (main) main.style.opacity = opaque;

	if (banded && zooming) {
		const move = zoomMove();
		domScreen.style.visibility = '';
		if (move >= 1) {
			const { top, bottom } = pushedScreen(), push = zoomPush();
			domScreen.style.transform = 'none';
			domScreen.style.setProperty('--screen-band-top', centredTitleTop(pushPlan().t0, band) * (1 - push) + 'px');
			const above = Math.max(0, top), below = Math.max(0, band.H - bottom);
			domScreen.style.clipPath = above > 0.5 || below > 0.5 ? `inset(${above}px 0 ${below}px 0)` : '';
			return;
		}
		domScreen.style.setProperty('--screen-band-top', centredTitleTop(0, band) + 'px');
		const S = 1 + (zoomEnd.scale - 1) * move, s = zoomFrom.scale;
		const fx = zoomFrom.matrix[12], fy = zoomFrom.matrix[13] + s * band.top;
		const tx = zoomEnd.ox + (fx - zoomEnd.ox) * S + zoomEnd.x * move;
		const ty = zoomEnd.oy + (fy - zoomEnd.oy) * S + zoomEnd.y * move;
		domScreen.style.transformOrigin = '0 0';
		domScreen.style.transform = `matrix(${s * S}, 0, 0, ${s * S}, ${tx}, ${ty})`;
		domScreen.style.clipPath = `inset(0 0 ${band.H - band.h}px 0)`;
		return;
	}

	const edge = spinProgress === 1 && zoomProgress > 0 ? 0 : band.top;
	domScreen.style.clipPath = edge > 0.5 ? `inset(${edge}px 0)` : '';
	domScreen.style.setProperty('--screen-band-top', edge > 0.5 ? spinBandTop(band) + 'px' : '0px');

	if (zooming) {
		domScreen.style.visibility = '';
		domScreen.style.transformOrigin = zoomFrom.origin;
		domScreen.style.transform = zoomProgress < 1 ? `scale(${zoomFrom.scale + (1 - zoomFrom.scale) * zoomProgress})` : 'none';
		return;
	}

	domScreen.style.transformOrigin = '';
	let quad = toScreenPx(projectScreenNDC());
	const lift = liftFor(spinProgress, quadMidY(quad) - spinLift), dy = lift - spinLift;
	setSpinLift(lift);
	if (dy) quad = quad.map(([x, y]) => [x, y + dy]);
	const flat = spinProgress >= 1;
	domScreen.style.visibility = flat ? '' : 'hidden';
	if (flat) domScreen.style.transform = fitTransform(quad, band);
}

function renderFrame() {
	const now = performance.now();
	const lidMoving = introWanted && introPlaying();
	const idle = now - lastInputTime >= SCRUB_IDLE_MS && !hoverSettling() && !magnetSettling() && !lidMoving;
	if (idle && now - lastRenderTime < FLOAT_FRAME_MS) return;
	lastRenderTime = now;

	updateLaptopTransform();
	renderer.render(scene, camera);
}

function fitFov(aspect) {
	if (aspect >= FIT.aspect) return FIT.fov;
	const half = THREE.MathUtils.degToRad(FIT.fov / 2);
	return THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(half) * FIT.aspect / aspect));
}

let modelLoadProgress = 0;
export const getLaptopLoadProgress = () => (document.getElementById('laptop-3d-canvas') ? modelLoadProgress : 1);

function initWebGL(container) {
	scene = new THREE.Scene();
	camera = new THREE.PerspectiveCamera(FIT.fov, window.innerWidth / window.innerHeight, 0.1, 1000);
	camera.position.set(0, 2, 8);
	camera.lookAt(0, 0, 0);

	const isMobile = window.innerWidth < 768;
	renderer = new THREE.WebGLRenderer({ antialias: isMobile, alpha: true, powerPreference: 'high-performance' });
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	canvasEl = renderer.domElement;
	container.appendChild(canvasEl);

	scene.add(new THREE.AmbientLight(0xffffff, 1.2));
	addLight(2.2, 5, 10, 7);
	backLight = addLight(SPIN.backLight[0], 0, 5, -10);
	addLight(.8, -5, 5, -5);
	addLight(.1, 0, 10, 2);

	loop = createRenderLoop(container, {
		render: renderFrame,
		shouldRender: () => !!laptop && (performance.now() - lastInputTime < SCRUB_IDLE_MS || spinProgress < 1)
	});

	const loadingDiv = document.getElementById('laptop-3d-loading');
	const loadingTimer = setTimeout(() => loadingDiv?.classList.add('is-visible'), LOADING_NOTE_DELAY);
	const modelFile = container.dataset.modelsPath + '/macbook-lg-optimized.glb';

	new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(modelFile, (gltf) => {
		prepareModel(gltf);
		if (screenOverlay) whenScreenReady().then(updateScreenTexture);
		document.fonts?.ready.then(() => {
			if (!restSlot()) return;
			centreRestPose();
			updateLaptopTransform();
			if (loop.isVisible()) renderer.render(scene, camera);
		});
		clearTimeout(loadingTimer);
		loadingDiv?.remove();
		updateLaptopTransform();
		renderer.render(scene, camera);
		loop.start();
		modelLoadProgress = 1;
		// No preloader on this page to hand over to: open the lid now
		if (!document.getElementById('preloader')) playLaptopIntro();
	}, (e) => {
		if (e.lengthComputable) modelLoadProgress = Math.min(e.loaded / e.total, 0.99);
	}, (error) => {
		modelLoadProgress = 1;
		console.error('[laptop-3d] Failed to load', modelFile, error);
		clearTimeout(loadingTimer);
		loadingDiv?.remove();
	});
}

export function initLaptop3D() {
	const container = document.getElementById('laptop-3d-canvas');
	if (!container) return;
	domScreen = document.querySelector('#screen');
	if (domScreen) domScreen.style.visibility = 'hidden';
	laptopEl = document.getElementById('laptop');

	initWebGL(container);

	const vhProbe = document.createElement('div');
	vhProbe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100vh;visibility:hidden;pointer-events:none';
	document.body.appendChild(vhProbe);
	let lastSize = '';

	function handleResize() {
		const width = window.innerWidth, height = vhProbe.offsetHeight || window.innerHeight;
		if (`${width}x${height}` === lastSize) return;
		lastSize = `${width}x${height}`;
		camera.aspect = width / height;
		camera.fov = fitFov(camera.aspect);
		camera.updateProjectionMatrix();
		renderer.setSize(width, height);
		renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
		if (domScreen) setScreenCorners(bandAspect());
		if (!laptop) return;
		centreRestPose();
		zoomEnd = zoomFrom = openNdc = restNdc = titleLines = null;
		updateScreenTexture();
		updateLaptopTransform();
		if (loop.isVisible()) renderer.render(scene, camera);
	}
	window.addEventListener('resize', handleResize);
	handleResize();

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
		if (e.pointerType && e.pointerType !== 'mouse') {
			const r = canvasEl.getBoundingClientRect();
			pointerNdc = [(e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2];
			setTimeout(() => { pointerNdc = null; }, 0);
		}
		if (hoverTarget() !== 1 || !clickHandler) return;
		e.preventDefault();
		clickHandler();
	});
}
