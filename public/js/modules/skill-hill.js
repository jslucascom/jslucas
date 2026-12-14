
const MATTER_SRC = "https://cdnjs.cloudflare.com/ajax/libs/matter-js/0.20.0/matter.min.js";
const HILL_SPREAD = 0.2;
const DROP_EVERY = 70;
const WALL = 200;
const SETTLE_MS = 6000;
const RELAX_MS = 1500;
const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)");

const MOUND = { width: 200, base: 64, curves: [
	[[0, 64], [47.4545, 64], [53.6344, 0], [100, 0]],
	[[100, 0], [146.366, 0], [151.564, 64], [200, 64]]
] };
const MOUND_STEPS = 14;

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
	if (window.matchMedia("(max-width: 1023.98px)").matches) return;

	const section = hill.closest("section") || hill.parentElement;
	let released = false;

	ScrollTrigger.create({
		trigger: section,
		start: "top bottom",
		once: true,
		onEnter: () => (REDUCED_MOTION.matches ? release() : loadMatter().catch(() => {}))
	});

	ScrollTrigger.create({
		start: () => Math.min(documentTop(section), ScrollTrigger.maxScroll(window) - 1),
		end: "max",
		invalidateOnRefresh: true,
		onEnter: release
	});

	document.addEventListener("click", (e) => {
		if (e.target.closest?.('a[href$="#contact"]')) release();
	});

	async function release() {
		if (released) return;
		released = true;
		try {
			await loadMatter();
			await document.fonts.ready;
		} catch {
			return;
		}
		startHill(hill, section);
	}
}

function startHill(hill, section) {
	const { Engine, Bodies, Body, Composite, Sleeping } = Matter;

	const allPills = [...hill.querySelectorAll(".skill-hill__pill")];
	const width = () => hill.offsetWidth;
	const height = () => hill.offsetHeight;

	const pills = shuffle(allPills.slice());

	const engine = Engine.create({ enableSleeping: true, positionIterations: 20, velocityIterations: 12 });
	const GRAVITY = 1.5;
	engine.gravity.y = GRAVITY;

	const ground = Bodies.rectangle(0, 0, 1, WALL, { isStatic: true, friction: 1, frictionStatic: 10 });
	const leftWall = Bodies.rectangle(0, 0, WALL, 1, { isStatic: true });
	const rightWall = Bodies.rectangle(0, 0, WALL, 1, { isStatic: true });
	Composite.add(engine.world, [ground, leftWall, rightWall]);

	const moundImg = hill.querySelector("[data-skill-hill-mound]");
	let mound = null;
	function placeMound() {
		if (mound) Composite.remove(engine.world, mound);
		mound = null;
		const box = moundImg?.getBoundingClientRect();
		if (!box?.width) return;
		const k = box.width / MOUND.width;
		const left = box.left - hill.getBoundingClientRect().left, top = height() - MOUND.base * k;
		const at = ([x, y]) => ({ x: left + x * k, y: top + y * k });
		const edge = MOUND.curves.flatMap((c, i) => [...Array(MOUND_STEPS + 1).keys()].slice(i ? 1 : 0).map((n) => at(bezier(c, n / MOUND_STEPS))));
		const floor = height() + 10;
		const parts = edge.slice(1).map((b, i) => {
			const a = edge[i];
			const verts = [a, b, { x: b.x, y: floor }, { x: a.x, y: floor }];
			return Bodies.fromVertices(Matter.Vertices.centre(verts).x, Matter.Vertices.centre(verts).y, [verts]);
		});
		mound = Body.create({ parts, isStatic: true, friction: 1, frictionStatic: 10 });
		Composite.add(engine.world, mound);
	}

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

	const dropFrom = Math.max(0, -hill.getBoundingClientRect().top);
	const bodies = pills.map((pill, i) => {
		const w = pill.offsetWidth;
		const h = pill.offsetHeight;
		const spread = (Math.random() + Math.random() - 1) * HILL_SPREAD;
		const body = Bodies.rectangle(
			width() / 2 + spread * width(),
			dropFrom - Math.hypot(w, h) / 2 - 8,
			w,
			h,
			{
				chamfer: { radius: h / 2 },
				restitution: 0,
				density: 0.005,
				angle: (Math.random() - 0.5) * Math.PI * 0.5,
				friction: 0.4,
				frictionStatic: 0.6,
				frictionAir: 0.06
			}
		);
		body.pill = pill;
		pill._body = body;
		return body;
	});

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
			pill.style.translate = `${x}px ${y}px`;
			pill.style.rotate = `${body.angle}rad`;
		}
	}

	let running = false;
	let onScreen = true;
	let last = 0;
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
		const limit = bodies.length * DROP_EVERY + SETTLE_MS;
		if (engine.gravity.y && dropped === bodies.length && (stillFrames >= 20 || simTime > limit - RELAX_MS)) relax();
		if (onScreen && stillFrames < 60 && simTime < limit) {
			requestAnimationFrame(tick);
		} else {
			running = false;
		}
	}
	function relax() {
		engine.gravity.y = 0;
		bodies.forEach((b) => Sleeping.set(b, false));
	}
	function run() {
		if (running || REDUCED_MOTION.matches) return;
		engine.gravity.y = GRAVITY;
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
		for (let i = 0; i < 1500 && !settled(); i++) {
			dropDue(1000 / 60);
			Engine.update(engine, 1000 / 60);
		}
		relax();
		for (let i = 0; i < 120; i++) Engine.update(engine, 1000 / 60);
		draw();
	} else {
		draw();
		run();
	}
	hill.classList.add("is-live");

	hill.addEventListener("pointerdown", (e) => {
		const body = e.target.closest(".skill-hill__pill")?._body;
		if (!body || REDUCED_MOTION.matches) return;
		Sleeping.set(body, false);
		Body.applyForce(body, body.position, { x: (Math.random() - 0.5) * 0.01 * body.mass, y: -0.018 * body.mass });
		run();
	});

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
