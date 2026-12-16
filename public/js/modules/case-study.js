import { initCustomCursor } from "/jslucas/js/modules/custom-cursor.js";
import { initFooterParallax } from "/jslucas/js/modules/footer-parallax.js";
import { initDockPark } from "/jslucas/js/modules/dock-park.js";
import { initHoverTicker } from "/jslucas/js/modules/split-text.js";

function initShotParallax() {
	if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

	document.querySelectorAll(".cs-shot:not(.cs-shot--static)").forEach((shot) => {
		const media = shot.querySelector(":scope > img, :scope > video");
		if (!media) return;
		const half = () => (media.offsetHeight - shot.offsetHeight) / 2;

		gsap.fromTo(
			media,
			{ y: () => -half() },
			{
				y: () => half(),
				ease: "none",
				scrollTrigger: {
					trigger: shot,
					start: "top bottom",
					end: "bottom top",
					scrub: true,
					invalidateOnRefresh: true,
				},
			},
		);
	});

	window.addEventListener("load", () => ScrollTrigger.refresh());
}

const PHONE_LAG = { ".cs-phones__left": 0.12, ".cs-phones__right": 0.22 };

function initPhoneParallax() {
	if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
	const phones = document.querySelector(".cs-phones");
	if (!phones) return;
	const travel = () => phones.getBoundingClientRect().bottom + window.scrollY;

	Object.entries(PHONE_LAG).forEach(([selector, lag]) => {
		const phone = phones.querySelector(selector);
		if (!phone) return;
		gsap.fromTo(
			phone,
			{ "--parallax": "0px" },
			{
				"--parallax": () => `${Math.round(travel() * lag)}px`,
				ease: "none",
				scrollTrigger: {
					trigger: phones,
					start: 0,
					end: "bottom top",
					scrub: true,
					invalidateOnRefresh: true,
				},
			},
		);
	});
}

function initSmoothScroll() {
	if (typeof Lenis === "undefined") return null;
	const lenis = new Lenis({ lerp: 0.12, wheelMultiplier: 1.1 });
	lenis.on("scroll", ScrollTrigger.update);
	gsap.ticker.add((time) => lenis.raf(time * 1000));
	gsap.ticker.lagSmoothing(0);
	return lenis;
}

function initInPageLinks(lenis) {
	document.addEventListener("click", (e) => {
		const link = e.target.closest('a[href^="#"]');
		const target = link && link.hash.length > 1 && document.querySelector(link.hash);
		if (!target) return;
		e.preventDefault();
		const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		if (lenis) lenis.scrollTo(target, { immediate: reduced });
		else target.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
		history.replaceState(null, "", link.hash);
	});
}

export function initCaseStudy() {
	gsap.registerPlugin(ScrollTrigger);
	initInPageLinks(initSmoothScroll());
	initCustomCursor();
	initHoverTicker();
	initShotParallax();
	initPhoneParallax();
	initFooterParallax(document.querySelector(".cs-cover"));
	initDockPark(document.querySelector("#dock"), document.querySelector(".cs-cover"));
}
