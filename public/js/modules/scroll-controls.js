/**
 * Every GSAP / ScrollTrigger effect on the site: smooth scroll, sticky scroll stages, the dock, the
 * hero reveal (which also drives the 3D laptop's spin via setLaptopSpinProgress) and the anchor scroll.
 */

import { initDockPark } from "/jslucas/js/modules/dock-park.js";
import { setLaptopSpinProgress, setLaptopZoomProgress, laptopPushFrom, laptopSpinFills, onLaptopClick } from "/jslucas/js/modules/laptop-3d.js";
import { initTextSplit, getSplitTween, revealSplitText, hideSplitText } from "/jslucas/js/modules/split-text.js";
import { initCustomCursor } from "/jslucas/js/modules/custom-cursor.js";
import { initPreloader } from "/jslucas/js/modules/preloader.js";
import { initPageExit } from "/jslucas/js/modules/page-exit.js";
import { initFooterParallax } from "/jslucas/js/modules/footer-parallax.js";

// ─── Smooth scroll ──────────────────────────────────────────────────────
// Lenis eases the real window scroll, so CSS sticky stages still hold. Driven off GSAP's ticker.
// Lerp-based rather than the CodePen's 1.5s expo-out duration, which felt sluggish.
let lenis = null;

// Phones and tablets (_mobile.scss's $mobile-max), and the rest. gsap.matchMedia reverts what each sets up
// when the width crosses over, so a resize swaps one behaviour for the other cleanly.
const PHONE = "(max-width: 1023.98px)";
const DESKTOP = "(min-width: 1024px)";
const isPhone = () => window.matchMedia(PHONE).matches;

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

// delay (s, a function so it's read at the time): how long after the hand-off the wipe in starts
function maskRevealOnHeroActive(el, { delay = () => 0, duration = 1, ease = "power3.out" } = {}) {
	onHeroActiveChange((active) => {
		// Arriving from a case study with a section link: it was already on screen there (the dock, in the same
		// place), so it just stays rather than wiping in again (_global.scss, html.is-arriving)
		if (active && document.documentElement.classList.contains("is-arriving")) {
			gsap.killTweensOf(el, "clipPath");
			gsap.set(el, { clearProps: "clipPath" });
			return;
		}
		gsap.fromTo(el,
			{ clipPath: active ? MASK_HIDDEN : MASK_SHOWN },
			{ clipPath: active ? MASK_SHOWN : MASK_HIDDEN, duration: active ? duration : 0.5, ease: active ? ease : "power2.out", delay: active ? delay() : 0, overwrite: true, clearProps: "clipPath" });
	});
}

// ─── Screen hand-off ────────────────────────────────────────────────────
// The spin's end, where #screen itself takes over from the laptop's drawing of it (laptop-3d.js). What
// animates on #screen has to wait for it: the drawing is a still. Same on/off contract as hero-active.
let handedOff = false;
const handOffListeners = [];
const onHandOffChange = (fn) => {
	handOffListeners.push(fn);
	if (handedOff) fn(true);
};
function setHandedOff(on) {
	if (on === handedOff) return;
	handedOff = on;
	handOffListeners.forEach((fn) => fn(on));
}

function setHeroActive(active) {
	if (active === heroActive) return;
	heroActive = active;
	debug(`heroActive ${active}`);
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

// [data-text-reveal] (#values): scrubs each [chars-scroll-reveal] paragraph in turn, back to back, starting REVEAL_LEAD_VH before the
// dock's link lands (its section's top at the viewport's top), so the copy is already filling in on arrival, and
// scrubbing in over REVEAL_SPAN_VH. Phones skip it: the copy is just there.
const REVEAL_SPAN_VH = 50;
const REVEAL_LEAD_VH = 40; // was 25: the copy came in too late (Jason, 2026-12-11)

function initTextRevealInline(block, splitReady) {
	const texts = [...block.querySelectorAll("[chars-scroll-reveal]")];
	if (!texts.length) return;
	const section = block.closest("section") || block;
	const setAll = (p) => texts.forEach((el) => getSplitTween(el)?.progress(p));
	const mm = gsap.matchMedia();
	mm.add(PHONE, () => {
		splitReady.then(() => isPhone() && setAll(1));
		return () => setAll(0);
	});
	mm.add(DESKTOP, () => {
		const start = () => sectionDestY(section) - window.innerHeight * REVEAL_LEAD_VH / 100; // scroll positions
		ScrollTrigger.create({
			trigger: block,
			start,
			end: () => start() + window.innerHeight * REVEAL_SPAN_VH / 100,
			invalidateOnRefresh: true,
			onUpdate: (self) => {
				const progress = self.progress * texts.length;
				texts.forEach((el, i) => getSplitTween(el)?.progress(gsap.utils.clamp(0, 1, progress - i)));
			}
		});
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
	// Phones: the filled cards sit in the flow (_mobile.scss), in place from the start, no rise
	const mm = gsap.matchMedia();
	mm.add(DESKTOP, () => initValueCardRise(section, cards));
}

function initValueCardRise(section, cards) {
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
// #usp reveals its lines-skew-up splits and skill cards as the hero hands over, along with the underline under
// "Who Codes!" (initIntroAccents), and reverses if the visitor scrolls back into the zoom.
const INTRO_SCROLL_VH = 50;
const USP_REVEAL_DELAY = 0.45; // seconds after the hand-off: as the underline starts its wipe
const INTRO_DOCK_CLEAR = 72; // the dock: 40 tall, 32 off the bottom
const INTRO_TOP_CLEAR = 24;

// How far .intro-scroll travels: enough to centre title + tagline in the space above the dock, or, if
// they don't fit, to bring the tagline's foot to the dock. Measured against the scroller, so its
// current transform doesn't matter.
// Phones: no centring. The tagline's foot comes to INTRO_PHONE_FOOT above the bottom, so #usps follows it up
// with no empty band between (the dock floats over both).
const INTRO_PHONE_FOOT = 36;
// Phones, when the intro fits: the scroll is held at the intro's rest from the moment the push into the hand-off
// starts (initHeroReveal) until the intro has finished revealing and then sat still for INTRO_HOLD, timed from the
// hero landing (removeHero), so the flick that landed the hero can't carry straight past the title.
// The reveal ends with whichever finishes last: the title accents (playDelay + their timeline, ~2.4s, set once
// initIntroAccents has built it) or the tagline's lines (USP_REVEAL_DELAY + 1.2 + their stagger, ~2s).
const INTRO_HOLD = 0.6; // s the finished title sits still before the scroll is let go
let introAccentsEnd = 2.4;
// The tagline, logo and (phones) the skill cards' swipe after the hand-off: once the title's own reveal is all but done
const uspRevealDelay = () => Math.max(USP_REVEAL_DELAY, introRevealEnd);
const introLockTime = () => Math.max(introAccentsEnd, uspRevealDelay() + 1.55) + INTRO_HOLD;
// Reduced motion too: the title still reveals there, and holding the scroll still isn't motion. Skipping it then
// meant an iPhone with Reduce Motion on (Jason's) flew straight past the title.
const introLockWanted = () => isPhone() && introFits() && !navGlide;

// Held, not just stopped: any scroll that still arrives is put straight back to the rest (mainActiveY, which is 0
// once the hero is gone), and new touches and wheels are refused. That's enough through the zoom, where the hero
// covers the page. But iOS ignores scroll resets while a flick's momentum runs, and its overflow: hidden doesn't
// stop it either, so the page is also cut off at the rest (capScroll): momentum runs into the bottom of the page
// and stops. A second call restarts the timer.
let scrollLock = null;
const holdY = () => {
	const y = mainActiveY();
	if (Math.abs(window.scrollY - y) < 1) return;
	if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
	else window.scrollTo(0, y);
};
const refuse = (e) => e.cancelable && e.preventDefault();
function lockScroll(seconds) {
	const root = document.documentElement;
	debug(`lock ${seconds.toFixed(2)}s${scrollLock ? " (restart)" : ""}`);
	if (!scrollLock) {
		lenis?.stop();
		root.classList.add("is-scroll-locked");
		window.addEventListener("scroll", holdY, { passive: true });
		window.addEventListener("touchmove", refuse, { passive: false });
		window.addEventListener("wheel", refuse, { passive: false });
	}
	scrollLock?.kill();
	scrollLock = gsap.delayedCall(seconds, () => {
		debug("lock released");
		scrollLock = null;
		const capped = capScroll(false);
		root.classList.remove("is-scroll-locked");
		if (capped) ScrollTrigger.refresh(); // measured while the page was cut short
		window.removeEventListener("scroll", holdY);
		window.removeEventListener("touchmove", refuse);
		window.removeEventListener("wheel", refuse);
		lenis?.start();
	});
}

// From the push into the hand-off: the page is cut off at the intro's rest (mainActiveY), so a flick's momentum runs
// into the bottom of the page and stops there. iOS ignores holdY's resets mid-momentum, so without this the page
// scrolled on through the push, then jumped back. Clipped, not hidden: what's past the cut only ever shows below it, so nothing on screen changes.
// Once the hero is gone the rest is the top, so the cut moves up with it (removeHero): the page is one screen tall
// until the hold ends. A cut, not the position: fixed pin this used to be: on iOS Chrome with its toolbar tucked
// away, pinning the body shifted the whole page down a little, showing a black band along the top.
// Off when the push runs back out or the hold ends. Returns whether it was on.
function capScroll(on) {
	const body = document.body;
	const root = document.documentElement;
	const was = body.style.maxHeight !== "";
	debug(on ? "capped" : "uncapped");
	if (on) {
		body.style.maxHeight = mainActiveY() + window.innerHeight + "px";
		body.style.overflow = "clip";
		root.style.overscrollBehaviorY = "none"; // no rubber-band bounce off the cut
	} else {
		body.style.removeProperty("max-height");
		body.style.removeProperty("overflow");
		root.style.removeProperty("overscroll-behavior-y");
	}
	return was;
}

// ─── ?debug ─────────────────────────────────────────────────────────────
// Add ?debug to the URL for a readout of the intro lock on the device itself: whether it's wanted (phone, the
// intro fits, motion allowed), when it starts and lets go, the hand-off, and the scroll. Nothing without it.
const DEBUG = new URLSearchParams(location.search).has("debug");
let debugEl = null;
const debugLog = [];
const debugT0 = performance.now();
function debug(msg) {
	if (!DEBUG) return;
	debugLog.push(`${((performance.now() - debugT0) / 1000).toFixed(2)}s ${msg} @${Math.round(window.scrollY)}`);
	if (debugLog.length > 14) debugLog.shift();
}
function initDebug() {
	if (!DEBUG) return;
	debugEl = document.createElement("pre");
	debugEl.style.cssText = "position:fixed;left:4px;right:4px;top:4px;z-index:2147483647;margin:0;padding:6px;"
		+ "font:10px/1.35 ui-monospace,monospace;color:#0f0;background:rgba(0,0,0,.82);pointer-events:none;white-space:pre-wrap";
	document.documentElement.appendChild(debugEl);
	const root = document.documentElement;
	const tick = () => {
		const intro = document.querySelector("#intro");
		debugEl.textContent = [
			`phone ${isPhone()}  fits ${introFits()}  gap ${intro?.style.getPropertyValue("--intro-gap") || "-"}`
				+ `  reducedMotion ${window.matchMedia("(prefers-reduced-motion: reduce)").matches}`,
			`lockWanted ${introLockWanted()}  lockTime ${introLockTime().toFixed(2)}s`,
			`locked ${root.classList.contains("is-scroll-locked")}  capped ${document.body.style.maxHeight || "no"}`
				+ `  heroActive ${heroActive}  heroGone ${heroGone}`,
			`scrollY ${Math.round(window.scrollY)}  vh ${window.innerHeight}  vw ${window.innerWidth}`,
			"",
			...debugLog
		].join("\n");
		requestAnimationFrame(tick);
	};
	tick();
}

function introShift(scroller, title, usp) {
	const origin = scroller.getBoundingClientRect().top;
	const top = title.getBoundingClientRect().top - origin;
	const bottom = usp.getBoundingClientRect().bottom - origin;
	if (isPhone()) return Math.max(0, bottom - (window.innerHeight - INTRO_PHONE_FOOT));
	const room = window.innerHeight - INTRO_DOCK_CLEAR - INTRO_TOP_CLEAR;
	const shift = bottom - top <= room ? (top + bottom) / 2 - (INTRO_TOP_CLEAR + room / 2) : bottom - (window.innerHeight - INTRO_DOCK_CLEAR);
	return Math.max(0, shift);
}

// Phones, when the tagline and skills fit on the screen: what's left under them (less INTRO_PHONE_FOOT) is cut off
// #screen once the hero hands over. The 50vh hold stays (_mobile.scss), with #screen stuck and nothing scrolling
// inside it, so a flick doesn't carry the intro straight off. As --intro-gap and .intro-fits on #intro (_mobile.scss). 0 and off where they don't fit, which keep
// the hold and scroll .intro-scroll up instead (introShift).
const introFits = () => document.querySelector("#intro")?.classList.contains("intro-fits") ?? false;

// el's foot in root's own layout px, untransformed: #screen is scaled through the hero, and .intro-scroll moved
function layoutBottom(el, root) {
	let y = el.offsetHeight;
	for (let n = el; n && n !== root; n = n.offsetParent) y += n.offsetTop;
	return y;
}

function setIntroGap(scroller, usp) {
	const intro = document.querySelector("#intro");
	const screen = document.querySelector("#screen");
	if (!intro || !screen) return;
	const gap = isPhone() ? Math.max(0, screen.offsetHeight - INTRO_PHONE_FOOT - layoutBottom(usp, scroller)) : 0;
	intro.style.setProperty("--intro-gap", gap + "px");
	// #usps, after #intro, slides up through this from the screen's foot as the hero lands (_mobile.scss)
	document.documentElement.style.setProperty("--usps-rise", gap + "px");
	intro.classList.toggle("intro-fits", gap > 0);
}

function initUspReveal(splitReady) {
	const usp = document.querySelector("#usp");
	const scroller = document.querySelector(".intro-scroll");
	const title = document.querySelector("#h1");
	if (!usp || !scroller || !title) return;
	// Before anything measures, as it moves #portfolio
	ScrollTrigger.addEventListener("refreshInit", () => setIntroGap(scroller, usp));
	setIntroGap(scroller, usp);
	const splits = [...usp.querySelectorAll("[split-text]")];
	const setY = gsap.quickSetter(scroller, "y", "px");

	// The split tweens only exist once splitting (which waits on fonts) is done, so a change before
	// then is applied as soon as they're ready, using whatever the state is by that point.
	let shown = false, pending = null;
	const apply = (show) => {
		if (show === shown) return;
		shown = show;
		pending?.kill();
		pending = gsap.delayedCall(show ? uspRevealDelay() : 0, () => splitReady.then(() => {
			if (shown !== show) return;
			usp.classList.toggle("is-revealed", show);
			if (show) splits.forEach((el) => revealSplitText(el));
			else splits.forEach((el) => hideSplitText(el));
		}));
	};
	onHeroActiveChange(apply);
	initUspSwipe();
	onHeroActiveChange((on) => {
		if (on && introLockWanted()) lockScroll(introLockTime());
	});
	if (heroActive) apply(true); // landed already handed over

	let shift = 0;
	const update = (self) => {
		setY(-self.progress * shift);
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

// Phones: as the hero lands, the skill cards' dark band (#usps, right under the intro) slides up from the screen's foot
// over the laptop's keyboard (_mobile.scss), the laptop held on screen under it till then (html.hero-fading). Once the title has ticked
// in, the cards swipe in from the right, one after another, with the tagline. Back out if the visitor scrolls back
// into the zoom. Reduced motion too, as the title's reveal is: without it they just appeared with the band.
// Desktop: they rise in from below instead (USP_RISE), as the band scrolls into view (USP_DESKTOP_START), and drop
// back out when it scrolls away below.
const USP_SWIPE = { duration: 0.9, ease: "power3.out", stagger: 0.08 };
const USP_SWIPE_OUT = { duration: 0.3, ease: "power2.in" };
const USP_DESKTOP_START = "top 75%"; // the band's top a quarter of the way up the viewport
const USP_RISE = 160; // px below their place that the desktop cards rise from
const HERO_FADE = 0.7; // s: the band's slide up (_mobile.scss #usps transition), and the laptop kept that long
function initUspSwipe() {
	const cards = gsap.utils.toArray("#usps .usp");
	if (!cards.length) return;
	const root = document.documentElement;
	// Phones: off to the right. Desktop: below
	const off = () => (isPhone() ? { x: () => window.innerWidth, y: 0, opacity: 0 } : { x: 0, y: USP_RISE, opacity: 0 });
	let tween = null, fade = null;
	const play = (on, delay = 0) => {
		tween?.kill();
		tween = on
			? gsap.fromTo(cards, off(), { x: 0, y: 0, opacity: 1, ...USP_SWIPE, delay })
			: gsap.to(cards, { ...off(), ...USP_SWIPE_OUT });
	};
	// Phones: with the hero's landing
	onHeroActiveChange((on) => {
		fade?.kill();
		root.classList.toggle("hero-fading", on && isPhone());
		if (!isPhone()) return;
		if (on) fade = gsap.delayedCall(HERO_FADE, () => root.classList.remove("hero-fading"));
		play(on, on ? uspRevealDelay() : 0);
	});
	// Desktop: as the band scrolls into view
	ScrollTrigger.create({
		trigger: "#usps",
		start: USP_DESKTOP_START,
		onEnter: () => !isPhone() && play(true),
		onLeaveBack: () => !isPhone() && play(false)
	});
	// Off to the side till then
	if (!heroActive) gsap.set(cards, off());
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
		if (el.closest(".intro-title__badge")) return; // played by initIntroAccents with the ring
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
	if (!portfolio) return;
	smoothScrollTo(sectionDestY(portfolio));
	portfolio.querySelector(".horizontal-scroll__track")?.scrollTo({ left: 0 }); // phones scroll the track itself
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
	// Phones: no scroll-driven stage. The track is its own sideways scroller, swiped or dragged natively
	// (_mobile.scss), and the page scrolls straight past
	const mm = gsap.matchMedia();
	mm.add(DESKTOP, () => {
		initHorizontalScrub(stage, track, scrollDistance);
		return () => stage.style.removeProperty("--scroll-distance");
	});
	initSidewaysScroll(stage, track, scrollDistance);
}

function initHorizontalScrub(stage, track, scrollDistance) {
	// Overhang written to the stage so CSS sizes it to match. Re-measured before every refresh
	const sizeStage = () => stage.style.setProperty("--scroll-distance", scrollDistance() + "px");
	sizeStage();

	// Skew scales with scroll speed and always tweens back to 0, so a slowing scroll eases out naturally
	// rather than snapping. transform-origin lives in _section.scss.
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

// The stage also follows sideways gestures (trackpad swipe, horizontal wheel, a swipe across the cards on touch), not
// only vertical scroll. While the stage is held, a mostly-horizontal delta becomes the same distance of page scroll,
// which the scrub turns back into sideways movement: 1px across moves the cards 1px. Clamped to the stage, so a
// sideways swipe never carries on into the next section (and the trackpad's back-swipe doesn't fire mid-gallery).
function initSidewaysScroll(stage, track, scrollDistance) {
	const range = () => {
		const start = stage.getBoundingClientRect().top + window.scrollY;
		return [start, start + scrollDistance()];
	};
	const held = (y) => {
		if (isPhone()) return false; // the track scrolls natively there
		const [start, end] = range();
		return y >= start - 1 && y <= end + 1;
	};
	const scrollTo = (y, immediate) => {
		const [start, end] = range();
		const to = gsap.utils.clamp(start, end, y);
		if (lenis) lenis.scrollTo(to, { immediate });
		else window.scrollTo(0, to);
	};

	stage.addEventListener("wheel", (e) => {
		if (e.target.closest?.(".skills__pills") || lenis?.isStopped) return; // the pills row scrolls itself on phones
		const dx = e.deltaX * (e.deltaMode === 1 ? 16 : 1);
		if (Math.abs(dx) <= Math.abs(e.deltaY)) return;
		if (!held(window.scrollY)) return;
		e.preventDefault();
		e.stopPropagation(); // Lenis would also apply the small vertical part of the same gesture
		scrollTo(window.scrollY + dx, true); // 1:1, no easing: a trackpad swipe already carries its own momentum
	}, { passive: false });

	// Touch: only across the cards (touch-action: pan-y in _section.scss leaves sideways swipes to us). The first few px
	// decide the axis, so a vertical swipe stays a normal native scroll.
	let lastX = null, lastY = null, axis = null;
	track.addEventListener("touchstart", (e) => {
		lastX = e.touches[0].clientX;
		lastY = e.touches[0].clientY;
		axis = null;
	}, { passive: true });
	track.addEventListener("touchmove", (e) => {
		if (lastX === null || e.touches.length > 1) return;
		const { clientX, clientY } = e.touches[0];
		const dx = lastX - clientX, dy = lastY - clientY;
		if (!axis) {
			if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
			axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
		}
		if (axis !== "x" || !held(window.scrollY)) return;
		e.preventDefault();
		lastX = clientX;
		lastY = clientY;
		scrollTo(window.scrollY + dx, true);
	}, { passive: false });
	track.addEventListener("touchend", () => { lastX = null; }, { passive: true });
}

function initScrollStages(splitReady) {
	document.querySelectorAll("[data-text-reveal]").forEach((block) => initTextRevealInline(block, splitReady));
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

const LOGO_REVEAL_DELAY = 0.3; // s after the hand-off that the logo starts wiping in

function initDock() {
	const dock = document.querySelector("#dock");
	if (!dock) return;

	const links = [...dock.querySelectorAll(".dock-link")];
	const main = document.querySelector("#main");

	maskRevealOnHeroActive(dock);
	// The logo isn't on the laptop's screen through the spin and zoom (_global.scss holds it hidden till then). It
	// wipes in just after the hand-off, on every screen (Jason, 2026-12-14: desktop's just appeared, and waiting for
	// the tagline, ~2.8s, was too late). An even ease: at the moment of landing the page is busy re-measuring
	// (removeHero), and a fast-out wipe then lost its frames and just flashed in
	const logo = document.querySelector("#brand-mark");
	if (logo) maskRevealOnHeroActive(logo, { delay: () => LOGO_REVEAL_DELAY, duration: 0.9, ease: "power2.inOut" });
	// "Let's connect" too, everywhere: not on the laptop's screen (laptop-3d.js SCREEN_PAINT_SKIP), held hidden till
	// then (_global.scss), and in with the logo (Jason, 2026-12-14: it waited for the tagline)
	const connect = document.querySelector("#screen #header-connect");
	if (connect) maskRevealOnHeroActive(connect, { delay: () => LOGO_REVEAL_DELAY, duration: 0.9, ease: "power2.inOut" });

	// Parks at the end of #contact (dock-park.js), as on the case studies
	initDockPark(dock, main);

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
// As the hero lands, one timeline plays, each step overlapping the last (Jason, 2026-12-11):
//   1. "Hire a" slides in from the left as the orange ring draws itself round it from its thick end
//   2. with it, "My solution / is simple." ticks over to "Product Designer / Who Codes!" (a departure
//      board: its characters drop out of their masks, the title's drop in from above, each a stagger behind the last)
//   3. halfway through the ticker, the underline wipes in under "Who Codes!"
//   4. a beat after it's done, the logo, the tagline and the skill cards (introRevealEnd: uspRevealDelay waits for it)
// Scrolling back into the zoom runs it all back in reverseTime.
// The ring's mask stroke has pathLength 1 (section-screen.astro): dash offset 1 hides it all, 0 shows it all. Tweened
// as the SVG attribute: as CSS, GSAP rounds px to whole numbers, so 1 → 0 would snap
// Hidden at 1.02, not 1: at 1 the dash still ends on the path's start, and its round cap shows there as a dot
const RING_HIDDEN = { attr: { "stroke-dashoffset": 1.02 } };
const RING_SHOWN = { attr: { "stroke-dashoffset": 0 } };
const UNDERLINE_HIDDEN = { clipPath: "inset(0% 100% 0% 0%)" };
const UNDERLINE_SHOWN = { clipPath: "inset(0% 0% 0% 0%)" };
// "Hire a": from a little to the left, wiped in from its left edge as it comes (room above and below for the glyphs)
const HIRE_HIDDEN = { xPercent: -35, clipPath: "inset(-30% 100% -30% -10%)" };
const HIRE_SHOWN = { xPercent: 0, clipPath: "inset(-30% -10% -30% -10%)" };
const INTRO_ACCENTS = {
	hire: { duration: 0.8, ease: "power3.out" },
	ring: { duration: 0.9, ease: "power2.inOut" },
	underline: { duration: 0.8, ease: "power2.out" },
	beat: 0.4, // s held after the underline before the logo, tagline and cards
	playDelay: 0.2, // s after the hand-off
	reverseTime: 0.2 // s to run back from fully shown (less from part way)
};
// Slowed by about half again (Jason, 2026-12-13): was out 0.5, in 0.65, inAt 0.4, stagger 0.012
const INTRO_TICKER = {
	out: { duration: 0.75, ease: "expo.in" },
	in: { duration: 1, ease: "expo.out" },
	inAt: 0.6, // s in: the title's first letters start in as the last of the old copy leave
	stagger: 0.018
};
let introRevealEnd = 0; // s after the hand-off that step 4 starts: the tagline, logo and cards wait for it

function initIntroAccents(splitReady) {
	const lines = [...document.querySelectorAll(".intro-title__line[split-text]")];
	const solution = document.querySelector(".intro-solution");
	const solutionLines = [...document.querySelectorAll(".intro-solution__line[split-text]")];
	const hireA = document.querySelector(".intro-title__hire");
	const ring = document.querySelector(".intro-title__ring-draw");
	const underline = document.querySelector(".intro-title__underline");
	// Hide .intro-solution in CSS to go back to the title on the laptop's screen. Decided once, as the splits are
	const ticks = !!solution && getComputedStyle(solution).display !== "none";

	if (hireA) gsap.set(hireA, HIRE_HIDDEN);
	if (ring) gsap.set(ring, RING_HIDDEN);
	if (underline) gsap.set(underline, UNDERLINE_HIDDEN);

	// Built once the lines are split, as their characters go into it. Kept in a variable, not resolved from a promise:
	// a timeline is a thenable, so a promise would wait for it to finish playing.
	let tl = null;
	let wantOn = false; // the hand-off's state, for if it comes before the split
	let pending = null;
	const apply = () => {
		if (!tl) return;
		pending?.kill();
		if (wantOn) pending = gsap.delayedCall(INTRO_ACCENTS.playDelay, () => tl.timeScale(1).play());
		else tl.timeScale(tl.duration() / INTRO_ACCENTS.reverseTime).reverse();
	};
	splitReady.then(() => {
		tl = gsap.timeline({ paused: true });
		// 1. The badge
		if (hireA) tl.fromTo(hireA, HIRE_HIDDEN, { ...HIRE_SHOWN, ...INTRO_ACCENTS.hire }, 0);
		if (ring) tl.fromTo(ring, RING_HIDDEN, { ...RING_SHOWN, ...INTRO_ACCENTS.ring }, 0);
		const tickerAt = 0; // with the badge
		// 2. The ticker. The characters the splits made: their own ticker tweens (split-text.js) are left unplayed
		const charsOf = (els) => els.flatMap((el) => getSplitTween(el)?.targets() ?? []);
		const oldChars = ticks ? charsOf(solutionLines) : [];
		const newChars = ticks ? charsOf(lines) : [];
		let underlineAt = tickerAt;
		if (oldChars.length && newChars.length) {
			const { out, in: into, inAt, stagger } = INTRO_TICKER;
			tl.fromTo(oldChars, { yPercent: 0 }, { yPercent: 130, ...out, stagger }, tickerAt);
			// fromTo renders its start now: the title's letters wait above their masks until the hand-off
			tl.fromTo(newChars, { yPercent: -130 }, { yPercent: 0, ...into, stagger }, tickerAt + inAt);
			underlineAt = tickerAt + (tl.duration() - tickerAt) / 2;
		}
		// 3. The underline
		if (underline) tl.to(underline, { ...UNDERLINE_SHOWN, ...INTRO_ACCENTS.underline }, underlineAt);
		// 4. The rest, a beat after it all, timed from here (uspRevealDelay)
		introRevealEnd = INTRO_ACCENTS.playDelay + tl.duration() + INTRO_ACCENTS.beat;
		introAccentsEnd = INTRO_ACCENTS.playDelay + tl.duration(); // the phone hold waits for this (introLockTime)
		apply();
	});

	// As the hero lands (on phones, the push into the intro done), not at the spin's end: the new copy stays on the
	// screen all through the zoom. Without the new copy, as #screen takes over at the spin's end, as it used to
	(ticks ? onHeroActiveChange : onHandOffChange)((on) => {
		wantOn = on;
		apply();
	});
	if (ticks && heroActive) {
		wantOn = true;
		apply();
	}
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
	// Phones: the mark is an inline block above the copy (_mobile.scss), not a backdrop, so it stays put
	if (isPhone()) return;
	const { from, to, start, end, scrub } = VALUES_PARALLAX;
	gsap.fromTo(logo, { yPercent: from }, {
		yPercent: to, ease: "none",
		scrollTrigger: { trigger: logo.parentElement, start, end, scrub, invalidateOnRefresh: true }
	});
}

// ─── Hero reveal ────────────────────────────────────────────────────────
const INTRO_SNAP_VH = 30; // snap window either side of #intro's resting point
// Desktop: the spin is the whole scrub span and ends with the screen filling the window, zoom included
// (laptopSpinFills). Phones: the spin owns the first half, then the zoom phase grows the screen to full size.
const SPIN_END = 0.5; // phones
const SPIN_FILLS_END = 0.96; // wide windows (laptopSpinFills): the spin's landed by here, ahead of the hand-off
const ZOOM_START = 0.55; // phones: #laptop scale-up and #screen growth, from here to the end
const H1_DURATION = 0.2; // h1 split reveal, scrubbed in onUpdate
const H1_START = 0.52; // starts right as the spin finishes
// Phones: past laptopPushFrom() the zoom's push (screen growing down over the keyboard) isn't scrubbed. Crossing
// into it plays it through to the hand-off and jumps the scroll there; scrolling back up out of the hand-off plays
// it back to the strip. So it can't be left half done.
// Same length both ways, wherever the scroll hands over
const PUSH_IN = { duration: 0.8, ease: "power2.out" }; // out, not inOut: it takes over mid-scroll, already moving
const PUSH_OUT = { duration: 0.8, ease: "power2.inOut" };

function initHeroReveal() {
	const hero = document.querySelector("#hero");
	if (!hero) return;
	const h1 = document.querySelector("#h1");
	const main = document.querySelector("#main");

	// The push, when it's playing or played: "in" (to the hand-off) or "out" (back to the strip). null: scrubbed.
	let push = null;
	const pushProxy = { zoom: 0 };
	let pushTween = null;
	let last = null;
	let shown = 0; // the zoom last shown, so a push starts from wherever the laptop actually is

	const playPush = (to, pushFrom) => {
		debug(`push ${to}  lockWanted ${introLockWanted()}`);
		push = to;
		pushTween?.kill();
		pushTween = gsap.to(pushProxy, {
			zoom: to === "in" ? 1 : pushFrom,
			...(to === "in" ? PUSH_IN : PUSH_OUT),
			onUpdate: () => last && !heroGone && update(last),
			onComplete: () => {
				pushTween = null;
				if (last && !heroGone) update(last);
			}
		});
		// Held there from now until the reveals are done (the hand-off restarts the timer)
		if (to === "in" && introLockWanted()) {
			lockScroll(PUSH_IN.duration + introLockTime());
			capScroll(true);
		} else if (to === "out") capScroll(false);
		// Into the hand-off: the scroll goes there too (the push holds still on the way, so the jump doesn't show)
		if (to === "in" && !navGlide && window.scrollY < mainActiveY()) {
			if (lenis) lenis.scrollTo(mainActiveY(), { immediate: true, force: true });
			else window.scrollTo(0, mainActiveY());
		}
	};

	function update(self) {
		last = self;
		if (laptopSpinFills()) {
			// One move, spin and zoom together, landed by SPIN_FILLS_END of the scroll. #screen, fitted to the open
			// screen there, comes out a hair small (.994 at 1440 × 900), so the zoom takes it (and the laptop with it)
			// on to full size over the rest, ready for the hand-off at the end. Both used to land on the hand-off,
			// where the scroll easing in short of it left the screen small, then snapped it to full size
			const done = self.progress >= 1;
			setLaptopSpinProgress(Math.min(self.progress / SPIN_FILLS_END, 1));
			setHandedOff(done);
			setLaptopZoomProgress(done ? 1 : gsap.utils.clamp(0, 1, (self.progress - SPIN_FILLS_END) / (1 - SPIN_FILLS_END)));
			hero.classList.toggle("is-zoomed", done);
			main?.classList.toggle("active", done);
			setHeroActive(done);
			if (done && !navGlide) requestAnimationFrame(removeHero);
			return;
		}
		setLaptopSpinProgress(Math.min(self.progress / SPIN_END, 1));
		setHandedOff(self.progress >= SPIN_END);
		const scrolled = gsap.utils.clamp(0, 1, (self.progress - ZOOM_START) / (1 - ZOOM_START));
		const pushFrom = laptopPushFrom();
		let zoom = scrolled;
		if (pushFrom === null || scrolled <= pushFrom) {
			// Scrubbed. An "out" still playing finishes first, so it doesn't snap.
			if (push === "in" || (push === "out" && !pushTween)) {
				pushTween?.kill();
				pushTween = null;
				push = null;
			}
			if (push === "out") zoom = pushProxy.zoom;
		} else {
			// Down (or already at the hand-off): play in. Up: play back out.
			// While the scroll is held (lockScroll), an "in" stays in: the only scrolling up then is the hold (or the
			// cut, capScroll) putting the scroll back to the rest, which isn't the visitor heading back out
			const held = scrollLock && push === "in";
			const want = held || self.progress >= 1 || self.direction > 0 ? "in" : self.direction < 0 ? "out" : push ?? "in";
			if (push === null) pushProxy.zoom = shown;
			if (want !== push) playPush(want, pushFrom);
			zoom = pushProxy.zoom;
		}
		shown = zoom;
		setLaptopZoomProgress(zoom);
		hero.classList.toggle("is-zoomed", zoom >= 1); // #hero is fully behind the DOM screen, stop painting it
		// Looked up fresh each time. SplitText's onSplit can resolve late (font loading)
		getSplitTween(h1)?.progress(gsap.utils.clamp(0, 1, (self.progress - H1_START) / H1_DURATION));

		// The hand-off waits for a playing push to land
		const isActive = self.progress >= 1 && zoom >= 1;
		main?.classList.toggle("active", isActive);
		setHeroActive(isActive);
		if (isActive && !navGlide) requestAnimationFrame(removeHero); // out of the trigger's own update
	}

	// Once landed, the hero goes for good: there's no running it back. The 200vh it scrolled over goes with it
	// (html.hero-gone, _global.scss), so the intro is the top of the page, and the scroll moves up by the same
	// amount, so nothing on screen moves.
	const removeHero = () => {
		if (heroGone) return;
		debug("hero gone");
		// Momentum can carry it a little on. Not while the intro is held (lockScroll): it lands on the rest, and stays
		const past = scrollLock ? 0 : Math.max(0, window.scrollY - mainActiveY());
		heroGone = true;
		// A push landing this frame would otherwise call update once more from its onComplete, with the killed
		// trigger's progress now 0, undoing the hand-off (heroActive off, a blank screen)
		pushTween?.kill();
		pushTween = null;
		heroTimeline.scrollTrigger?.kill();
		heroSnap.kill();
		document.documentElement.classList.add("hero-gone");
		// The landing is what the reveal is timed from: restart the hold here, in case it was started earlier.
		// The cut moves to the new rest, the top (mainActiveY is 0 now heroGone is set): the page shrinks under the
		// scroll, which takes it to the top even mid-momentum, where a scroll reset wouldn't
		if (introLockWanted()) lockScroll(introLockTime());
		if (scrollLock) capScroll(true);
		if (lenis) lenis.scrollTo(past, { immediate: true, force: true });
		else window.scrollTo(0, past);
		ScrollTrigger.refresh();
		// The same snap back to the intro's rest, now the top
		landedSnap = ScrollTrigger.create({
			start: 0,
			end: () => window.innerHeight * (INTRO_SNAP_VH / 100),
			snap: { snapTo: [0], duration: { min: 0.2, max: 0.6 }, delay: 0.1, ease: "power1.inOut" }
		});
	};

	finishHero = removeHero;

	// The logo's reset (resetHero): the hero back, closed, at the top, as on arrival. Its triggers are rebuilt, and
	// the scrubbed state (spin, zoom, hand-off, title) put back to 0
	let landedSnap = null;
	resetHero = () => {
		scrollLock?.progress(1); // lets the phone hold go now
		landedSnap?.kill();
		landedSnap = null;
		heroGone = false;
		resetHeroCopy(); // swiped off by the button, if that's how it left
		document.documentElement.classList.remove("hero-gone");
		if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
		else window.scrollTo(0, 0);
		pushTween?.kill();
		pushTween = null;
		push = null;
		pushProxy.zoom = 0;
		shown = 0;
		buildTriggers();
		ScrollTrigger.refresh();
		update({ progress: 0, direction: -1 });
	};

	let heroTimeline, heroSnap;
	const buildTriggers = () => {
		heroTimeline = gsap.timeline({
			scrollTrigger: {
				trigger: hero,
				start: "top top",
				end: () => "+=" + window.innerHeight * 2, // progress 1 at 200vh, matching #intro's scroll-margin-top
				scrub: 1,
				onUpdate: update
			}
		});

		// #intro #screen is posed by laptop-3d.js from the same spin progress, so it can't drift from the model.
		// Snap back to #intro's resting point (hero top + 200vh) from up to INTRO_SNAP_VH past it.
		// Past side only. Snapping from below auto-played the end of the zoom. Separate trigger so it can run past the timeline.
		heroSnap = ScrollTrigger.create({
			trigger: hero,
			start: () => "top+=" + window.innerHeight * 2 + " top",
			end: () => "+=" + window.innerHeight * (INTRO_SNAP_VH / 100),
			invalidateOnRefresh: true,
			snap: { snapTo: [0], duration: { min: 0.2, max: 0.6 }, delay: 0.1, ease: "power1.inOut" }
		});
	};
	buildTriggers();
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
function smoothScrollTo(destY, { cap = false, duration: fixed, easing = easeInOutCubic, onComplete } = {}) {
	const startY = window.scrollY;
	const travel = Math.abs(destY - startY) / SCROLL_SPEED;
	const duration = fixed ?? (cap ? Math.min(Math.max(travel, SCROLL_DURATION_MIN), SCROLL_DURATION_MAX) : Math.max(travel, SCROLL_DURATION_MIN));

	// Lenis owns the eased scroll when active. Its own scrollTo avoids fighting it
	if (lenis) return lenis.scrollTo(destY, { duration, easing, onComplete });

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
		onComplete: () => {
			root.style.scrollBehavior = prevScrollBehavior;
			onComplete?.();
		}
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
// Once it's gone (initHeroReveal), the top of the page.
let heroGone = false;
// A link's glide from the hero to a section further down (glideTo). It runs straight through the hand-off: no jump
// to the intro's rest, no hold, and the hero isn't removed until it lands (removing it moves the scroll)
let navGlide = false;
let finishHero = null; // initHeroReveal's removeHero
let resetHero = null; // and its undo, for the logo
function mainActiveY() {
	if (heroGone) return 0;
	const hero = document.querySelector("#hero");
	const heroTop = hero ? hero.getBoundingClientRect().top + window.scrollY : 0;
	return clampY(heroTop + window.innerHeight * 2);
}

// data-scroll-to picks a landing point that isn't just the target's own top. "intro-copy": INTRO_SCROLL_VH past
// #main.active, where the intro title and tagline sit centred and #usp's copy has revealed (initUspReveal).
const LANDINGS = {
	"main-active": () => mainActiveY(),
	"intro-copy": () => clampY(mainActiveY() + (introFits() ? 0 : window.innerHeight * INTRO_SCROLL_VH / 100))
};
const linkDestY = (link, section) => (LANDINGS[link.dataset.scrollTo] || (() => sectionDestY(section)))();

// ─── "Simple solution" anchor scroll ───────────────────────────────────
// From the button, the hero's logo or the laptop itself, the hero's copy swipes off first, row by row from the top, each sliding left
// as it wipes out from its right edge; then the laptop opens on a slower glide
// (Jason, 2026-12-13: it went straight into the spin, the lid half open before you'd taken it in).
// Clip and transform only: laptop-3d.js owns the copy's opacity (the phone zoom fades it)
const HERO_COPY = "#hero .hero__top, #hero .hero__heading, #hero .hero__scroll, #hero .hero__id";
const HERO_EXIT = {
	shift: 0.06, // of the viewport width, leftwards
	duration: 0.55,
	stagger: 0.08,
	ease: "power3.in",
	overlap: 0.15 // s before the last row is gone that the scroll sets off
};
const HERO_OPEN_DURATION = 3.2; // s, the glide after the swipe
const HERO_COPY_SHOWN = { x: 0, clipPath: "inset(-20% -20% -20% -20%)" };

let heroExit = null;
function resetHeroCopy() {
	heroExit?.kill();
	heroExit = null;
	gsap.set(HERO_COPY, { clearProps: "transform,clipPath" });
}

function swipeHeroThenOpen() {
	if (heroExit) return; // already on its way
	if (heroGone || window.scrollY > 4 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return scrollToMainActive();
	const { shift, duration, stagger, ease, overlap } = HERO_EXIT;
	const rows = gsap.utils.toArray(HERO_COPY);
	heroExit = gsap.timeline();
	heroExit.fromTo(rows, HERO_COPY_SHOWN, {
		x: () => -window.innerWidth * shift,
		clipPath: "inset(-20% 100% -20% -20%)",
		duration, stagger, ease
	});
	heroExit.call(() => smoothScrollTo(mainActiveY(), { duration: HERO_OPEN_DURATION, easing: easeInOutSine }), null, heroExit.duration() - overlap);
}

function initSimpleSolutionScroll() {
	// The hero's logo goes there too
	document.querySelectorAll("#simple-solution, .hero__logo-link").forEach((el) => el.addEventListener("click", (e) => {
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // new tab / window stays a real link
		e.preventDefault();
		// Through the hero reveal to #main.active. href stays for no-JS and middle-click
		swipeHeroThenOpen();
	}));
}

const scrollToMainActive = () => smoothScrollTo(mainActiveY(), { duration: HERO_SCROLL_DURATION, easing: easeInOutSine });

// ─── Header nav anchor scroll ──────────────────────────────────────────
// #hero-nav links to on-page sections glide there via Lenis instead of jumping. data-scroll="skip" links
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

// A link's scroll to a section. From the hero it's a nav glide (navGlide): once it lands (or after its time, if a
// wheel or touch took over and Lenis never finished it) the hero goes, as it would have on landing by hand
function glideTo(destY, { skip = false } = {}) {
	if (heroGone || destY < mainActiveY()) return skip ? skipTo(destY) : smoothScrollTo(destY, { cap: true });
	navGlide = true;
	let done = false;
	const land = () => {
		if (done) return;
		done = true;
		clearTimeout(fallback);
		// Still flagged while it goes, so removeHero keeps the scroll where it is rather than holding the intro
		if (document.querySelector("#main")?.classList.contains("active")) finishHero?.();
		navGlide = false;
	};
	// Wall-clock, not gsap.delayedCall: GSAP's clock jumps ahead after frames it didn't get to draw, firing it early
	const fallback = setTimeout(land, (SCROLL_DURATION_MAX + 0.5) * 1000);
	const glide = () => smoothScrollTo(destY, { cap: true, onComplete: land });
	if (!skip || destY - window.scrollY <= window.innerHeight) return glide();
	const cutY = destY - window.innerHeight;
	if (lenis) lenis.scrollTo(cutY, { immediate: true, force: true });
	else window.scrollTo(0, cutY);
	// A frame on: the cut's own scroll event, arriving after a glide started in the same frame, cancelled it
	requestAnimationFrame(() => requestAnimationFrame(glide));
}

// On the homepage the logo resets the site to the hero, the closed laptop at the top before it spins: a quick fade
// out, the hero put back (resetHero), and in again. Not a reload, which would rerun the preloader.
const HOME_FADE = 0.3;
function initHomeLink() {
	const home = document.querySelector("#brand-mark");
	if (!home || !document.querySelector("#hero")) return;
	let busy = false;
	home.addEventListener("click", (e) => {
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // new tab / window stays a real link
		e.preventDefault();
		if (busy) return;
		busy = true;
		const page = document.body;
		gsap.to(page, {
			opacity: 0,
			duration: HOME_FADE,
			ease: "power1.in",
			onComplete: () => {
				resetHero?.();
				gsap.to(page, {
					opacity: 1,
					duration: HOME_FADE * 1.5,
					ease: "power1.out",
					delay: 0.05,
					clearProps: "opacity", // any opacity makes body a backdrop root, blanking the glass
					onComplete: () => { busy = false; }
				});
			}
		});
	});
}

// Deep links whose landing isn't the section's own top (as the dock's data-scroll-to)
const HASH_LANDINGS = { "#intro": "intro-copy" };

function initNavScroll() {
	// The header's "Let's connect" Email pill too (data-scroll="skip", as Contact)
	document.querySelectorAll('#hero-nav a[href^="#"], #screen .header .connect a[href^="#"]').forEach((link) => {
		const section = document.querySelector(link.getAttribute("href"));
		if (!section) return;
		link.addEventListener("click", (e) => {
			e.preventDefault();
			glideTo(linkDestY(link, section), { skip: link.dataset.scroll === "skip" });
		});
	});
}

// ─── Entry point ────────────────────────────────────────────────────────
export function initScrollControls() {
	if (typeof gsap === "undefined" || typeof ScrollTrigger === "undefined") {
		console.warn("Scroll controls: GSAP or ScrollTrigger not loaded");
		return;
	}
	gsap.registerPlugin(ScrollTrigger);

	initSmoothScroll();
	initDebug();
	const splitReady = initTextSplit();
	initPreloader({ lenis, splitReady });
	initHeroReveal();
	initScrollStages(splitReady);
	initDock();
	initIntroAccents(splitReady);
	initFooterParallax(document.querySelector("#main"));
	initValuesParallax();
	initSimpleSolutionScroll();
	initNavScroll();
	initHomeLink();
	onLaptopClick(swipeHeroThenOpen); // as the button: the copy swipes off, then the slower open
	initCustomCursor();
	initPageExit({ lenis });

	// layout.astro stashes and strips any deep-link hash so we land at scrollY 0 first. Jump there
	// ourselves once splitting (and the fonts it waits on) is done, so every trigger measures its natural width.
	splitReady.then(() => {
		requestAnimationFrame(() => requestAnimationFrame(() => {
			ScrollTrigger.refresh();
			const hash = window.__pendingHash;
			const landing = LANDINGS[HASH_LANDINGS[hash]];
			const section = !landing && hash && document.querySelector(hash);
			const y = landing ? landing() : section ? sectionDestY(section) : null;
			if (y !== null) {
				if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
				else window.scrollTo(0, y);
			}
			// Hand #brand-mark back to the page's own state (layout.astro) once it shows it the same way: the hero
			// handed over (body.hero-active) and header-invert.js has measured the band behind it. A frame early
			// and it blinks dark. Waits for the hand-off however long it takes: let go before it, the logo, dock and
			// "Let's connect" were hidden again and wiped back in (maskRevealOnHeroActive). Then gives up on the band
			// after ~1s, so a section without a dark band can't hold it
			const root = document.documentElement;
			const logo = document.getElementById("brand-mark");
			let frames = 0;
			const release = () => {
				const active = document.body.classList.contains("hero-active");
				const settled = active && parseFloat(logo?.style.getPropertyValue("--inv-b")) > 0;
				if ((settled && ++frames > 2) || (active && frames++ > 60)) root.classList.remove("is-arriving");
				else requestAnimationFrame(release);
			};
			if (root.classList.contains("is-arriving")) requestAnimationFrame(release);
		}));
	});
}
