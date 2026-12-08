/**
 * The skill hill: the skill pills in #contact drop and pile up under the form, heaped in the middle, under
 * Matter.js physics.
 * They're released once #contact's top reaches the top of the screen and the hill's floor (where the pile rests) is
 * on screen: the same moment on desktop, where the floor is the section's foot; later on phones, where the hill sits
 * a scroll below the form, so the fall is seen. Dropped one after another onto the same spot in the middle, they
 * heap into a hill; they fall once and stay as a pile.
 * Tapping a pill nudges it. Matter.js loads only as #contact comes near.
 *
 * Reduced motion: no fall. The pile is worked out in one go as #contact comes into view, so it's already
 * there, settled, by the time it scrolls up into sight.
 */

const MATTER_SRC = "https://cdnjs.cloudflare.com/ajax/libs/matter-js/0.20.0/matter.min.js";
const HILL_SPREAD = 0.14; // how far either side of the middle pills drop, as a share of the hill's width
const DROP_EVERY = 70; // ms between one pill and the next, so each lands on the heap before the next arrives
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

	// Fetch Matter.js as #contact comes into view, so it's ready by the release point. With reduced motion, build
	// the settled pile here instead, well before it's on screen
	ScrollTrigger.create({
		trigger: section,
		start: "top bottom",
		once: true,
		onEnter: () => (REDUCED_MOTION.matches ? release() : loadMatter().catch(() => {}))
	});

	// Never later than the page can scroll, in case #contact ever sits too near the foot to reach it
	ScrollTrigger.create({
		start: () => Math.min(
			Math.max(documentTop(section), documentTop(hill) + hill.offsetHeight - window.innerHeight),
			ScrollTrigger.maxScroll(window) - 1
		),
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

	// Every pill, dropped in a new order each visit
	const pills = shuffle(allPills.slice());

	const engine = Engine.create({ enableSleeping: true });
	engine.gravity.y = 1.5;

	// A grippy floor: Matter's default (0.1) wins over the pills' own friction, so they'd skate out flat
	const ground = Bodies.rectangle(0, 0, 1, WALL, { isStatic: true, friction: 1, frictionStatic: 10 });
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

	// Dropped one at a time onto the middle (DROP_EVERY apart), so each lands on the last and the heap builds up into
	// a hill rather than spreading out flat. Each starts just above the screen's top edge (or the section's, if that's
	// lower), out of sight until it falls
	const dropFrom = Math.max(0, -hill.getBoundingClientRect().top);
	const bodies = pills.map((pill, i) => {
		const w = pill.offsetWidth;
		const h = pill.offsetHeight;
		const spread = (Math.random() + Math.random() - 1) * HILL_SPREAD; // centre-weighted
		const body = Bodies.rectangle(
			width() / 2 + spread * width(),
			dropFrom - h,
			w,
			h,
			{
				chamfer: { radius: h / 2 },
				restitution: 0,
				density: 0.005,
				angle: (Math.random() - 0.5) * Math.PI * 0.5, // up to 45° off flat, so they stack rather than topple
				friction: 1,
				frictionStatic: 2,
				frictionAir: 0.06
			}
		);
		body.pill = pill;
		pill._body = body;
		return body;
	});

	// Pills join the world one by one as drop time passes; time only counts while the hill runs
	let dropped = 0;
	let dropTime = 0;
	function dropDue(dt) {
		dropTime += dt;
		while (dropped < bodies.length && dropped * DROP_EVERY <= dropTime) Composite.add(engine.world, bodies[dropped++]);
	}
	const settled = () => dropped === bodies.length && bodies.every((b) => b.isSleeping);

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
		dropDue(dt);
		Engine.update(engine, dt);
		simTime += dt;
		draw();
		stillFrames = dropped === bodies.length && bodies.every((b) => b.isSleeping || b.speed < 0.4) ? stillFrames + 1 : 0;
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
		for (let i = 0; i < 1500 && !settled(); i++) {
			dropDue(1000 / 60);
			Engine.update(engine, 1000 / 60);
		}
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

function shuffle(array) {
	for (let i = array.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[array[i], array[j]] = [array[j], array[i]];
	}
	return array;
}
