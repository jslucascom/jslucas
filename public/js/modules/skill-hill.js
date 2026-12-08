/**
 * The skill hill: the skill pills in #contact drop and pile up to the right of the form (under it on phones,
 * where there's no room beside it), under Matter.js physics.
 * They're released once #contact's top rises to RELEASE_AT of the viewport's height from the top of the screen
 * (with the form in view, so they're seen falling behind it), fall once, and stay as a pile. Tapping a pill
 * nudges it. Matter.js loads only as #contact comes near.
 *
 * Reduced motion: the pile is worked out in one go and shown already settled. Phones get as many pills as fit a
 * pile about PILE_HEIGHT tall, so it never buries the form.
 */

const MATTER_SRC = "https://cdnjs.cloudflare.com/ajax/libs/matter-js/0.20.0/matter.min.js";
const RELEASE_AT = 0.4; // #contact's top this far down the screen, as a share of the viewport's height
const PILE_HEIGHT = 170; // px of solid pills per px of width: a loose pile stands about twice this tall
const WALL = 200;
const SETTLE_MS = 10000; // the most a drop (or a nudge) runs for
const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)");

let matterLoading = null;
function loadMatter() {
	if (window.Matter) return Promise.resolve();
	matterLoading ??= new Promise((resolve, reject) => {
		const script = document.createElement("script");
		script.src = MATTER_SRC;
		script.onload = resolve;
		script.onerror = reject;
		document.head.append(script);
	});
	return matterLoading;
}

const documentTop = (el) => el.getBoundingClientRect().top + window.scrollY;

export function initSkillHill() {
	const hill = document.querySelector("[data-skill-hill]");
	if (!hill || typeof ScrollTrigger === "undefined") return;

	const section = hill.closest("section") || hill.parentElement;
	let released = false;

	// Fetch Matter.js as #contact comes into view, so it's ready by the release point
	ScrollTrigger.create({
		trigger: section,
		start: "top bottom",
		once: true,
		onEnter: () => loadMatter().catch(() => {})
	});

	// Never later than the page can scroll, in case #contact ever sits too near the foot to reach it
	ScrollTrigger.create({
		start: () => Math.min(documentTop(section) - window.innerHeight * RELEASE_AT, ScrollTrigger.maxScroll(window) - 1),
		end: "max",
		invalidateOnRefresh: true,
		onEnter: release
	});

	async function release() {
		if (released) return;
		released = true;
		try {
			await loadMatter();
			await document.fonts.ready; // pill sizes depend on the font
		} catch {
			return; // no Matter.js (offline, CDN down): the pile just isn't shown
		}
		startHill(hill, section);
	}
}

function startHill(hill, section) {
	const { Engine, Bodies, Body, Composite, Sleeping } = Matter;

	const allPills = [...hill.querySelectorAll(".skill-hill__pill")];
	const width = () => hill.offsetWidth;
	const height = () => hill.offsetHeight;

	// Every pill where they heap beside the form; under it (phones), as many as fit the area budget, picked at
	// random each visit
	const zone = dropZone(hill, section);
	let budget = zone.left > 0 ? Infinity : width() * PILE_HEIGHT;
	const pills = shuffle(allPills.slice()).filter((pill) => {
		budget -= pill.offsetWidth * pill.offsetHeight;
		return budget >= 0;
	});
	allPills.forEach((pill) => { if (!pills.includes(pill)) pill.hidden = true; });

	const engine = Engine.create({ enableSleeping: true });
	engine.gravity.y = 1.5;

	const ground = Bodies.rectangle(0, 0, 1, WALL, { isStatic: true });
	const leftWall = Bodies.rectangle(0, 0, WALL, 1, { isStatic: true });
	const rightWall = Bodies.rectangle(0, 0, WALL, 1, { isStatic: true });
	Composite.add(engine.world, [ground, leftWall, rightWall]);

	// Statics are resized by swapping vertices; simplest to rebuild them at the new size
	function placeBounds() {
		const w = width();
		const h = height();
		Body.setVertices(ground, Matter.Vertices.fromPath(`0 0 ${w * 3} 0 ${w * 3} ${WALL} 0 ${WALL}`));
		Body.setPosition(ground, { x: w / 2, y: h + WALL / 2 });
		[leftWall, rightWall].forEach((wall) => Body.setVertices(wall, Matter.Vertices.fromPath(`0 0 ${WALL} 0 ${WALL} ${h * 4} 0 ${h * 4}`)));
		Body.setPosition(leftWall, { x: -WALL / 2, y: h / 2 });
		Body.setPosition(rightWall, { x: w + WALL / 2, y: h / 2 });
	}
	placeBounds();

	// Dropped into the space right of the form, thicker in its middle, so they heap there; where there's no room
	// beside it (phones), across the section's width, to pile under it. From just above the screen's top edge (or
	// the section's, if that's lower), so they're seen falling straight away
	const dropFrom = Math.max(0, -hill.getBoundingClientRect().top);
	const bodies = pills.map((pill, i) => {
		const w = pill.offsetWidth;
		const h = pill.offsetHeight;
		const spread = (Math.random() + Math.random() - 1) * 0.9; // -0.9…0.9, centre-weighted
		const half = Math.max(0, (zone.right - zone.left) / 2 - w / 2);
		const body = Bodies.rectangle(
			(zone.left + zone.right) / 2 + spread * half,
			dropFrom - h - i * (h * 0.4), // staggered, so they don't all land at once
			w,
			h,
			{
				chamfer: { radius: h / 2 },
				restitution: 0,
				density: 0.005,
				angle: (Math.random() - 0.5) * Math.PI,
				friction: 0.9,
				frictionStatic: 2,
				frictionAir: 0.06
			}
		);
		body.pill = pill;
		pill._body = body;
		return body;
	});
	Composite.add(engine.world, bodies);

	function draw() {
		for (const body of bodies) {
			const { pill } = body;
			const x = body.position.x - pill.offsetWidth / 2;
			const y = body.position.y - pill.offsetHeight / 2;
			pill.style.transform = `translate(${x}px, ${y}px) rotate(${body.angle}rad)`;
		}
	}

	// Runs while anything's moving and the section is on screen; stops once every pill has settled
	let running = false;
	let onScreen = true;
	let last = 0;
	// A pile can jitter on without ever sleeping, so also stop once every pill has been all but still for a second,
	// or after SETTLE_MS of simulated time (physics time, so a slow device still sees the whole fall)
	let stillFrames = 0;
	let simTime = 0;
	function tick(now) {
		const dt = Math.min(1000 / 30, now - (last || now - 1000 / 60));
		last = now;
		Engine.update(engine, dt);
		simTime += dt;
		draw();
		stillFrames = bodies.every((b) => b.isSleeping || b.speed < 0.4) ? stillFrames + 1 : 0;
		if (onScreen && stillFrames < 60 && simTime < SETTLE_MS) {
			requestAnimationFrame(tick);
		} else {
			running = false;
		}
	}
	function run() {
		if (running || REDUCED_MOTION.matches) return;
		running = true;
		last = 0;
		stillFrames = 0;
		simTime = 0;
		requestAnimationFrame(tick);
	}

	new IntersectionObserver(([entry]) => {
		onScreen = entry.isIntersecting;
		if (onScreen) run();
	}).observe(section);

	if (REDUCED_MOTION.matches) {
		// Settle it off screen, then show the finished pile
		for (let i = 0; i < 900 && !bodies.every((b) => b.isSleeping); i++) Engine.update(engine, 1000 / 60);
		draw();
	} else {
		draw();
		run();
	}
	hill.classList.add("is-live");

	// A tap knocks the pill up and sideways
	hill.addEventListener("pointerdown", (e) => {
		const body = e.target.closest(".skill-hill__pill")?._body;
		if (!body || REDUCED_MOTION.matches) return;
		Sleeping.set(body, false);
		Body.applyForce(body, body.position, { x: (Math.random() - 0.5) * 0.01 * body.mass, y: -0.018 * body.mass });
		run();
	});

	// New size: move the bounds, keep every pill inside them and let the pile settle again
	let lastSize = `${width()}x${height()}`;
	new ResizeObserver(() => {
		const size = `${width()}x${height()}`;
		if (size === lastSize) return;
		lastSize = size;
		placeBounds();
		for (const body of bodies) {
			const x = Math.min(Math.max(body.position.x, 20), width() - 20);
			const y = Math.min(body.position.y, height() - 20);
			Body.setPosition(body, { x, y });
			Sleeping.set(body, false);
		}
		if (REDUCED_MOTION.matches) {
			for (let i = 0; i < 600 && !bodies.every((b) => b.isSleeping); i++) Engine.update(engine, 1000 / 60);
			draw();
		} else {
			run();
		}
	}).observe(hill);
}

// The strip right of the form, if it's at least MIN_ZONE wide, else the whole section
const MIN_ZONE = 240;
function dropZone(hill, section) {
	const box = hill.getBoundingClientRect();
	const form = section.querySelector(".contact")?.getBoundingClientRect();
	const left = form ? form.right - box.left : 0;
	return box.width - left >= MIN_ZONE ? { left, right: box.width } : { left: 0, right: box.width };
}

function shuffle(array) {
	for (let i = array.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[array[i], array[j]] = [array[j], array[i]];
	}
	return array;
}
