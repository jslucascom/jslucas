/**
 * Portfolio tag filter. Single-select: one skill or "All".
 * Cards load in and out the same way: the thumbnail grows from nothing to full height (clip, top-anchored, as
 * height 0 → auto without the reflow), the title rises and fades in (unmasked), and the tag dots pop in. Out is the same,
 * reversed and quicker. Each click plays the current cards out, then the matches in. The cards also load in the
 * first time the row scrolls into view, and tuck away again if you scroll back above it.
 */

import { scrollToPortfolio } from "/jslucas/js/modules/scroll-controls.js";

const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)");
const SHUT = "inset(0% 0% 100% 0%)"; // thumbnail at zero height, from its top edge
const OPEN = "inset(0% 0% 0% 0%)";

const parts = (cards) => ({
	media: cards.map((c) => c.querySelector(".gallery-card__media")).filter(Boolean),
	titles: cards.map((c) => c.querySelector(".gallery-card__title")).filter(Boolean),
	dots: cards.flatMap((c) => [...c.querySelectorAll(".gallery-card__tags li")])
});

function hideCards(cards) {
	const { media, titles, dots } = parts(cards);
	gsap.set(media, { clipPath: SHUT });
	gsap.set(titles, { yPercent: 60, autoAlpha: 0 });
	gsap.set(dots, { scale: 0 });
}

// Staggered per card, so each card's thumbnail, title and dots run together, one card after the next.
function cardsIn(cards, speed) {
	const tl = gsap.timeline();
	cards.forEach((card, i) => {
		const { media, titles, dots } = parts([card]);
		const at = i * 0.08 * speed;
		tl.fromTo(media, { clipPath: SHUT }, { clipPath: OPEN, duration: 0.9 * speed, ease: "expo.out" }, at)
			.fromTo(titles, { yPercent: 60, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: 0.8 * speed, ease: "expo.out" }, at + 0.15 * speed)
			.fromTo(dots, { scale: 0 }, { scale: 1, duration: 0.5 * speed, stagger: 0.05 * speed, ease: "back.out(2.5)" }, at + 0.25 * speed);
	});
	return tl;
}

function cardsOut(cards, speed) {
	const tl = gsap.timeline();
	cards.forEach((card, i) => {
		const { media, titles, dots } = parts([card]);
		const at = i * 0.04 * speed;
		tl.to(dots, { scale: 0, duration: 0.2 * speed, ease: "power2.in" }, at)
			.to(titles, { yPercent: 60, autoAlpha: 0, duration: 0.3 * speed, ease: "power2.in" }, at)
			.to(media, { clipPath: SHUT, duration: 0.4 * speed, ease: "power3.in" }, at + 0.05 * speed);
	});
	return tl;
}

export function initTagFilter() {
	if (typeof gsap === "undefined") {
		console.warn("Tag filter: GSAP not loaded");
		return;
	}

	const radios = gsap.utils.toArray('input[name="skill-filter"]');
	const items = gsap.utils.toArray(".gallery-card");
	if (!radios.length || !items.length) return;

	const speed = () => (REDUCED_MOTION.matches ? 0 : 1);
	let tl = null;
	const visible = () => items.filter((item) => item.classList.contains("is-visible"));

	// First load in, when the row scrolls into view. Out again (quickly) if you scroll back above it.
	if (!REDUCED_MOTION.matches) {
		hideCards(items);
		ScrollTrigger.create({
			trigger: items[0].parentElement,
			start: "top 80%",
			onEnter: () => {
				tl?.kill();
				tl = cardsIn(visible(), 1);
			},
			onLeaveBack: () => {
				tl?.kill();
				tl = cardsOut(visible(), 0.6);
			}
		});
	}

	function updateFilters() {
		const selected = radios.find((radio) => radio.checked);
		const showAll = !selected || selected.id === "all";
		const matches = showAll ? items : items.filter((item) => item.classList.contains(selected.id));

		tl?.kill(); // rapid clicks. Newest wins.
		tl = gsap.timeline()
			.add(cardsOut(visible(), speed()))
			.add(() => {
				items.forEach((item) => item.classList.toggle("is-visible", matches.includes(item)));
				hideCards(matches);
				// Track width changed. Re-measure before scrolling, never mid Lenis-scroll.
				ScrollTrigger.refresh();
				scrollToPortfolio();
			})
			.add(cardsIn(matches, speed()));
	}

	radios.forEach((radio) => radio.addEventListener("change", updateFilters));
}
