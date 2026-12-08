/**
 * Case study pages: the homepage's custom cursor, and a scroll parallax on the shots.
 * Each .cs-shot image/video is taller than its frame (_case-study.scss, $cs-parallax) and centred;
 * here it slides down through the frame as the page scrolls up, so it moves slower than the page.
 */
import { initCustomCursor } from "/jslucas/js/modules/custom-cursor.js";

function initShotParallax() {
	if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

	document.querySelectorAll(".cs-shot").forEach((shot) => {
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

export function initCaseStudy() {
	gsap.registerPlugin(ScrollTrigger);
	initCustomCursor();
	initShotParallax();
}
