/**
 * Custom cursor, after https://codepen.io/LeonLinBuild/pen/raMQYrL. A dot that tracks the pointer
 * tightly and a ring that lerps after it on GSAP's ticker. Over a [data-cursor] element (or a
 * .gallery-card) the ring grows into a bubble showing that label ("View" by default), and a larger one
 * over the 3D laptop (html.laptop-hover, set by laptop-3d.js). Over any other link or control it grows
 * a little. All three carry the glass lens.
 * Styles live in _custom-cursor.scss. Mouse users only. Touch keeps the native cursor.
 */

const FINE_POINTER = "(hover: hover) and (pointer: fine)";
const RING_LERP = 0.35; // share of the gap the ring closes per 60fps frame (scaled to the real frame time)
const LABEL_TARGETS = "[data-cursor], .gallery-card";
const FIELDS = "input:not([type='submit']):not([type='button']):not([type='radio']):not([type='checkbox']), textarea, select";
const LINK_TARGETS = "a[href], button, label, summary, select, [role='button'], [role='link'], input[type='submit'], input[type='button']";
const DEFAULT_LABEL = "View";

export function initCustomCursor() {
	if (!window.matchMedia(FINE_POINTER).matches) return;

	const dot = document.createElement("div");
	dot.className = "cursor-dot";
	const ring = document.createElement("div");
	ring.className = "cursor-ring";
	const label = document.createElement("span");
	label.className = "cursor-ring__label";
	ring.append(label);
	document.body.append(dot, ring);
	document.documentElement.classList.add("has-custom-cursor");

	const setDot = { x: gsap.quickSetter(dot, "x", "px"), y: gsap.quickSetter(dot, "y", "px") }; // no easing: sits under the pointer
	const setRing = { x: gsap.quickSetter(ring, "x", "px"), y: gsap.quickSetter(ring, "y", "px") };

	let mouseX = window.innerWidth / 2, mouseY = window.innerHeight / 2;
	let ringX = mouseX, ringY = mouseY;
	let seen = false; // stay hidden until the first move, so it doesn't sit in the middle of the page

	// Over a card or the laptop: the "View" bubble. Over another link: the small lens.
	let overTarget = null;
	let overField = false; // text fields and their labels never get the lens
	const update = () => {
		const laptop = !overTarget && document.documentElement.classList.contains("laptop-hover");
		const labelled = overTarget?.closest(LABEL_TARGETS);
		const active = !!labelled || laptop;
		ring.classList.toggle("is-active", active);
		ring.classList.toggle("is-large", laptop);
		ring.classList.toggle("is-link", !active && !!overTarget?.closest(LINK_TARGETS) && !overField);
		dot.classList.toggle("is-over-label", active);
		label.textContent = labelled ? labelled.dataset.cursor || DEFAULT_LABEL : laptop ? DEFAULT_LABEL : "";
	};

	window.addEventListener("mousemove", (e) => {
		mouseX = e.clientX;
		mouseY = e.clientY;
		if (!seen) {
			seen = true;
			ringX = mouseX;
			ringY = mouseY;
			gsap.set(dot, { x: mouseX, y: mouseY });
			document.documentElement.classList.add("cursor-visible");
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
		overTarget = e.target.closest?.(`${LABEL_TARGETS}, ${LINK_TARGETS}`) || null;
		overField = !!e.target.closest?.(FIELDS) || !!overTarget?.matches?.("label") && !!overTarget.querySelector(FIELDS);
		update();
	});

	// Hide when the pointer leaves the window, show again on return.
	document.documentElement.addEventListener("mouseleave", () => document.documentElement.classList.remove("cursor-visible"));
	document.documentElement.addEventListener("mouseenter", () => seen && document.documentElement.classList.add("cursor-visible"));
}
