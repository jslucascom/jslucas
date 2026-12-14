import { initCustomCursor } from "/jslucas/js/modules/custom-cursor.js";
import { initFooterParallax } from "/jslucas/js/modules/footer-parallax.js";
import { initDockPark } from "/jslucas/js/modules/dock-park.js";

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
	if (typeof Lenis === "undefined") return;
	const lenis = new Lenis({ lerp: 0.12, wheelMultiplier: 1.1 });
	lenis.on("scroll", ScrollTrigger.update);
	gsap.ticker.add((time) => lenis.raf(time * 1000));
	gsap.ticker.lagSmoothing(0);
}

export function initCaseStudy() {
	gsap.registerPlugin(ScrollTrigger);
	initSmoothScroll();
	initCustomCursor();
	initShotParallax();
	initPhoneParallax();
	initFooterParallax(document.querySelector(".cs-cover"));
	initDockPark(document.querySelector("#dock"), document.querySelector(".cs-cover"));
}
