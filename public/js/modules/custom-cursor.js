
const FINE_POINTER = "(hover: hover) and (pointer: fine)";
const RING_LERP = 0.35;
const LABEL_TARGETS = "[data-cursor], .gallery-card";
const LINK_TARGETS = "a[href], button, label, summary, select, [role='button'], [role='link'], input[type='submit'], input[type='button']";
const FIELDS = "input:not([type='submit']):not([type='button']):not([type='radio']):not([type='checkbox']), textarea, select";
const COMMENTS_UI = ".cm-ui, .cm-layer, .cm-panel, .cm-pin, .cm-box";
const DEFAULT_LABEL = "View";

export function initCustomCursor() {
	if (!window.matchMedia(FINE_POINTER).matches) return;

	const html = document.documentElement;
	const ring = document.createElement("div");
	ring.className = "cursor-ring";
	const label = document.createElement("span");
	label.className = "cursor-ring__label";
	ring.append(label);
	const dot = document.createElement("div");
	dot.className = "cursor-dot";
	document.body.append(ring, dot);

	const setDot = { x: gsap.quickSetter(dot, "x", "px"), y: gsap.quickSetter(dot, "y", "px") };
	const setRing = { x: gsap.quickSetter(ring, "x", "px"), y: gsap.quickSetter(ring, "y", "px") };

	let mouseX = window.innerWidth / 2, mouseY = window.innerHeight / 2;
	let ringX = mouseX, ringY = mouseY;
	let seen = false;

	let overTarget = null;
	let overLink = false;
	let overComments = false;
	const update = () => {
		const off = overComments || html.classList.contains("commenting");
		const card = !off && !!overTarget;
		const laptop = !off && !card && html.classList.contains("laptop-hover");
		const link = !off && !card && !laptop && overLink;
		const active = card || laptop || link;
		ring.classList.toggle("is-active", active);
		html.classList.toggle("cursor-bubble", active);
		dot.classList.toggle("is-active", link);
		if (active) {
			ring.classList.toggle("is-large", laptop);
			ring.classList.toggle("is-link", link);
			label.textContent = link ? "" : card ? overTarget.dataset.cursor || DEFAULT_LABEL : DEFAULT_LABEL;
		}
	};

	window.addEventListener("mousemove", (e) => {
		mouseX = e.clientX;
		mouseY = e.clientY;
		if (!seen) {
			seen = true;
			ringX = mouseX;
			ringY = mouseY;
			html.classList.add("cursor-visible");
		}
		setDot.x(mouseX);
		setDot.y(mouseY);
		update();
	});

	gsap.ticker.add((time, deltaTime) => {
		const k = 1 - Math.pow(1 - RING_LERP, deltaTime / (1000 / 60));
		ringX += (mouseX - ringX) * k;
		ringY += (mouseY - ringY) * k;
		setRing.x(ringX);
		setRing.y(ringY);
	});

	document.addEventListener("mouseover", (e) => {
		overComments = !!e.target.closest?.(COMMENTS_UI);
		overTarget = e.target.closest?.(LABEL_TARGETS) || null;
		const link = e.target.closest?.(LINK_TARGETS);
		const field = !!e.target.closest?.(FIELDS) || (!!link?.matches("label") && !!link.querySelector(FIELDS));
		overLink = !!link && !field;
		update();
	});

	html.addEventListener("mouseleave", () => html.classList.remove("cursor-visible"));
	html.addEventListener("mouseenter", () => seen && html.classList.add("cursor-visible"));
}
