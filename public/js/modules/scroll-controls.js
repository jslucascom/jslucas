/**
 * Every GSAP / ScrollTrigger effect on the site: smooth scroll, sticky scroll stages, the dock, the
 * hero reveal (which also drives the 3D laptop's spin via setLaptopSpinProgress) and the anchor scroll.
 */

import { setLaptopSpinProgress, setLaptopZoomProgress, onLaptopClick } from "/jslucas/js/modules/laptop-3d.js";
import { initTextSplit, getSplitTween, revealSplitText, hideSplitText } from "/jslucas/js/modules/split-text.js";
import { initMagneticButtons } from "/jslucas/js/modules/magnetic-button.js";
import { initCustomCursor } from "/jslucas/js/modules/custom-cursor.js";
import { initPreloader } from "/jslucas/js/modules/preloader.js";
import { initPageExit } from "/jslucas/js/modules/page-exit.js";

// ─── Smooth scroll ──────────────────────────────────────────────────────
// Lenis eases the real window scroll, so CSS sticky stages still hold. Driven off GSAP's ticker.
// Lerp-based rather than the CodePen's 1.5s expo-out duration, which felt sluggish.
let lenis = null;

function initSmoothScroll() {
	if (typeof Lenis === "undefined") return;
	lenis = new Lenis({ lerp: 0.12, wheelMultiplier: 1.1 }); // lerp, not a fixed duration: glides without trailing behind the wheel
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

// Unpinned [data-text-reveal] (#values): the same back-to-back paragraph scrub, starting exactly where the dock's link
// lands (its section's top at the viewport's top), so the copy is fully hidden on arrival and scrubs in from there over
// REVEAL_SPAN_VH: all in just as the value cards rise (VALUE_RISE_AT_VH).
const REVEAL_SPAN_VH = 50;

function initTextRevealInline(block) {
	const texts = [...block.querySelectorAll("[chars-scroll-reveal]")];
	if (!texts.length) return;
	const section = block.closest("section") || block;
	ScrollTrigger.create({
		trigger: block,
		start: () => sectionDestY(section), // scroll positions: where the dock lands for this section...
		end: () => sectionDestY(section) + window.innerHeight * REVEAL_SPAN_VH / 100, // ...and REVEAL_SPAN_VH on
		invalidateOnRefresh: true,
		onUpdate: (self) => {
			const progress = self.progress * texts.length;
			texts.forEach((el, i) => getSplitTween(el)?.progress(gsap.utils.clamp(0, 1, progress - i)));
		}
	});
}

// #values: the idle cards show from the start. Once the section is 50vh past the top of the viewport, the
// filled cards rise up into place over them, one after another; scrolling back above that point drops
// them away again.
const VALUE_RISE_AT_VH = 50;

function initValueCards() {
	const section = document.querySelector("#values");
	const cards = gsap.utils.toArray("#values .value-card__active");
	if (!section || !cards.length) return;
	const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	// Always fully opaque: they wait a whole viewport below, out of sight (#values clips them), and rise into place
	const parked = () => (reduced ? 0 : window.innerHeight);
	gsap.set(cards, { y: parked });
	ScrollTrigger.create({
		trigger: section,
		start: () => `top+=${window.innerHeight * VALUE_RISE_AT_VH / 100} top`,
		invalidateOnRefresh: true,
		onEnter: () => gsap.to(cards, { y: 0, duration: reduced ? 0 : 1.2, stagger: 0.18, ease: "power3.out", overwrite: true }),
		onLeaveBack: () => gsap.to(cards, { y: parked, duration: reduced ? 0 : 0.7, stagger: { each: 0.08, from: "end" }, ease: "power2.in", overwrite: true })
	});
}

// #intro after the hero lands: #screen stays stuck while .intro-scroll rides up over the next 50vh of
// page scroll, until the title and the tagline (#usp) under it sit centred together above the dock.
// #usp reveals its lines-skew-up splits and skill cards once it's USP_REVEAL_AT of the way up, and
// reverses below that.
const INTRO_SCROLL_VH = 50;
const USP_REVEAL_AT = 0.4;
const INTRO_DOCK_CLEAR = 72; // the dock: 40 tall, 32 off the bottom
const INTRO_TOP_CLEAR = 24;

// How far .intro-scroll travels: enough to centre title + tagline in the space above the dock, or, if
// they don't fit, to bring the tagline's foot to the dock. Measured against the scroller, so its
// current transform doesn't matter.
function introShift(scroller, title, usp) {
	const origin = scroller.getBoundingClientRect().top;
	const top = title.getBoundingClientRect().top - origin;
	const bottom = usp.getBoundingClientRect().bottom - origin;
	const room = window.innerHeight - INTRO_DOCK_CLEAR - INTRO_TOP_CLEAR;
	const shift = bottom - top <= room ? (top + bottom) / 2 - (INTRO_TOP_CLEAR + room / 2) : bottom - (window.innerHeight - INTRO_DOCK_CLEAR);
	return Math.max(0, shift);
}

function initUspReveal(splitReady) {
	const usp = document.querySelector("#usp");
	const scroller = document.querySelector(".intro-scroll");
	const title = document.querySelector("#h1");
	if (!usp || !scroller || !title) return;
	const splits = [...usp.querySelectorAll("[split-text]")];
	const setY = gsap.quickSetter(scroller, "y", "px");

	// The split tweens only exist once splitting (which waits on fonts) is done, so a change before
	// then is applied as soon as they're ready, using whatever the state is by that point.
	let shown = false;
	const apply = (show) => {
		if (show === shown) return;
		shown = show;
		splitReady.then(() => {
			if (shown !== show) return;
			usp.classList.toggle("is-revealed", show);
			if (show) splits.forEach((el) => revealSplitText(el));
			else splits.forEach(hideSplitText);
		});
	};

	let shift = 0;
	const update = (self) => {
		setY(-self.progress * shift);
		apply(heroActive && self.progress >= USP_REVEAL_AT);
	};
	ScrollTrigger.create({
		start: () => {
			shift = introShift(scroller, title, usp);
			return mainActiveY();
		},
		end: () => mainActiveY() + window.innerHeight * INTRO_SCROLL_VH / 100,
		invalidateOnRefresh: true,
		onUpdate: update,
		onRefresh: update
	});
}

// Every other split-text element reveals on scroll-in, reverses on scroll-up, re-reveals on re-entry.
// Add an attribute here as new split-text.js configs need the same instant (non-scrubbed) behaviour.
const INSTANT_REVEAL_ATTRS = ["lines-skew-up", "letters-slide-up"];

// The portfolio filter pills rise in with the same skew-up as lines-skew-up, just after the title.
function initPillReveal() {
	const pills = gsap.utils.toArray("#portfolio .skills__pills .tag-button");
	if (!pills.length || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
	const tween = gsap.from(pills, {
		yPercent: 140, scaleY: 0.2, skewX: -60, skewY: 10, transformOrigin: "left", duration: 1.2, ease: "expo.out",
		stagger: 0.06, delay: 0.15, paused: true
	});
	ScrollTrigger.create({
		trigger: pills[0].parentElement,
		start: "top 80%",
		onEnter: () => tween.timeScale(1).restart(true),
		onLeaveBack: () => tween.timeScale(1.5).reverse()
	});
}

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
	document.querySelectorAll("[data-text-reveal]:not(.sticky-container)").forEach(initTextRevealInline);
	document.querySelectorAll(".sticky-container[data-horizontal-scroll]").forEach(initHorizontalScrollStage);
	initValueCards();
	initUspReveal(splitReady);
	initInstantReveal();
	initPillReveal();
}

// ─── Dock ───────────────────────────────────────────────────────────────
// Each link's top rule is its section's progress bar (.dock-link__progress, scaleX 0–1), full once the
// section's end reaches the viewport bottom. A link is active while its section holds the viewport centre.
const DOCK_LANDED = 0.2; // a dock bar's fill on arriving at its section: the approach shows as progress

function initDock() {
	const dock = document.querySelector("#dock");
	if (!dock) return;

	const links = [...dock.querySelectorAll(".dock-link")];
	const main = document.querySelector("#main");

	maskRevealOnHeroActive(dock);

	// Unstuck once #main's bottom (the end of #contact) meets the viewport's bottom, and from there on to
	// the end of the page, so it parks inside #contact and never rides over the footer. Decided from the
	// scroll position, not isActive: at the very bottom (end: "max") a trigger reports itself inactive.
	// #dock sits outside #main, so its .unstuck top is written by hand from self.start (document pixels).
	const gap = () => parseFloat(getComputedStyle(dock).bottom) || 0; // read while fixed: .unstuck sets bottom: auto
	let parkGap = gap();
	const park = (self) => {
		if (!dock.classList.contains("unstuck")) parkGap = gap();
		dock.style.setProperty("--dock-unstuck-top", (self.start + window.innerHeight - parkGap - dock.offsetHeight) + "px");
		dock.classList.toggle("unstuck", self.scroll() >= self.start);
	};
	ScrollTrigger.create({
		trigger: main || document.body,
		start: "bottom bottom",
		end: "max",
		invalidateOnRefresh: true,
		onUpdate: park,
		onRefresh: park,
		onToggle: park
	});

	const setActive = (link) => links.forEach((l) => l.classList.toggle("is-active", l === link));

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

		// Bar fill, in two legs. Approach: from a viewport-height before the link's landing point (#intro:
		// where the hero reveal completes) up to it, 0 to DOCK_LANDED. Then on to the section's end, to 1.
		// Each leg ends where the next section's approach starts, so the hand-off is seamless.
		// The last link (#contact, one viewport tall) runs on to the page's foot, footer included. A section
		// still too short to scroll through once landed fills linearly over its whole approach instead.
		let span = null;
		const isLast = link === links[links.length - 1];
		const measure = () => {
			const max = ScrollTrigger.maxScroll(window);
			const sectionEnd = isLast ? max : documentTop(section) + section.offsetHeight - window.innerHeight;
			const end = Math.min(max, Math.max(linkDestY(link, section), sectionEnd));
			const land = Math.min(linkDestY(link, section), end);
			const start = Math.max(0, land - window.innerHeight);
			const short = end - land < window.innerHeight * 0.25;
			span = { start, land: short ? end : land, end, landed: short ? 1 : DOCK_LANDED };
			return start;
		};
		const fill = (y) => {
			const { start, land, end, landed } = span;
			const p = y <= land
				? landed * gsap.utils.clamp(0, 1, (y - start) / Math.max(1, land - start))
				: landed + (1 - landed) * gsap.utils.clamp(0, 1, (y - land) / Math.max(1, end - land));
			link.style.setProperty("--progress", p);
			link.classList.toggle("is-filling", p > 0 && p < 1);
		};
		ScrollTrigger.create({
			start: measure,
			end: () => span.end,
			invalidateOnRefresh: true,
			onUpdate: (self) => fill(self.scroll()),
			onRefresh: (self) => fill(self.scroll())
		});
	});
}

// ─── Intro title accents ────────────────────────────────────────────────
// The "Hire a" badge pops in and the underline wipes in under "Who Codes!" once the laptop zoom has
// finished (body.hero-active), and both tuck away again if the visitor scrolls back into the zoom.
function initIntroAccents() {
	const badge = document.querySelector(".intro-title__badge");
	const underline = document.querySelector(".intro-title__underline");
	if (!badge && !underline) return;

	const UNDERLINE_HIDDEN = "inset(0% 100% 0% 0%)";
	const UNDERLINE_SHOWN = "inset(0% 0% 0% 0%)";
	if (badge) gsap.set(badge, { autoAlpha: 0, scale: 0.6, rotation: -14, transformOrigin: "50% 50%" });
	if (underline) gsap.set(underline, { clipPath: UNDERLINE_HIDDEN });

	onHeroActiveChange((active) => {
		if (active) {
			if (badge) gsap.to(badge, { autoAlpha: 1, scale: 1, rotation: -4, duration: 0.7, delay: 0.1, ease: "back.out(1.8)", overwrite: true });
			if (underline) gsap.to(underline, { clipPath: UNDERLINE_SHOWN, duration: 0.8, delay: 0.45, ease: "power2.out", overwrite: true });
		} else {
			if (badge) gsap.to(badge, { autoAlpha: 0, scale: 0.6, rotation: -14, duration: 0.3, ease: "power2.in", overwrite: true });
			if (underline) gsap.to(underline, { clipPath: UNDERLINE_HIDDEN, duration: 0.3, ease: "power2.in", overwrite: true });
		}
	});
}

// ─── Values parallax ────────────────────────────────────────────────────
// The metal Jsl mark behind #values drifts up slower than the page as the section passes.
const VALUES_PARALLAX = {
	from: 40, // logo's offset when the section first enters at the bottom, as % of the logo's own height (+ is down)
	to: -40, // ...and when it leaves off the top. The bigger the gap between the two, the stronger the parallax
	start: "top bottom", // when it starts: section's top meets the viewport's bottom
	end: "bottom top", // when it ends: section's bottom meets the viewport's top
	scrub: 0.6 // seconds the logo takes to catch up with the scroll. 0 or true = locked to it, higher = floatier
};

function initValuesParallax() {
	const logo = document.querySelector(".values-logo");
	if (!logo || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
	const { from, to, start, end, scrub } = VALUES_PARALLAX;
	gsap.fromTo(logo, { yPercent: from }, {
		yPercent: to, ease: "none",
		scrollTrigger: { trigger: logo.parentElement, start, end, scrub, invalidateOnRefresh: true }
	});
}

// ─── Footer parallax ────────────────────────────────────────────────────
// As the footer scrolls up into view, its metal mark rises into place (no blur, no scale) and the footer fades
// up to full, both landing as the page reaches its end.
const FOOTER_PARALLAX = {
	from: 10, // logo's offset as the footer first appears, as % of the logo's own height (+ is down). Lands at 0
	fadeFrom: 0.4, // footer's opacity as it first appears. Lands at 1
	start: "top bottom", // footer's top meets the viewport's bottom
	end: "bottom bottom", // footer's bottom meets the viewport's bottom (the end of the page)
	scrub: 0.6 // seconds to catch up with the scroll, as above
};

function initFooterParallax() {
	const footer = document.querySelector("#footer");
	const logo = footer?.querySelector(".site-footer__logo");
	if (!logo || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

	const { from, fadeFrom, start, end, scrub } = FOOTER_PARALLAX;
	const scrollTrigger = { trigger: footer, start, end, scrub, invalidateOnRefresh: true };
	gsap.fromTo(logo, { yPercent: from }, { yPercent: 0, ease: "none", scrollTrigger });
	gsap.fromTo(footer, { opacity: fadeFrom }, { opacity: 1, ease: "none", scrollTrigger: { ...scrollTrigger } });
}

// ─── Hero reveal ────────────────────────────────────────────────────────
const INTRO_SNAP_VH = 30; // snap window either side of #intro's resting point
const SPIN_END = 0.5; // spin owns the first half of #hero's scrub span
const ZOOM_START = 0.55; // zoom phase: #laptop scale-up and #screen growth, from here to the end
const H1_DURATION = 0.2; // h1 split reveal, scrubbed in onUpdate
const H1_START = 0.52; // starts right as the spin finishes
const HERO_TOP_FADE_START = 0.45; // hero logo + nav fade out just before the zoom...
const HERO_TOP_FADE = 0.1; // ...and are gone as it gets going

function initHeroReveal() {
	const hero = document.querySelector("#hero");
	if (!hero) return;
	const h1 = document.querySelector("#h1");
	const main = document.querySelector("#main");
	const heroTop = hero.querySelector(".hero__top");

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
				// The hero's logo and nav clear out as the laptop starts to grow, so it never zooms in under them
				if (heroTop) gsap.set(heroTop, { autoAlpha: 1 - gsap.utils.clamp(0, 1, (self.progress - HERO_TOP_FADE_START) / HERO_TOP_FADE) });
				hero.classList.toggle("is-zoomed", zoom >= 1); // #hero is fully behind the DOM screen, stop painting it
				// Looked up fresh each time. SplitText's onSplit can resolve late (font loading)
				getSplitTween(h1)?.progress(gsap.utils.clamp(0, 1, (self.progress - H1_START) / H1_DURATION));

				const isActive = self.progress >= 1;
				main?.classList.toggle("active", isActive);
				setHeroActive(isActive);
			}
		}
	});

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
const SCROLL_SPEED = 660; // px/sec, ~75% up on the original 378 (quarter native smooth scroll), which crawled
const SCROLL_DURATION_MIN = 0.3;
const SCROLL_DURATION_MAX = 1.8; // long hops would crawl at SCROLL_SPEED alone
// Laptop / "My solution is simple" to #main.active: two viewports through the whole spin and zoom. Long and on a
// gentle sine, as the spin already eases itself (laptop-3d.js): a cubic on top of that whipped it round mid-spin.
const HERO_SCROLL_DURATION = 2.4; // 25% quicker than the 3.2 that first replaced the 1s
const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;

const clampY = (y) => Math.max(0, Math.min(y, document.documentElement.scrollHeight - window.innerHeight));

// Even in and out. Lenis's default (expo out) covered most of the distance at once, then crawled the rest.
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

// duration (seconds) overrides the speed-based one.
function smoothScrollTo(destY, { cap = false, duration: fixed, easing = easeInOutCubic } = {}) {
	const startY = window.scrollY;
	const travel = Math.abs(destY - startY) / SCROLL_SPEED;
	const duration = fixed ?? (cap ? Math.min(Math.max(travel, SCROLL_DURATION_MIN), SCROLL_DURATION_MAX) : Math.max(travel, SCROLL_DURATION_MIN));

	// Lenis owns the eased scroll when active. Its own scrollTo avoids fighting it
	if (lenis) return lenis.scrollTo(destY, { duration, easing });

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

// data-scroll-to picks a landing point that isn't just the target's own top. "intro-copy": INTRO_SCROLL_VH past
// #main.active, where the intro title and tagline sit centred and #usp's copy has revealed (initUspReveal).
const LANDINGS = {
	"main-active": () => mainActiveY(),
	"intro-copy": () => clampY(mainActiveY() + window.innerHeight * INTRO_SCROLL_VH / 100)
};
const linkDestY = (link, section) => (LANDINGS[link.dataset.scrollTo] || (() => sectionDestY(section)))();

// ─── "Simple solution" anchor scroll ───────────────────────────────────
function initSimpleSolutionScroll() {
	const link = document.querySelector("#simple-solution");
	if (!link) return;

	link.addEventListener("click", (e) => {
		e.preventDefault();
		// Through the hero reveal to #main.active, like clicking the laptop. href stays for no-JS and middle-click
		scrollToMainActive();
	});
}

const scrollToMainActive = () => smoothScrollTo(mainActiveY(), { duration: HERO_SCROLL_DURATION, easing: easeInOutSine });

// ─── Header nav anchor scroll ──────────────────────────────────────────
// #nav and #hero-nav links to on-page sections glide there via Lenis instead of jumping. data-scroll="skip" links
// (eg. "Let's talk" → #contact) cut to a screen's height away first, so the glide is one short, smooth
// move instead of a crawl through every scroll stage in between.
function skipTo(destY) {
	const lead = window.innerHeight;
	const fromY = window.scrollY;
	if (Math.abs(destY - fromY) > lead) {
		const cutY = destY > fromY ? destY - lead : destY + lead;
		if (lenis) lenis.scrollTo(cutY, { immediate: true, force: true });
		else window.scrollTo(0, cutY);
	}
	smoothScrollTo(destY, { cap: true });
}

// On the homepage the logo is a scroll back to #intro (not the closed laptop at the very top), not a reload,
// which would rerun the preloader. Same landing as the dock's Intro link.
function initHomeLink() {
	const home = document.querySelector("#brand-mark");
	if (!home) return;
	home.addEventListener("click", (e) => {
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // new tab / window stays a real link
		e.preventDefault();
		skipTo(LANDINGS["intro-copy"]());
	});
}

// Deep links whose landing isn't the section's own top (as the dock's data-scroll-to)
const HASH_LANDINGS = { "#intro": "intro-copy" };

function initNavScroll() {
	document.querySelectorAll('#nav a[href^="#"]:not([href="#"]), #hero-nav a[href^="#"]').forEach((link) => {
		const section = document.querySelector(link.getAttribute("href"));
		if (!section) return;
		link.addEventListener("click", (e) => {
			e.preventDefault();
			if (link.dataset.scroll === "skip") skipTo(linkDestY(link, section));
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
	initPreloader({ lenis, splitReady });
	initHeroReveal();
	initScrollStages(splitReady);
	initDock();
	initIntroAccents();
	initFooterParallax();
	initValuesParallax();
	const nav = document.querySelector("#nav");
	if (nav) maskRevealOnHeroActive(nav);
	initSimpleSolutionScroll();
	initNavScroll();
	initHomeLink();
	onLaptopClick(scrollToMainActive); // same landing as the dock's Intro link
	initMagneticButtons();
	initCustomCursor();
	initPageExit({ lenis });

	// layout.astro stashes and strips any deep-link hash so we land at scrollY 0 first. Jump there
	// ourselves once splitting (and the fonts it waits on) is done, so every trigger measures its natural width.
	splitReady.then(() => {
		requestAnimationFrame(() => requestAnimationFrame(() => {
			ScrollTrigger.refresh();
			const hash = window.__pendingHash;
			const landing = LANDINGS[HASH_LANDINGS[hash]];
			if (landing) {
				const y = landing();
				if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
				else window.scrollTo(0, y);
			} else if (hash) document.querySelector(hash)?.scrollIntoView();
		}));
	});
}
