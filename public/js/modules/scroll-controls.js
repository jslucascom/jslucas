
import { initDockPark } from "/jslucas/js/modules/dock-park.js";
import { setLaptopSpinProgress, setLaptopZoomProgress, laptopPushFrom, laptopSpinFills, onLaptopClick } from "/jslucas/js/modules/laptop-3d.js";
import { initTextSplit, getSplitTween, revealSplitText, hideSplitText } from "/jslucas/js/modules/split-text.js";
import { initCustomCursor } from "/jslucas/js/modules/custom-cursor.js";
import { initPreloader } from "/jslucas/js/modules/preloader.js";
import { initPageExit } from "/jslucas/js/modules/page-exit.js";
import { initFooterParallax } from "/jslucas/js/modules/footer-parallax.js";

let lenis = null;

const PHONE = "(max-width: 1023.98px)";
const DESKTOP = "(min-width: 1024px)";
const isPhone = () => window.matchMedia(PHONE).matches;

function initSmoothScroll() {
	if (typeof Lenis === "undefined") return;
	lenis = new Lenis({ lerp: 0.12, wheelMultiplier: 1.1 });
	lenis.on("scroll", ScrollTrigger.update);
	gsap.ticker.add((time) => lenis.raf(time * 1000));
	gsap.ticker.lagSmoothing(0);
}

let heroActive = false;
const heroActiveListeners = [];
const onHeroActiveChange = (fn) => heroActiveListeners.push(fn);

const MASK_HIDDEN = "inset(-50% 100% -50% -10%)";
const MASK_SHOWN = "inset(-50% -10% -50% -10%)";

function maskRevealOnHeroActive(el, { delay = () => 0, duration = 1, ease = "power3.out" } = {}) {
	onHeroActiveChange((active) => {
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
	document.body.classList.toggle("hero-active", active);
	heroActiveListeners.forEach((fn) => fn(active));
}

const stageScrollDistance = (stage) => stage.offsetHeight - window.innerHeight;

const stageTrigger = (stage, vars = {}) => ({
	trigger: stage,
	start: "top top",
	end: () => "+=" + stageScrollDistance(stage),
	scrub: true,
	invalidateOnRefresh: true,
	...vars
});

const REVEAL_SPAN_VH = 50;
const REVEAL_LEAD_VH = 40;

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
		const start = () => sectionDestY(section) - window.innerHeight * REVEAL_LEAD_VH / 100;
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

const VALUE_RISE_AT_VH = 50;

function initValueCards() {
	const section = document.querySelector("#values");
	const cards = gsap.utils.toArray("#values .value-card__active");
	if (!section || !cards.length) return;
	const mm = gsap.matchMedia();
	mm.add(DESKTOP, () => initValueCardRise(section, cards));
}

function initValueCardRise(section, cards) {
	const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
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

const INTRO_SCROLL_VH = 50;
const USP_REVEAL_DELAY = 0.45;
const INTRO_DOCK_CLEAR = 72;
const INTRO_TOP_CLEAR = 24;

const INTRO_PHONE_FOOT = 36;
const INTRO_HOLD = 0.6;
let introAccentsEnd = 2.4;
const uspRevealDelay = () => Math.max(USP_REVEAL_DELAY, introRevealEnd);
const introLockTime = () => Math.max(introAccentsEnd, uspRevealDelay() + 1.55) + INTRO_HOLD;
const introLockWanted = () => isPhone() && introFits() && !navGlide;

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
		if (capped) ScrollTrigger.refresh();
		window.removeEventListener("scroll", holdY);
		window.removeEventListener("touchmove", refuse);
		window.removeEventListener("wheel", refuse);
		lenis?.start();
	});
}

function capScroll(on) {
	const body = document.body;
	const root = document.documentElement;
	const was = body.style.maxHeight !== "";
	debug(on ? "capped" : "uncapped");
	if (on) {
		body.style.maxHeight = mainActiveY() + window.innerHeight + "px";
		body.style.overflow = "clip";
		root.style.overscrollBehaviorY = "none";
	} else {
		body.style.removeProperty("max-height");
		body.style.removeProperty("overflow");
		root.style.removeProperty("overscroll-behavior-y");
	}
	return was;
}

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

const introFits = () => document.querySelector("#intro")?.classList.contains("intro-fits") ?? false;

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
	document.documentElement.style.setProperty("--usps-rise", gap + "px");
	intro.classList.toggle("intro-fits", gap > 0);
}

function initUspReveal(splitReady) {
	const usp = document.querySelector("#usp");
	const scroller = document.querySelector(".intro-scroll");
	const title = document.querySelector("#h1");
	if (!usp || !scroller || !title) return;
	ScrollTrigger.addEventListener("refreshInit", () => setIntroGap(scroller, usp));
	setIntroGap(scroller, usp);
	const splits = [...usp.querySelectorAll("[split-text]")];
	const setY = gsap.quickSetter(scroller, "y", "px");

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
	if (heroActive) apply(true);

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

const USP_SWIPE = { duration: 0.9, ease: "power3.out", stagger: 0.08 };
const USP_SWIPE_OUT = { duration: 0.3, ease: "power2.in" };
const USP_DESKTOP_START = "top 75%";
const USP_RISE = 160;
const HERO_FADE = 0.7;
function initUspSwipe() {
	const cards = gsap.utils.toArray("#usps .usp");
	if (!cards.length) return;
	const root = document.documentElement;
	const off = () => (isPhone() ? { x: () => window.innerWidth, y: 0, opacity: 0 } : { x: 0, y: USP_RISE, opacity: 0 });
	let tween = null, fade = null;
	const play = (on, delay = 0) => {
		tween?.kill();
		tween = on
			? gsap.fromTo(cards, off(), { x: 0, y: 0, opacity: 1, ...USP_SWIPE, delay })
			: gsap.to(cards, { ...off(), ...USP_SWIPE_OUT });
	};
	onHeroActiveChange((on) => {
		fade?.kill();
		root.classList.toggle("hero-fading", on && isPhone());
		if (!isPhone()) return;
		if (on) fade = gsap.delayedCall(HERO_FADE, () => root.classList.remove("hero-fading"));
		play(on, on ? uspRevealDelay() : 0);
	});
	ScrollTrigger.create({
		trigger: "#usps",
		start: USP_DESKTOP_START,
		onEnter: () => !isPhone() && play(true),
		onLeaveBack: () => !isPhone() && play(false)
	});
	if (!heroActive) gsap.set(cards, off());
}

const INSTANT_REVEAL_ATTRS = ["lines-skew-up", "letters-slide-up"];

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
	const usp = document.querySelector("#usp");
	const selector = INSTANT_REVEAL_ATTRS.map((attr) => `[${attr}]`).join(",");
	document.querySelectorAll(selector).forEach((el) => {
		if (usp?.contains(el)) return;
		if (el.closest(".intro-title__badge")) return;
		ScrollTrigger.create({
			trigger: el,
			start: "top 80%",
			onEnter: () => revealSplitText(el),
			onLeaveBack: () => hideSplitText(el)
		});
	});
}

export function scrollToPortfolio() {
	const portfolio = document.querySelector("#portfolio");
	if (!portfolio) return;
	smoothScrollTo(sectionDestY(portfolio));
	portfolio.querySelector(".horizontal-scroll__track")?.scrollTo({ left: 0 });
}

function initHorizontalScrollStage(stage) {
	const row = stage.querySelector(".horizontal-scroll");
	const track = row?.querySelector(".horizontal-scroll__track");
	if (!row || !track) return;

	const scrollDistance = () => {
		const style = getComputedStyle(row);
		return track.scrollWidth - row.clientWidth + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
	};
	const mm = gsap.matchMedia();
	mm.add(DESKTOP, () => {
		initHorizontalScrub(stage, track, scrollDistance);
		return () => stage.style.removeProperty("--scroll-distance");
	});
	initSidewaysScroll(stage, track, scrollDistance);
}

function initHorizontalScrub(stage, track, scrollDistance) {
	const sizeStage = () => stage.style.setProperty("--scroll-distance", scrollDistance() + "px");
	sizeStage();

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

function initSidewaysScroll(stage, track, scrollDistance) {
	const range = () => {
		const start = stage.getBoundingClientRect().top + window.scrollY;
		return [start, start + scrollDistance()];
	};
	const held = (y) => {
		if (isPhone()) return false;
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
		if (e.target.closest?.(".skills__pills") || lenis?.isStopped) return;
		const dx = e.deltaX * (e.deltaMode === 1 ? 16 : 1);
		if (Math.abs(dx) <= Math.abs(e.deltaY)) return;
		if (!held(window.scrollY)) return;
		e.preventDefault();
		e.stopPropagation();
		scrollTo(window.scrollY + dx, true);
	}, { passive: false });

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

const DOCK_LANDED = 0.2;

const LOGO_REVEAL_DELAY = 0.3;

function initDock() {
	const dock = document.querySelector("#dock");
	if (!dock) return;

	const links = [...dock.querySelectorAll(".dock-link")];
	const main = document.querySelector("#main");

	maskRevealOnHeroActive(dock);
	const logo = document.querySelector("#brand-mark");
	if (logo) maskRevealOnHeroActive(logo, { delay: () => LOGO_REVEAL_DELAY, duration: 0.9, ease: "power2.inOut" });
	const connect = document.querySelector("#screen #header-connect");
	if (connect) maskRevealOnHeroActive(connect, { delay: () => LOGO_REVEAL_DELAY, duration: 0.9, ease: "power2.inOut" });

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

const RING_HIDDEN = { attr: { "stroke-dashoffset": 1.02 } };
const RING_SHOWN = { attr: { "stroke-dashoffset": 0 } };
const UNDERLINE_HIDDEN = { clipPath: "inset(0% 100% 0% 0%)" };
const UNDERLINE_SHOWN = { clipPath: "inset(0% 0% 0% 0%)" };
const HIRE_HIDDEN = { xPercent: -35, clipPath: "inset(-30% 100% -30% -10%)" };
const HIRE_SHOWN = { xPercent: 0, clipPath: "inset(-30% -10% -30% -10%)" };
const INTRO_ACCENTS = {
	hire: { duration: 0.8, ease: "power3.out" },
	ring: { duration: 0.9, ease: "power2.inOut" },
	underline: { duration: 0.8, ease: "power2.out" },
	beat: 0.4,
	playDelay: 0.2,
	reverseTime: 0.2
};
const INTRO_TICKER = {
	out: { duration: 0.75, ease: "expo.in" },
	in: { duration: 1, ease: "expo.out" },
	inAt: 0.6,
	stagger: 0.018
};
let introRevealEnd = 0;

function initIntroAccents(splitReady) {
	const lines = [...document.querySelectorAll(".intro-title__line[split-text]")];
	const solution = document.querySelector(".intro-solution");
	const solutionLines = [...document.querySelectorAll(".intro-solution__line[split-text]")];
	const hireA = document.querySelector(".intro-title__hire");
	const ring = document.querySelector(".intro-title__ring-draw");
	const underline = document.querySelector(".intro-title__underline");
	const ticks = !!solution && getComputedStyle(solution).display !== "none";

	if (hireA) gsap.set(hireA, HIRE_HIDDEN);
	if (ring) gsap.set(ring, RING_HIDDEN);
	if (underline) gsap.set(underline, UNDERLINE_HIDDEN);

	let tl = null;
	let wantOn = false;
	let pending = null;
	const apply = () => {
		if (!tl) return;
		pending?.kill();
		if (wantOn) pending = gsap.delayedCall(INTRO_ACCENTS.playDelay, () => tl.timeScale(1).play());
		else tl.timeScale(tl.duration() / INTRO_ACCENTS.reverseTime).reverse();
	};
	splitReady.then(() => {
		tl = gsap.timeline({ paused: true });
		if (hireA) tl.fromTo(hireA, HIRE_HIDDEN, { ...HIRE_SHOWN, ...INTRO_ACCENTS.hire }, 0);
		if (ring) tl.fromTo(ring, RING_HIDDEN, { ...RING_SHOWN, ...INTRO_ACCENTS.ring }, 0);
		const tickerAt = 0;
		const charsOf = (els) => els.flatMap((el) => getSplitTween(el)?.targets() ?? []);
		const oldChars = ticks ? charsOf(solutionLines) : [];
		const newChars = ticks ? charsOf(lines) : [];
		let underlineAt = tickerAt;
		if (oldChars.length && newChars.length) {
			const { out, in: into, inAt, stagger } = INTRO_TICKER;
			tl.fromTo(oldChars, { yPercent: 0 }, { yPercent: 130, ...out, stagger }, tickerAt);
			tl.fromTo(newChars, { yPercent: -130 }, { yPercent: 0, ...into, stagger }, tickerAt + inAt);
			underlineAt = tickerAt + (tl.duration() - tickerAt) / 2;
		}
		if (underline) tl.to(underline, { ...UNDERLINE_SHOWN, ...INTRO_ACCENTS.underline }, underlineAt);
		introRevealEnd = INTRO_ACCENTS.playDelay + tl.duration() + INTRO_ACCENTS.beat;
		introAccentsEnd = INTRO_ACCENTS.playDelay + tl.duration();
		apply();
	});

	(ticks ? onHeroActiveChange : onHandOffChange)((on) => {
		wantOn = on;
		apply();
	});
	if (ticks && heroActive) {
		wantOn = true;
		apply();
	}
}

const VALUES_PARALLAX = {
	from: 40,
	to: -40,
	start: "top bottom",
	end: "bottom top",
	scrub: 0.6
};

function initValuesParallax() {
	const logo = document.querySelector(".values-logo");
	if (!logo || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
	if (isPhone()) return;
	const { from, to, start, end, scrub } = VALUES_PARALLAX;
	gsap.fromTo(logo, { yPercent: from }, {
		yPercent: to, ease: "none",
		scrollTrigger: { trigger: logo.parentElement, start, end, scrub, invalidateOnRefresh: true }
	});
}

const INTRO_SNAP_VH = 30;
const SPIN_END = 0.5;
const SPIN_FILLS_END = 0.96;
const ZOOM_START = 0.55;
const H1_DURATION = 0.2;
const H1_START = 0.52;
const PUSH_IN = { duration: 0.8, ease: "power2.out" };
const PUSH_OUT = { duration: 0.8, ease: "power2.inOut" };

function initHeroReveal() {
	const hero = document.querySelector("#hero");
	if (!hero) return;
	const h1 = document.querySelector("#h1");
	const main = document.querySelector("#main");

	let push = null;
	const pushProxy = { zoom: 0 };
	let pushTween = null;
	let last = null;
	let shown = 0;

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
		if (to === "in" && introLockWanted()) {
			lockScroll(PUSH_IN.duration + introLockTime());
			capScroll(true);
		} else if (to === "out") capScroll(false);
		if (to === "in" && !navGlide && window.scrollY < mainActiveY()) {
			if (lenis) lenis.scrollTo(mainActiveY(), { immediate: true, force: true });
			else window.scrollTo(0, mainActiveY());
		}
	};

	function update(self) {
		last = self;
		if (laptopSpinFills()) {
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
			if (push === "in" || (push === "out" && !pushTween)) {
				pushTween?.kill();
				pushTween = null;
				push = null;
			}
			if (push === "out") zoom = pushProxy.zoom;
		} else {
			const held = scrollLock && push === "in";
			const want = held || self.progress >= 1 || self.direction > 0 ? "in" : self.direction < 0 ? "out" : push ?? "in";
			if (push === null) pushProxy.zoom = shown;
			if (want !== push) playPush(want, pushFrom);
			zoom = pushProxy.zoom;
		}
		shown = zoom;
		setLaptopZoomProgress(zoom);
		hero.classList.toggle("is-zoomed", zoom >= 1);
		getSplitTween(h1)?.progress(gsap.utils.clamp(0, 1, (self.progress - H1_START) / H1_DURATION));

		const isActive = self.progress >= 1 && zoom >= 1;
		main?.classList.toggle("active", isActive);
		setHeroActive(isActive);
		if (isActive && !navGlide) requestAnimationFrame(removeHero);
	}

	const removeHero = () => {
		if (heroGone) return;
		debug("hero gone");
		const past = scrollLock ? 0 : Math.max(0, window.scrollY - mainActiveY());
		heroGone = true;
		pushTween?.kill();
		pushTween = null;
		heroTimeline.scrollTrigger?.kill();
		heroSnap.kill();
		document.documentElement.classList.add("hero-gone");
		if (introLockWanted()) lockScroll(introLockTime());
		if (scrollLock) capScroll(true);
		if (lenis) lenis.scrollTo(past, { immediate: true, force: true });
		else window.scrollTo(0, past);
		ScrollTrigger.refresh();
		landedSnap = ScrollTrigger.create({
			start: 0,
			end: () => window.innerHeight * (INTRO_SNAP_VH / 100),
			snap: { snapTo: [0], duration: { min: 0.2, max: 0.6 }, delay: 0.1, ease: "power1.inOut" }
		});
	};

	finishHero = removeHero;

	let landedSnap = null;
	resetHero = () => {
		scrollLock?.progress(1);
		landedSnap?.kill();
		landedSnap = null;
		heroGone = false;
		resetHeroCopy();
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
				end: () => "+=" + window.innerHeight * 2,
				scrub: 1,
				onUpdate: update
			}
		});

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

const SCROLL_SPEED = 660;
const SCROLL_DURATION_MIN = 0.3;
const SCROLL_DURATION_MAX = 1.8;
const HERO_SCROLL_DURATION = 2.4;
const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;

const clampY = (y) => Math.max(0, Math.min(y, document.documentElement.scrollHeight - window.innerHeight));

const easeInOutCubic = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

function smoothScrollTo(destY, { cap = false, duration: fixed, easing = easeInOutCubic, onComplete } = {}) {
	const startY = window.scrollY;
	const travel = Math.abs(destY - startY) / SCROLL_SPEED;
	const duration = fixed ?? (cap ? Math.min(Math.max(travel, SCROLL_DURATION_MIN), SCROLL_DURATION_MAX) : Math.max(travel, SCROLL_DURATION_MIN));

	if (lenis) return lenis.scrollTo(destY, { duration, easing, onComplete });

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

function documentTop(el) {
	let y = 0;
	for (let node = el; node; node = node.offsetParent) y += node.offsetTop;
	return y;
}

function sectionDestY(section) {
	const scrollMarginTop = parseFloat(getComputedStyle(section).scrollMarginTop) || 0;
	return clampY(documentTop(section) - scrollMarginTop);
}

let heroGone = false;
let navGlide = false;
let finishHero = null;
let resetHero = null;
function mainActiveY() {
	if (heroGone) return 0;
	const hero = document.querySelector("#hero");
	const heroTop = hero ? hero.getBoundingClientRect().top + window.scrollY : 0;
	return clampY(heroTop + window.innerHeight * 2);
}

const LANDINGS = {
	"main-active": () => mainActiveY(),
	"intro-copy": () => clampY(mainActiveY() + (introFits() ? 0 : window.innerHeight * INTRO_SCROLL_VH / 100))
};
const linkDestY = (link, section) => (LANDINGS[link.dataset.scrollTo] || (() => sectionDestY(section)))();

const HERO_COPY = "#hero .hero__top, #hero .hero__heading, #hero .hero__scroll, #hero .hero__id";
const HERO_EXIT = {
	shift: 0.06,
	duration: 0.55,
	stagger: 0.08,
	ease: "power3.in",
	overlap: 0.15
};
const HERO_OPEN_DURATION = 3.2;
const HERO_COPY_SHOWN = { x: 0, clipPath: "inset(-20% -20% -20% -20%)" };

let heroExit = null;
function resetHeroCopy() {
	heroExit?.kill();
	heroExit = null;
	gsap.set(HERO_COPY, { clearProps: "transform,clipPath" });
}

function swipeHeroThenOpen() {
	if (heroExit) return;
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
	document.querySelectorAll("#simple-solution, .hero__logo-link").forEach((el) => el.addEventListener("click", (e) => {
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
		e.preventDefault();
		swipeHeroThenOpen();
	}));
}

const scrollToMainActive = () => smoothScrollTo(mainActiveY(), { duration: HERO_SCROLL_DURATION, easing: easeInOutSine });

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

function glideTo(destY, { skip = false } = {}) {
	if (heroGone || destY < mainActiveY()) return skip ? skipTo(destY) : smoothScrollTo(destY, { cap: true });
	navGlide = true;
	let done = false;
	const land = () => {
		if (done) return;
		done = true;
		clearTimeout(fallback);
		if (document.querySelector("#main")?.classList.contains("active")) finishHero?.();
		navGlide = false;
	};
	const fallback = setTimeout(land, (SCROLL_DURATION_MAX + 0.5) * 1000);
	const glide = () => smoothScrollTo(destY, { cap: true, onComplete: land });
	if (!skip || destY - window.scrollY <= window.innerHeight) return glide();
	const cutY = destY - window.innerHeight;
	if (lenis) lenis.scrollTo(cutY, { immediate: true, force: true });
	else window.scrollTo(0, cutY);
	requestAnimationFrame(() => requestAnimationFrame(glide));
}

const HOME_FADE = 0.3;
function initHomeLink() {
	const home = document.querySelector("#brand-mark");
	if (!home || !document.querySelector("#hero")) return;
	let busy = false;
	home.addEventListener("click", (e) => {
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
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
					clearProps: "opacity",
					onComplete: () => { busy = false; }
				});
			}
		});
	});
}

const HASH_LANDINGS = { "#intro": "intro-copy" };

function initNavScroll() {
	document.querySelectorAll('#hero-nav a[href^="#"], #screen .header .connect a[href^="#"]').forEach((link) => {
		const section = document.querySelector(link.getAttribute("href"));
		if (!section) return;
		link.addEventListener("click", (e) => {
			e.preventDefault();
			glideTo(linkDestY(link, section), { skip: link.dataset.scroll === "skip" });
		});
	});
}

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
	onLaptopClick(swipeHeroThenOpen);
	initCustomCursor();
	initPageExit({ lenis });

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
