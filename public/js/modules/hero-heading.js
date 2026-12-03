/**
 * Neumorphic 3D heading, adapted from ilithya's "Neumorphism Typo" (https://www.ilithya.rocks/, 2020).
 * Pre-outlined SVG artwork is extruded flat; a directional light chases the cursor for the sheen.
 */

import * as THREE from 'three';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { createRenderLoop } from '/jslucas/js/modules/render-loop.js';

// Artwork set in the site's own fonts and exported as flat paths, so no live glyph conversion is needed.
const TYPO_SVG_URL = '/jslucas/images/trying-to-grow.svg';
const COLOR_BG = '#EDE9DE';
const COLOR_TYPO = '#A8A094';
const FAR = 10000;
const LIGHT_HOME = { x: -15, y: 0, z: 70 }; // resting light position
const VERTICAL_OFFSET_PX = 24; // px above centre. Artwork is already centred on its own bounds
const FILL_FRACTION = 0.85; // e.g. 0.85 = 85% of viewport width
const LIGHT_EASE = 0.08;
const SETTLE_EPSILON = 0.0005;

export function initHeroHeading() {
	const container = document.querySelector('#hero-heading-canvas');
	if (!container) return;

	const size = () => ({ width: container.clientWidth || window.innerWidth, height: container.clientHeight || window.innerHeight });
	let { width, height } = size();

	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(75, width / height, 0.1, FAR);
	camera.position.z = FAR / 20;
	camera.lookAt(scene.position);

	const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
	renderer.setClearColor(COLOR_BG, 0);
	renderer.setPixelRatio(window.devicePixelRatio);
	renderer.setSize(width, height);
	container.appendChild(renderer.domElement);

	const light = new THREE.DirectionalLight(0xEEEEEE, 1.8);
	light.position.set(LIGHT_HOME.x, LIGHT_HOME.y, LIGHT_HOME.z);
	scene.add(light);
	const lightTarget = { x: LIGHT_HOME.x, y: LIGHT_HOME.y };

	// World units visible at the text plane (z=0), tracking fov and aspect.
	const visibleHeight = () => 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
	const visibleWidth = () => visibleHeight() * camera.aspect;

	const group = new THREE.Group();
	scene.add(group);
	let svgGroup = null;
	let svgWidth = 0;

	// Vertical offset and fill scale, re-run on resize.
	const layout = () => {
		group.position.y = (VERTICAL_OFFSET_PX / height) * visibleHeight();
		if (!svgGroup) return;
		const s = (visibleWidth() * FILL_FRACTION) / svgWidth;
		svgGroup.scale.set(s, -s, s); // SVG y points down. Flip to match y-up
	};
	layout();

	const paint = () => renderer.render(scene, camera);

	const loop = createRenderLoop(container, {
		shouldRender: () => Math.abs(lightTarget.x - light.position.x) > SETTLE_EPSILON || Math.abs(lightTarget.y - light.position.y) > SETTLE_EPSILON,
		render() {
			light.position.x += (lightTarget.x - light.position.x) * LIGHT_EASE;
			light.position.y += (lightTarget.y - light.position.y) * LIGHT_EASE;
			paint();
		}
	});

	new SVGLoader().load(TYPO_SVG_URL, (result) => {
		const material = new THREE.MeshStandardMaterial({ color: COLOR_BG, emissive: COLOR_TYPO, roughness: 0.3, metalness: 1, transparent: true, opacity: 0.8 });
		svgGroup = new THREE.Group();
		for (const path of result.paths) {
			for (const shape of SVGLoader.createShapes(path)) {
				svgGroup.add(new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0, bevelEnabled: false, curveSegments: 12 }), material));
			}
		}

		// Centre by baking the offset into each geometry, so svgGroup's scale/flip leaves it centred
		const box = new THREE.Box3().setFromObject(svgGroup);
		const centre = box.getCenter(new THREE.Vector3());
		svgGroup.children.forEach((mesh) => mesh.geometry.translate(-centre.x, -centre.y, -centre.z));
		svgWidth = box.max.x - box.min.x;

		layout();
		group.add(svgGroup);
		paint(); // loop may already be settled and idle. Force the first frame
		loop.start();
	}, undefined, (err) => console.error('[hero-heading] SVG failed to load', err));

	// Light sits on the mirror reflection of the camera ray, putting the specular peak under the cursor.
	// Outside the canvas it drifts home.
	function aim(cx, cy) {
		const r = container.getBoundingClientRect();
		const inside = cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom;
		if (inside) {
			const nx = ((cx - r.left) / r.width) * 2 - 1;
			const ny = ((cy - r.top) / r.height) * 2 - 1;
			const k = LIGHT_HOME.z / camera.position.z;
			lightTarget.x = nx * (visibleWidth() / 2) * k;
			lightTarget.y = -ny * (visibleHeight() / 2) * k;
		} else {
			lightTarget.x = LIGHT_HOME.x;
			lightTarget.y = LIGHT_HOME.y;
		}
		loop.start();
	}
	document.addEventListener('pointermove', (e) => aim(e.clientX, e.clientY));

	window.addEventListener('resize', () => {
		({ width, height } = size());
		camera.aspect = width / height;
		camera.updateProjectionMatrix();
		renderer.setSize(width, height);
		layout();
		paint(); // reflect the resize even while the loop is idle
	});
}
