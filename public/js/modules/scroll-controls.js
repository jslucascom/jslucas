/**
 * Every GSAP / ScrollTrigger effect on the site: smooth scroll, sticky scroll stages, the dock, the
 * hero reveal (which also drives the 3D laptop's spin via setLaptopSpinProgress) and the anchor scroll.
 */

import { setLaptopSpinProgress, setLaptopZoomProgress } from "/jslucas/js/modules/laptop-3d.js";
import { initTextSplit, getSplitTween, revealSplitText, hideSplitText } from "/jslucas/js/modules/split-text.js";
import { initMagneticButtons } from "/jslucas/js/modules/magnetic-button.js";

// ─── Smooth scroll ──────────────────────────────────────────────────────
// Lenis eases the real window scroll, so CSS sticky stages still hold. Driven off GSAP's ticker.
let lenis = null;

function initSmoothScroll() {
	if (typeof Lenis === "undefined") return;
	lenis = new Lenis({ duration: 1.2 });
	lenis.on("scroll", ScrollTrigger.update);
	gsap.ticker.add((time) => lenis.raf(time * 1000));
	gsap.ticker.lagSmoothing(0);
}

// ─── Hero active ────────────────────────────────────────────────────────
// body.hero-active is set once the hero reveal completes (initHeroReveal). Things that should react to
// that moment, rather than to their own scroll position, subscribe here and hear each on/off change once.
let heroActive = false;
const heroActiveListeners = [];
const onHeroActiveChange = (fn) => heroActiveListeners.push(fn);

// Mask reveal: wipes el in left to right as body gains .hero-active, back out when it loses it.
// _global.scss holds the hidden state. The inline clip-path is cleared once shown, because any
// clip-path would cut a glass backdrop-filter (#dock's) off from the page behind it.
const MASK_HIDDEN = "inset(-50% 100% -50% -10%)";
const MASK_SHOWN = "inset(-50% -10% -50% -10%)";

function maskRevealOnHeroActive(el) {
	onHeroActiveChange((active) => {
		gsap.fromTo(el,
			{ clipPath: active ? MASK_HIDDEN : MASK_SHOWN },
			{ clipPath: active ? MASK_SHOWN : MASK_HIDDEN, duration: active ? 1 : 0.5, ease: active ? "power3.out" : "power2.out", overwrite: true, clearProps: "clipPath" });
	});
}

function setHeroActive(active) {
	if (active === heroActive) return;
	heroActive = active;
	document.body.classList.toggle("hero-active", active); // #dock/#brand-mark live outside #main, need their own hook
	heroActiveListeners.forEach((fn) => fn(active));
}

// ─── Scroll stages ──────────────────────────────────────────────────────
// CSS does the holding (.sticky-container > .sticky-inner, _section.scss), ScrollTrigger only scrubs
// across the container's excess height. No pin, ever. Effects opt in via data attributes on the container.

const stageScrollDistance = (stage) => stage.offsetHeight - window.innerHeight;

// Scrub-only trigger vars spanning exactly the stage's stuck range.
const stageTrigger = (stage, vars = {}) => ({
	trigger: stage,
	start: "top top",
	end: () => "+=" + stageScrollDistance(stage),
	scrub: true,
	invalidateOnRefresh: true,
	...vars
});

// [data-text-reveal]: scrubs each [chars-scroll-reveal] paragraph in turn, equal back-to-back slices,
// then holds the finished state for the last data-hold-vh (default 15).
const DEFAULT_HOLD_VH = 15;

function initTextRevealStage(stage) {
	const texts = [...stage.querySelectorAll("[chars-scroll-reveal]")];
	if (!texts.length) return;

	const holdVh = parseFloat(stage.dataset.holdVh) || DEFAULT_HOLD_VH;
	// Share of the stuck range spent revealing. Derived, so CSS owns the distance.
	const revealRatio = () => 1 - (window.innerHeight * holdVh / 100) / stageScrollDistance(stage);

	// Animate .about-logo translateY from 30px to -30px over the text reveal.
	const logo = stage.querySelector(".about-logo");
	if (logo) {
		gsap.set(logo, { y: 20 });
		gsap.to(logo, {
			y: -20,
			scrollTrigger: stageTrigger(stage)
		});
	}

	ScrollTrigger.create(stageTrigger(stage, {
		// Tweens looked up fresh each time. SplitText's onSplit can resolve late (font loading)
		onUpdate: (self) => {
			const progress = gsap.utils.clamp(0, 1, self.progress / revealRatio()) * texts.length;
			texts.forEach((el, i) => getSplitTween(el)?.progress(gsap.utils.clamp(0, 1, progress - i)));
		}
	}));
}

// #usp: reveals its lines-skew-up splits as body gains .hero-active, and reverses when it loses it.
function initUspReveal(splitReady) {
	const usp = document.querySelector("#usp");
	if (!usp) return;
	const splits = [...usp.querySelectorAll("[split-text]")];

	// The split tweens only exist once splitting (which waits on fonts) is done, so a hero-active change
	// before then is applied as soon as they're ready, using whatever the state is by that point.
	// Height 0 while hidden (padding too, or that would still show), easing to its natural height as it
	// reveals, and back. The padding comes from CSS each time, so a resize can't leave a stale value behind.
	gsap.set(usp, { height: 0, paddingBottom: 0, overflow: "hidden" });
	const naturalPadding = () => {
		const hidden = usp.style.paddingBottom;
		usp.style.paddingBottom = "";
		const value = getComputedStyle(usp).paddingBottom;
		usp.style.paddingBottom = hidden;
		return value;
	};
	const apply = () => {
		usp.classList.toggle("is-revealed", heroActive);
		gsap.to(usp, heroActive
			? { height: "auto", paddingBottom: naturalPadding(), duration: 1, ease: "power3.out", overwrite: true, clearProps: "paddingBottom" }
			: { height: 0, paddingBottom: 0, duration: 0.5, ease: "power2.in", overwrite: true });
		if (heroActive) splits.forEach((el) => revealSplitText(el));
		else splits.forEach(hideSplitText);
	};
	onHeroActiveChange(() => splitReady.then(apply));
}

// Every other split-text element reveals on scroll-in, reverses on scroll-up, re-reveals on re-entry.
// Add an attribute here as new split-text.js configs need the same instant (non-scrubbed) behaviour.
const INSTANT_REVEAL_ATTRS = ["lines-skew-up", "letters-slide-up"];

function initInstantReveal() {
	const usp = document.querySelector("#usp"); // #usp staggers its own via initUspReveal above
	const selector = INSTANT_REVEAL_ATTRS.map((attr) => `[${attr}]`).join(",");
	document.querySelectorAll(selector).forEach((el) => {
		if (usp?.contains(el)) return;
		ScrollTrigger.create({
			trigger: el,
			start: "top 80%",
			onEnter: () => revealSplitText(el),
			onLeaveBack: () => hideSplitText(el)
		});
	});
}

// Filtering can leave the row scrolled to a spot that no longer matches the new set of cards, so every
// tag-button click resets the view to the top of #portfolio. Reuses the same helpers as the dock links.
export function scrollToPortfolio() {
	const portfolio = document.querySelector("#portfolio");
	if (portfolio) smoothScrollTo(sectionDestY(portfolio));
}

function initHorizontalScrollStage(stage) {
	const row = stage.querySelector(".horizontal-scroll");
	const track = row?.querySelector(".horizontal-scroll__track");
	if (!row || !track) return;

	// row.clientWidth includes its side padding but the track starts inset by paddingLeft, not paddingRight. Add both back or the last card stops short/runs flush
	const scrollDistance = () => {
		const style = getComputedStyle(row);
		return track.scrollWidth - row.clientWidth + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
	};
	// Overhang written to the stage so CSS sizes it to match. Re-measured before every refresh
	const sizeStage = () => stage.style.setProperty("--scroll-distance", scrollDistance() + "px");
	sizeStage();

	// Skew scales with scroll speed and always tweens back to 0, so a slowing scroll eases out naturally
	// rather than snapping. transform-origin lives in _horizontal-scroll.scss.
	const skewProxy = { skew: 0 };
	const skewSetter = gsap.quickSetter(track, "skewX", "deg");
	const clampSkew = gsap.utils.clamp(-20, 20);

	gsap.to(track, {
		x: () => -scrollDistance(),
		ease: "none",
		scrollTrigger: stageTrigger(stage, {
			onRefreshInit: sizeStage,
			onUpdate: (self) => {
				const velocitySkew = clampSkew(self.getVelocity() / 300);
				if (Math.abs(velocitySkew) <= Math.abs(skewProxy.skew)) return;
				skewProxy.skew = velocitySkew;
				gsap.to(skewProxy, { skew: 0, duration: 0.8, ease: "power3", overwrite: true, onUpdate: () => skewSetter(skewProxy.skew) });
			}
		})
	});
}

function initScrollStages(splitReady) {
	document.querySelectorAll(".sticky-container[data-text-reveal]").forEach(initTextRevealStage);
	document.querySelectorAll(".sticky-container[data-horizontal-scroll]").forEach(initHorizontalScrollStage);
	initUspReveal(splitReady);
	initInstantReveal();
}

// ─── Dock ───────────────────────────────────────────────────────────────
// Liquid pill nav, after https://codepen.io/cat999/pen/MWxBJer. Each link owns a ScrollTrigger on its
// target section; GSAP slides the shared shape to match.
function initDock() {
	const dock = document.querySelector("#dock");
	if (!dock) return;

	const shape = dock.querySelector(".dock-shape");
	const links = [...dock.querySelectorAll(".dock-link")];
	const main = document.querySelector("#main");

	maskRevealOnHeroActive(dock);

	// Unstuck once #main's bottom meets the viewport's bottom, through to the true end of the page.
	// #dock sits outside #main, so its .unstuck top is written by hand from self.start (document pixels).
	ScrollTrigger.create({
		trigger: main || document.body,
		start: "bottom bottom",
		end: "max",
		onToggle: (self) => {
			if (self.isActive && main) {
				const gap = parseFloat(getComputedStyle(dock).bottom) || 0;
				dock.style.setProperty("--dock-unstuck-top", (self.start + window.innerHeight - gap - dock.offsetHeight) + "px");
			}
			dock.classList.toggle("unstuck", self.isActive);
		}
	});

	const moveShapeTo = (link) => gsap.to(shape, { x: link.offsetLeft, opacity: 1, duration: 0.5, ease: "power3.out" });

	function setActive(link) {
		links.forEach((l) => l.classList.toggle("is-active", l === link));
		moveShapeTo(link);
	}

	links.forEach((link) => {
		const section = document.querySelector(link.getAttribute("href"));
		if (!section) return;

		link.addEventListener("click", (e) => {
			e.preventDefault();
			smoothScrollTo(linkDestY(link, section), { cap: true });
			setActive(link);
		});

		ScrollTrigger.create({
			trigger: section,
			start: "top center",
			end: "bottom center",
			onEnter: () => setActive(link),
			onEnterBack: () => setActive(link)
		});
	});

	// Offsets are viewport-relative, so a resize can leave the shape misaligned
	window.addEventListener("resize", () => {
		const current = dock.querySelector(".is-active");
		if (current) moveShapeTo(current);
	});
}

// ─── Hero reveal ────────────────────────────────────────────────────────
const INTRO_SNAP_VH = 30; // snap window either side of #intro's resting point
const SPIN_END = 0.5; // spin owns the first half of #hero's scrub span
const ZOOM_START = 0.55; // zoom phase: #laptop scale-up and #screen growth, from here to the end
const H1_START = 0.02; // heading reveal starts as the laptop starts spinning…
const H1_END = SPIN_END; // …and is complete as the spin finishes

// #h1's reveal, scrubbed by the hero scroll: "Hire a" pops in, the letters slide up, and the underline
// under "Codes" wipes in UNDERLINE_LEAD seconds (timeline time) before that word's first letter rises.
const H1_LETTERS_AT = 0.25;
const H1_LETTER_STAGGER = 0.04;
const UNDERLINE_LEAD = 0.2;
let heroHeadingTl = null;
let heroScroll = null;
const heroHeadingProgress = (heroProgress) => gsap.utils.clamp(0, 1, (heroProgress - H1_START) / (H1_END - H1_START));

function initHeroHeading(splitReady) {
	const h1 = document.querySelector("#h1");
	if (!h1) return;
	splitReady.then(() => {
		if (typeof SplitText === "undefined") return h1.classList.add("is-ready");
		const badge = h1.querySelector(".font-display");
		const lines = [...h1.children].filter((el) => el !== badge);
		const { chars } = SplitText.create(lines, { type: "chars", mask: "chars", charsClass: "char" });

		const tl = gsap.timeline({ paused: true });
		if (badge) {
			// Scale via a custom property: the badge's own CSS transform (rotate + vw offsets) stays intact
			tl.fromTo(h1, { "--badge-scale": 0 }, { "--badge-scale": 1, duration: 0.5, ease: "back.out(2)" }, 0);
			tl.from(badge, { opacity: 0, duration: 0.2 }, 0);
		}
		tl.from(chars, { yPercent: 110, duration: 0.7, ease: "expo.out", stagger: H1_LETTER_STAGGER }, H1_LETTERS_AT);

		const text = chars.map((c) => c.textContent).join("");
		const codesAt = text.indexOf("Cod");
		const underlineAt = H1_LETTERS_AT + Math.max(codesAt, 0) * H1_LETTER_STAGGER - UNDERLINE_LEAD;
		tl.fromTo(h1, { "--underline-reveal": "0%" }, { "--underline-reveal": "100%", duration: 0.6, ease: "power2.out" }, Math.max(underlineAt, 0));

		heroHeadingTl = tl;
		tl.progress(heroHeadingProgress(heroScroll?.progress ?? 0));
		h1.classList.add("is-ready"); // _section.scss keeps it hidden until here, so the unsplit text never flashes
	});
}

function initHeroReveal() {
	const hero = document.querySelector("#hero");
	if (!hero) return;
	const main = document.querySelector("#main");

	const tl = gsap.timeline({
		scrollTrigger: {
			trigger: hero,
			start: "top top",
			end: () => "+=" + window.innerHeight * 2, // progress 1 at 200vh, matching #intro's scroll-margin-top
			scrub: 1,
			onUpdate(self) {
				setLaptopSpinProgress(Math.min(self.progress / SPIN_END, 1));
				const zoom = gsap.utils.clamp(0, 1, (self.progress - ZOOM_START) / (1 - ZOOM_START));
				setLaptopZoomProgress(zoom);
				hero.classList.toggle("is-zoomed", zoom >= 1); // #hero is fully behind the DOM screen, stop painting it
				heroHeadingTl?.progress(heroHeadingProgress(self.progress));

				const isActive = self.progress >= 1;
				main?.classList.toggle("active", isActive);
				setHeroActive(isActive);
			}
		}
	});
	heroScroll = tl.scrollTrigger;

	// #intro #screen is posed by laptop-3d.js from the same spin progress, so it can't drift from the model

	// Snap back to #intro's resting point (hero top + 200vh) from up to INTRO_SNAP_VH past it.
	// Past side only. Snapping from below auto-played the end of the zoom. Separate trigger so it can run past the timeline.
	ScrollTrigger.create({
		trigger: hero,
		start: () => "top+=" + window.innerHeight * 2 + " top",
		end: () => "+=" + window.innerHeight * (INTRO_SNAP_VH / 100),
		invalidateOnRefresh: true,
		snap: { snapTo: [0], duration: { min: 0.2, max: 0.6 }, delay: 0.1, ease: "power1.inOut" }
	});
}

// ─── Programmatic scrolling ─────────────────────────────────────────────
// Lenis forces scroll-behavior:auto, so every in-page link needs this instead of a native anchor jump.
const SCROLL_SPEED = 378; // px/sec. Quarter native scroll-behavior:smooth, as measured
const SCROLL_DURATION_MIN = 0.3;
const SCROLL_DURATION_MAX = 3.2; // long hops would crawl at SCROLL_SPEED alone

const clampY = (y) => Math.max(0, Math.min(y, document.documentElement.scrollHeight - window.innerHeight));

function smoothScrollTo(destY, { cap = false } = {}) {
	const startY = window.scrollY;
	const travel = Math.abs(destY - startY) / SCROLL_SPEED;
	const duration = cap ? Math.min(Math.max(travel, SCROLL_DURATION_MIN), SCROLL_DURATION_MAX) : Math.max(travel, SCROLL_DURATION_MIN);

	// Lenis owns the eased scroll when active. Its own scrollTo avoids fighting it
	if (lenis) return lenis.scrollTo(destY, { duration });

	// Chrome still smooths rapid scrollTo() calls against the root's CSS scroll-behavior (stall-then-snap).
	// Turn it off at the source for the duration of the tween.
	const root = document.documentElement;
	const prevScrollBehavior = root.style.scrollBehavior;
	root.style.scrollBehavior = "auto";

	const proxy = { y: startY };
	gsap.to(proxy, {
		y: destY,
		duration,
		ease: "power1.inOut",
		onUpdate: () => window.scrollTo(0, proxy.y),
		onComplete: () => { root.style.scrollBehavior = prevScrollBehavior; }
	});
}

// Layout position, walking offsetParents. getBoundingClientRect() would read #main's live sticky offset
// and hand back a destination that moves as you scroll.
function documentTop(el) {
	let y = 0;
	for (let node = el; node; node = node.offsetParent) y += node.offsetTop;
	return y;
}

// Section top, honouring any scroll-margin-top it sets.
function sectionDestY(section) {
	const scrollMarginTop = parseFloat(getComputedStyle(section).scrollMarginTop) || 0;
	return clampY(documentTop(section) - scrollMarginTop);
}

// Where the hero reveal completes and #main gains .active. #hero is absolute, so its top is stable.
function mainActiveY() {
	const hero = document.querySelector("#hero");
	const heroTop = hero ? hero.getBoundingClientRect().top + window.scrollY : 0;
	return clampY(heroTop + window.innerHeight * 2);
}

// data-scroll-to picks a landing point that isn't just the target's own top.
const linkDestY = (link, section) => (link.dataset.scrollTo === "main-active" ? mainActiveY() : sectionDestY(section));

// ─── "Simple solution" anchor scroll ───────────────────────────────────
function initSimpleSolutionScroll() {
	const link = document.querySelector("#simple-solution");
	if (!link) return;

	link.addEventListener("click", (e) => {
		e.preventDefault();
		// One viewport down from wherever we are. href stays for no-JS and middle-click
		smoothScrollTo(clampY(window.scrollY + window.innerHeight));
	});
}

// ─── Header nav anchor scroll ──────────────────────────────────────────
// #nav links to on-page sections glide there via Lenis instead of jumping. data-scroll="jump" links
// (eg. "Let's talk" → #contact) go straight there instead of crawling through the scroll stages on the way.
function jumpTo(destY) {
	if (lenis) lenis.scrollTo(destY, { immediate: true, force: true });
	else window.scrollTo(0, destY);
}

function initNavScroll() {
	document.querySelectorAll('#nav a[href^="#"]:not([href="#"])').forEach((link) => {
		const section = document.querySelector(link.getAttribute("href"));
		if (!section) return;
		link.addEventListener("click", (e) => {
			e.preventDefault();
			if (link.dataset.scroll === "jump") jumpTo(linkDestY(link, section));
			else smoothScrollTo(linkDestY(link, section), { cap: true });
		});
	});
}

// ─── Entry point ────────────────────────────────────────────────────────
export function initScrollControls() {
	if (typeof gsap === "undefined" || typeof ScrollTrigger === "undefined") {
		console.warn("Scroll controls: GSAP or ScrollTrigger not loaded");
		return;
	}

	initSmoothScroll();
	const splitReady = initTextSplit();
	initHeroReveal();
	initHeroHeading(splitReady);
	initScrollStages(splitReady);
	initDock();
	const nav = document.querySelector("#nav");
	if (nav) maskRevealOnHeroActive(nav);
	initSimpleSolutionScroll();
	initNavScroll();
	initMagneticButtons();

	// layout.astro stashes and strips any deep-link hash so we land at scrollY 0 first. Jump there
	// ourselves once splitting (and the fonts it waits on) is done, so every trigger measures its natural width.
	splitReady.then(() => {
		requestAnimationFrame(() => requestAnimationFrame(() => {
			ScrollTrigger.refresh();
			const hash = window.__pendingHash;
			if (hash) document.querySelector(hash)?.scrollIntoView();
		}));
	});
}
