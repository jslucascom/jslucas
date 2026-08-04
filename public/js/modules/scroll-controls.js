/**
 * Central home for this site's GSAP / ScrollTrigger-driven scroll effects.
 * Drives the 3D laptop's spin purely off scroll progress via setLaptopSpinProgress() (laptop-3d.js has no scroll logic of its own).
 */

import { setLaptopSpinProgress } from "/jslucas/js/modules/laptop-3d.js";
import { initTextSplit, getSplitTween, revealSplitText, hideSplitText } from "/jslucas/js/modules/split-text.js";
import { initDock } from "/jslucas/js/modules/nav.js";

// ─── Active section ─────────────────────────────────────────────────────
function initActiveSection() {
	document.querySelectorAll("section[id]").forEach((section) => {
		ScrollTrigger.create({
			trigger: section,
			start: "top top",
			end: "bottom top",
			toggleClass: { targets: section, className: "active" }
		});
	});
}

// ─── Hero reveal ────────────────────────────────────────────────────────
const uspStaggerStepSecs = 0.2;

function revealIntro() {
	document.querySelectorAll("#intro [split-text]").forEach((el) => {
		if (el.id === "h1") return;
		const li = el.closest("#usp > li");
		const delay = li ? [...li.parentElement.children].indexOf(li) * uspStaggerStepSecs : 0;
		revealSplitText(el, { delay });
	});
}

// mirrors revealIntro() — scrolling back up before #main goes active again should hide, not leave revealed
function hideIntro() {
	document.querySelectorAll("#intro [split-text]").forEach((el) => {
		if (el.id !== "h1") hideSplitText(el);
	});
}

function initHeroReveal() {
	const hero = document.querySelector("#hero");
	const h1 = document.querySelector("#h1");
	const main = document.querySelector("#main");
	const screenInner = document.querySelector("#intro .screen-inner");
	const laptopInner = document.querySelector("#laptop-3d-canvas-inner");
	if (!hero) return;

	const SPIN_END = 0.5; // spin owns the first half of #hero's scrub span
	const GROW_DURATION = 0.4; // screenInner's own grow duration
	const H1_DURATION = GROW_DURATION / 2; // h1's reveal takes half as long
	const H1_START = 0.52; // finishes right as the spin does

	let mainActive = false;

	const tl = gsap.timeline({
		scrollTrigger: {
			trigger: hero,
			start: "top top",
			end: () => "+=" + window.innerHeight * 2, // lands progress 1 at 200vh — matches #intro's scroll-margin-top
			scrub: 1,
			onUpdate(self) {
				setLaptopSpinProgress(Math.min(self.progress / SPIN_END, 1));
				// looked up fresh each time, not captured once — SplitText's onSplit can resolve
				// asynchronously (font loading), so an early capture can permanently miss the tween.
				getSplitTween(h1)?.progress(gsap.utils.clamp(0, 1, (self.progress - H1_START) / H1_DURATION));

				const isActive = self.progress >= 1;
				main?.classList.toggle("active", isActive);
				if (isActive !== mainActive) (isActive ? revealIntro : hideIntro)(); // fire once per transition
				mainActive = isActive;
			}
		}
	});

	// ease: "none" throughout — the scrub supplies the smoothing, in both directions, for free.
	if (h1) tl.fromTo(h1, { "--burst-angle": "20deg", "--burst-amount": 0, "--burst-y": "-10vw" }, { "--burst-angle": "0deg", "--burst-amount": 1, "--burst-y": "-17vw", ease: "none", duration: H1_DURATION }, H1_START);
	if (laptopInner) tl.fromTo(laptopInner, { scale: 1 }, { scale: 2.2, ease: "none", duration: 1 - SPIN_END }, SPIN_END);
	if (screenInner) tl.fromTo(screenInner, { scale: .4, y: 120 }, { scale: 1, y: 0, ease: "none", duration: GROW_DURATION }, SPIN_END);
}

// ─── "Simple solution" anchor scroll ───────────────────────────────────
// Native scroll-behavior:smooth measured ~1512px/s here — half that, per Jason's request.
const SIMPLE_SOLUTION_SCROLL_SPEED = 756; // px/sec

function initSimpleSolutionScroll() {
	const link = document.querySelector("#simple-solution");
	const target = link && document.querySelector(link.getAttribute("href"));
	if (!link || !target) return;

	link.addEventListener("click", (e) => {
		e.preventDefault();
		const startY = window.scrollY;
		// #intro sits at scrollY 0 in the DOM (per _section.scss) — its real target comes from
		// scroll-margin-top (-200vh, offsetting for the pinned hero), so factor that in by hand.
		const scrollMarginTop = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
		const destY = target.getBoundingClientRect().top + startY - scrollMarginTop;

		// Passing behavior:"auto" per-call wasn't enough — Chrome still smooths a rapid run of small
		// scrollTo() calls against the root's CSS scroll-behavior, causing a stall-then-snap. Turn it
		// off at the source for the duration of this tween instead.
		const root = document.documentElement;
		const prevScrollBehavior = root.style.scrollBehavior;
		root.style.scrollBehavior = "auto";

		const distance = Math.abs(destY - startY);
		const proxy = { y: startY };
		gsap.to(proxy, {
			y: destY,
			duration: Math.max(distance / SIMPLE_SOLUTION_SCROLL_SPEED, 0.3),
			ease: "power1.inOut",
			onUpdate: () => window.scrollTo(0, proxy.y),
			onComplete: () => { root.style.scrollBehavior = prevScrollBehavior; }
		});
	});
}

// Entry point — call once on DOMContentLoaded.
export function initScrollControls() {
	if (typeof gsap === "undefined" || typeof ScrollTrigger === "undefined") {
		console.warn("Scroll controls: GSAP or ScrollTrigger not loaded");
		return;
	}

	initActiveSection();
	initTextSplit();
	initHeroReveal();
	initDock();
	initSimpleSolutionScroll();
}
