/**
 * Case study pages: the homepage's custom cursor and footer parallax, and a scroll parallax on the shots and the
 * hero phones.
 * Each .cs-shot image/video is taller than its frame (_case-study.scss, $cs-parallax) and centred;
 * here it slides down through the frame as the page scrolls up, so it moves slower than the page.
 */
import { initCustomCursor } from "/jslucas/js/modules/custom-cursor.js";
import { initFooterParallax } from "/jslucas/js/modules/footer-parallax.js";
import { initDockPark } from "/jslucas/js/modules/dock-park.js";

function initShotParallax() {
	if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

	document.querySelectorAll(".cs-shot:not(.cs-shot--static)").forEach((shot) => {
		const media = shot.querySelector(":scope > img, :scope > video");
		if (!media) return;
		const half = () => (media.offsetHeight - shot.offsetHeight) / 2; // the overflow either side of centre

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
					invalidateOnRefresh: true, // recompute the overflow on resize
				},
			},
		);
	});

	// Lazy images change no layout (width/height set), but refresh once all are in to be safe
	window.addEventListener("load", () => ScrollTrigger.refresh());
}

// The hero phones hold back as the page scrolls, each by its own share of the scroll, so they drift apart in depth
// rather than moving as one. Set as --parallax, which the float animation adds in (_case-study.scss, cs-float)
const PHONE_LAG = { ".cs-phones__left": 0.12, ".cs-phones__right": 0.22 };

function initPhoneParallax() {
	if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
	const phones = document.querySelector(".cs-phones");
	if (!phones) return;
	const travel = () => phones.getBoundingClientRect().bottom + window.scrollY; // scroll until they're off the top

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

export function initCaseStudy() {
	gsap.registerPlugin(ScrollTrigger);
	initCustomCursor();
	initShotParallax();
	initPhoneParallax();
	initFooterParallax(document.querySelector(".cs-cover"));
	// The homepage's dock, parked at the end of the page's content as there, above the footer
	initDockPark(document.querySelector("#dock"), document.querySelector(".cs-cover"));
}
