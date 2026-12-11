/**
 * The "View" bubble, after https://codepen.io/LeonLinBuild/pen/raMQYrL. The native cursor stays everywhere
 * else; over a [data-cursor] element (or a .gallery-card) a glass-lens bubble grows from 0 under the pointer,
 * showing that label ("View" by default), and a larger one over the 3D laptop (html.laptop-hover, set by
 * laptop-3d.js). Over any other link or control, a small one with no label and a dot on the pointer inside it
 * (text fields keep the native cursor). None of it in the dev comment mode (integrations/comments) or over its UI. It lerps after the pointer on GSAP's ticker and shrinks back to 0 on the way out.
 * Styles live in _custom-cursor.scss. Mouse users only.
 */

const FINE_POINTER = "(hover: hover) and (pointer: fine)";
const RING_LERP = 0.35; // share of the gap the bubble closes per 60fps frame (scaled to the real frame time)
const LABEL_TARGETS = "[data-cursor], .gallery-card";
const LINK_TARGETS = "a[href], button, label, summary, select, [role='button'], [role='link'], input[type='submit'], input[type='button']";
const FIELDS = "input:not([type='submit']):not([type='button']):not([type='radio']):not([type='checkbox']), textarea, select";
const COMMENTS_UI = ".cm-ui, .cm-layer, .cm-panel, .cm-pin, .cm-box"; // the dev comments plugin keeps its own cursors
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

	const setDot = { x: gsap.quickSetter(dot, "x", "px"), y: gsap.quickSetter(dot, "y", "px") }; // no lerp: sits on the pointer
	const setRing = { x: gsap.quickSetter(ring, "x", "px"), y: gsap.quickSetter(ring, "y", "px") };

	let mouseX = window.innerWidth / 2, mouseY = window.innerHeight / 2;
	let ringX = mouseX, ringY = mouseY;
	let seen = false;

	let overTarget = null; // a card or other [data-cursor] element: the "View" bubble
	let overLink = false; // any other link or control: the small bubble, no label
	let overComments = false;
	const update = () => {
		const off = overComments || html.classList.contains("commenting"); // the comments plugin's native cursors
		const card = !off && !!overTarget;
		const laptop = !off && !card && html.classList.contains("laptop-hover");
		const link = !off && !card && !laptop && overLink;
		const active = card || laptop || link;
		ring.classList.toggle("is-active", active);
		html.classList.toggle("cursor-bubble", active); // hides the native cursor while the bubble is up
		dot.classList.toggle("is-active", link);
		// Size and label only change on the way in, so the bubble shrinks away at the size (and lens) it had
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
		update(); // the laptop's hover state changes with position, not with mouseover
	});

	gsap.ticker.add((time, deltaTime) => {
		const k = 1 - Math.pow(1 - RING_LERP, deltaTime / (1000 / 60));
		ringX += (mouseX - ringX) * k;
		ringY += (mouseY - ringY) * k;
		setRing.x(ringX);
		setRing.y(ringY);
	});

	// Delegated, so cards added or re-shown later (tag filter) need no rebinding.
	document.addEventListener("mouseover", (e) => {
		overComments = !!e.target.closest?.(COMMENTS_UI);
		overTarget = e.target.closest?.(LABEL_TARGETS) || null;
		const link = e.target.closest?.(LINK_TARGETS);
		const field = !!e.target.closest?.(FIELDS) || (!!link?.matches("label") && !!link.querySelector(FIELDS));
		overLink = !!link && !field;
		update();
	});

	// Hide when the pointer leaves the window, show again on return.
	html.addEventListener("mouseleave", () => html.classList.remove("cursor-visible"));
	html.addEventListener("mouseenter", () => seen && html.classList.add("cursor-visible"));
}
