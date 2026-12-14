/**
 * The skill hill: the skill pills in #contact drop and pile up under the form, heaped in the middle, under
 * Matter.js physics.
 * They're released once #contact's top reaches the top of the screen. Dropped one after another onto the same spot
 * in the middle, they heap into a hill; they fall once and stay as a pile.
 * Tapping a pill nudges it. Matter.js loads only as #contact comes near.
 *
 * Reduced motion: no fall. The pile is worked out in one go as #contact comes into view, so it's already
 * there, settled, by the time it scrolls up into sight.
 */

const MATTER_SRC = "https://cdnjs.cloudflare.com/ajax/libs/matter-js/0.20.0/matter.min.js";
const HILL_SPREAD = 0.2; // how far either side of the middle pills drop, as a share of the hill's width (was 0.14)
const DROP_EVERY = 70; // ms between one pill and the next, so each lands on the heap before the next arrives
const WALL = 200;
const SETTLE_MS = 10000; // the most a drop (or a nudge) runs for
const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)");

// The mound's outline (skill-hill-mound.svg, 200 × 64, its first, outer path): its top edge, as the two curves either side of its peak,
// [start, control, control, end] each, left foot to the peak and the peak to the right foot. Its base is y 64.
// Copied from the SVG's path: change them with it
const MOUND = { width: 200, base: 64, curves: [
	[[0, 64], [47.4545, 64], [53.6344, 0], [100, 0]],
	[[100, 0], [146.366, 0], [151.564, 64], [200, 64]]
] };
const MOUND_STEPS = 14; // slices per curve: straight-topped, so each is convex, which Matter.js needs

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
	// No hill on phones and tablets (_mobile.scss hides it; Figma's mobile Contact has none). Decided once at load,
	// as split-text.js's PHONE is
	if (window.matchMedia("(max-width: 1023.98px)").matches) return;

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

	// Released once #contact's top reaches the top of the screen. Never later than the page can scroll, in case
	// #contact ever sits too near the foot to reach it
	ScrollTrigger.create({
		start: () => Math.min(documentTop(section), ScrollTrigger.maxScroll(window) - 1),
		end: "max",
		invalidateOnRefresh: true,
		onEnter: release
	});

	// And straight away from any link to Contact (the hero nav, the dock, "Let's connect"). The fall only runs while
	// #contact is on screen, so it plays as the glide brings it in
	document.addEventListener("click", (e) => {
		if (e.target.closest?.('a[href$="#contact"]')) release();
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

	// The mound, where its drawing is (.skill-hill__mound): a row of slices under its top edge, as one body
	const moundImg = hill.querySelector("[data-skill-hill-mound]");
	let mound = null;
	function placeMound() {
		if (mound) Composite.remove(engine.world, mound);
		mound = null;
		const box = moundImg?.getBoundingClientRect();
		if (!box?.width) return;
		const k = box.width / MOUND.width;
		const left = box.left - hill.getBoundingClientRect().left, top = height() - MOUND.base * k; // on the floor
		const at = ([x, y]) => ({ x: left + x * k, y: top + y * k });
		const edge = MOUND.curves.flatMap((c, i) => [...Array(MOUND_STEPS + 1).keys()].slice(i ? 1 : 0).map((n) => at(bezier(c, n / MOUND_STEPS))));
		const floor = height() + 10; // a little into the ground, so nothing slips under a foot
		const parts = edge.slice(1).map((b, i) => {
			const a = edge[i];
			const verts = [a, b, { x: b.x, y: floor }, { x: a.x, y: floor }];
			return Bodies.fromVertices(Matter.Vertices.centre(verts).x, Matter.Vertices.centre(verts).y, [verts]);
		});
		mound = Body.create({ parts, isStatic: true, friction: 1, frictionStatic: 10 });
		Composite.add(engine.world, mound);
	}

	// Statics are resized by swapping vertices; simplest to rebuild them at the new size
	function placeBounds() {
		const w = width();
		const h = height();
		Body.setVertices(ground, Matter.Vertices.fromPath(`0 0 ${w * 3} 0 ${w * 3} ${WALL} 0 ${WALL}`));
		Body.setPosition(ground, { x: w / 2, y: h + WALL / 2 });
		[leftWall, rightWall].forEach((wall) => Body.setVertices(wall, Matter.Vertices.fromPath(`0 0 ${WALL} 0 ${WALL} ${h * 4} 0 ${h * 4}`)));
		Body.setPosition(leftWall, { x: -WALL / 2, y: h / 2 });
		Body.setPosition(rightWall, { x: w + WALL / 2, y: h / 2 });
		placeMound();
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
			// Half its diagonal (and a little) above the edge: tilted up to 45°, a pill's corner reaches further down
			// than half its height, and a long one's peeked out from the top of the screen as it waited to drop
			dropFrom - Math.hypot(w, h) / 2 - 8,
			w,
			h,
			{
				chamfer: { radius: h / 2 },
				restitution: 0,
				density: 0.005,
				angle: (Math.random() - 0.5) * Math.PI * 0.5, // up to 45° off flat, so they stack rather than topple
				friction: 0.4, // a little slip, so the heap slumps into a flatter, wider hill (was 1 and 2)
				frictionStatic: 0.6,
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
			// translate and rotate, not transform: CSS applies those before a hover's scale (_skill-hill.scss), so the
			// pill grows about its own centre. Scaled before a transform, its whole move across the hill grew too
			pill.style.translate = `${x}px ${y}px`;
			pill.style.rotate = `${body.angle}rad`;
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

// A point on a cubic Bézier [p0, p1, p2, p3] at t
function bezier([p0, p1, p2, p3], t) {
	const u = 1 - t;
	return [0, 1].map((i) => u ** 3 * p0[i] + 3 * u * u * t * p1[i] + 3 * u * t * t * p2[i] + t ** 3 * p3[i]);
}

function shuffle(array) {
	for (let i = array.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[array[i], array[j]] = [array[j], array[i]];
	}
	return array;
}
