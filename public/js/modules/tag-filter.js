/**
 * Portfolio tag filter. Single-select: one skill or "All".
 * Every card fades out, then the matches fade back in, so each click visibly responds.
 */

import { scrollToPortfolio } from "/jslucas/js/modules/scroll-controls.js";

const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)");

export function initTagFilter() {
	if (typeof gsap === "undefined") {
		console.warn("Tag filter: GSAP not loaded");
		return;
	}

	const radios = gsap.utils.toArray('input[name="skill-filter"]');
	const items = gsap.utils.toArray(".gallery-card");
	if (!radios.length || !items.length) return;

	let tl = null;

	function updateFilters() {
		const selected = radios.find((radio) => radio.checked);
		const showAll = !selected || selected.id === "all";
		const matches = showAll ? items : items.filter((item) => item.classList.contains(selected.id));
		const visible = items.filter((item) => item.classList.contains("is-visible"));
		const speed = REDUCED_MOTION.matches ? 0 : 1;

		tl?.kill(); // rapid clicks. Newest wins.
		tl = gsap.timeline()
			.to(visible, { autoAlpha: 0, y: 20, duration: 0.3 * speed, stagger: 0.03 * speed, ease: "power1.in" })
			.add(() => {
				items.forEach((item) => item.classList.toggle("is-visible", matches.includes(item)));
				// Track width changed. Re-measure before scrolling, never mid Lenis-scroll.
				ScrollTrigger.refresh();
				scrollToPortfolio();
			})
			.fromTo(matches,
				{ autoAlpha: 0, y: 20 },
				{ autoAlpha: 1, y: 0, duration: 0.5 * speed, stagger: 0.08 * speed, ease: "power2.out", clearProps: "opacity,visibility,transform" }
			);
	}

	radios.forEach((radio) => radio.addEventListener("change", updateFilters));
}
