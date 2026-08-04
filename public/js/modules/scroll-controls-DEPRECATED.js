/**
 * Central home for this site's GSAP / ScrollTrigger-driven scroll effects.
 * Owns every "when"/"how long" setting for the 3D laptop's spin stage (laptop-3d.js has none of its own) via setLaptopSpinTarget().
 */

import { setLaptopSpinTarget } from "/jslucas/js/modules/laptop-3d.js";
import { initTextSplit, revealSplitText, hideSplitText } from "/jslucas/js/modules/split-text.js";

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

// ─── #usp column reveal ────────────────────────────────────────────────
const uspStaggerStepSecs = .6; // delay between each li's split-text reveal

function revealUsp() {
	const usp = document.querySelector("#usp");
	if (!usp || !usp.classList.contains("no-split")) return;
	usp.classList.remove("no-split");
	usp.querySelectorAll(":scope > li").forEach((li, index) => {
		const delay = index * uspStaggerStepSecs;
		li.querySelectorAll("[split-text]").forEach((element) => revealSplitText(element, { delay }));
	});
}

function hideUsp() {
	const usp = document.querySelector("#usp");
	if (!usp || usp.classList.contains("no-split")) return;
	usp.classList.add("no-split"); // re-guard so scrolling back down replays the reveal + stagger
	usp.querySelectorAll("[split-text]").forEach((element) => hideSplitText(element));
}

// ─── Hero sequence: spin -> reveal -> grow -> page active, one GSAP timeline ─
// Triggered by the first scroll off the top, or a #simple-solution click. Reverse is a simple fade, not a mirrored replay.
function initHeroSequence() {
	const h1 = document.querySelector("#h1");
	const spinningText = document.querySelector("#intro .spinning-text-container");
	const stickyInner = document.querySelector("#intro .sticky-inner");
	const laptopCanvas = document.querySelector("#laptop-3d-canvas-inner");
	const introScreen = document.querySelector("#intro .screen-inner");
	const page = document.querySelector("#page");

	const spinDurationMs = 1600; // matches laptop-3d.js's own spin duration
	const revealStartSecs = spinDurationMs / 1000 - 0.2; // reveal starts just before the spin visually concludes
	const revealEase = "back.out(1.7)"; // ~ cubic-bezier(0.34, 1.56, 0.64, 1)
	const growEase = "power4.in"; // ~ cubic-bezier(0.64, 0, 0.78, 0)

	let played = false;
	let tl = null;

	function play() {
		if (played) return;
		played = true;

		setLaptopSpinTarget(1, spinDurationMs);
		tl = gsap.timeline();

		// Reveal — spinning-text scales in, h1 splits, all timed against the spin above.
		tl.call(() => {
			if (h1) revealSplitText(h1);
			if (stickyInner) stickyInner.classList.add("revealed");
		}, null, revealStartSecs);
		if (spinningText) tl.fromTo(spinningText, { rotate: 90, scale: 0 }, { rotate: 20, scale: .4, duration: 1.2, ease: revealEase }, revealStartSecs);

		// Grow — canvas scales up; .screen-inner just gets .revealed, its animation is CSS now.
		tl.addLabel("grow");
		if (laptopCanvas) tl.to(laptopCanvas, { scale: 1.5, duration: 1.2, ease: growEase }, "grow");
		tl.call(() => { if (introScreen) introScreen.classList.add("revealed"); }, null, "grow");

		// Page active — straight after grow.
		tl.call(() => {
			if (page) page.classList.add("active");
			revealUsp();
		});
	}

	// Scrapped: a mirrored reverse of the timeline above. This just fades everything back out instead.
	function fadeOut() {
		if (!played) return;
		played = false;

		if (tl) tl.kill();
		setLaptopSpinTarget(0, spinDurationMs);

		const fadeTargets = [spinningText, laptopCanvas].filter(Boolean);
		gsap.to(fadeTargets, {
			opacity: 0,
			duration: .3,
			onComplete: () => gsap.set(fadeTargets, { clearProps: "all" })
		});

		if (h1) hideSplitText(h1);
		if (stickyInner) stickyInner.classList.remove("revealed");
		if (introScreen) introScreen.classList.remove("revealed");
		if (page) page.classList.remove("active");
		hideUsp();
	}

	ScrollTrigger.create({ start: 0, onEnter: play, onLeaveBack: fadeOut });

	const simpleSolution = document.querySelector("#simple-solution");
	if (simpleSolution) simpleSolution.addEventListener("click", play);
}

// Entry point — call once on DOMContentLoaded.
export function initScrollControls() {
	if (typeof gsap === "undefined" || typeof ScrollTrigger === "undefined") {
		console.warn("Scroll controls: GSAP or ScrollTrigger not loaded");
		return;
	}

	initActiveSection();
	initTextSplit();
	initHeroSequence();
}
