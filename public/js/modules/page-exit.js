/**
 * Leaving the homepage for a case study. #portfolio plays its entrance backwards (cards, then the
 * filter pills, then the title) and the dock drops away, leaving only the black page and the logo.
 * Then we navigate, and the case study builds itself in over the same black (_case-study.scss, Entrance).
 */

import { getSplitTween, hideSplitText } from "/jslucas/js/modules/split-text.js";

// Tune the exit here. Seconds.
export const PAGE_EXIT = {
	cards: { duration: 0.5, stagger: 0.06, y: 60 }, // last card leaves first
	pills: { duration: 0.45, stagger: 0.04, at: 0.2 }, // "at": seconds after the cards start
	title: { timeScale: 1.8, at: 0.35 }, // the title's letters-slide-up, reversed
	dock: { duration: 0.4, at: 0 },
	navigateAt: 0.95 // when to go: the page is black by now
};

const isPlainClick = (e) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

export function initPageExit({ lenis } = {}) {
	const portfolio = document.querySelector("#portfolio");
	if (!portfolio || typeof gsap === "undefined") return;
	if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

	const title = portfolio.querySelector(".portfolio-title");
	const pills = [...portfolio.querySelectorAll(".skills__pills .tag-button")];
	const dock = document.querySelector("#dock");
	let exit = null;

	portfolio.addEventListener("click", (e) => {
		const card = e.target.closest("a.gallery-card");
		if (!card || !isPlainClick(e) || card.target === "_blank") return;
		const url = new URL(card.href, location.href);
		if (url.origin !== location.origin || url.pathname === location.pathname) return; // e.g. a placeholder "#" card
		e.preventDefault();
		if (exit) return; // already leaving

		lenis?.stop();
		const cards = [...portfolio.querySelectorAll(".gallery-card.is-visible")];
		const { cards: c, pills: p, title: t, dock: d } = PAGE_EXIT;

		exit = gsap.timeline({ onComplete: () => location.assign(url.href) })
			.to(cards, { y: c.y, autoAlpha: 0, duration: c.duration, ease: "power3.in", stagger: { each: c.stagger, from: "end" } }, 0)
			.to(pills, { yPercent: 140, scaleY: 0.2, skewX: -60, skewY: 10, transformOrigin: "left", autoAlpha: 0, duration: p.duration, ease: "power3.in", stagger: { each: p.stagger, from: "end" } }, p.at)
			.call(() => {
				getSplitTween(title)?.timeScale(t.timeScale);
				hideSplitText(title);
				getSplitTween(title)?.timeScale(t.timeScale); // hideSplitText resets timeScale to 1
			}, null, t.at);
		if (dock) exit.to(dock, { autoAlpha: 0, y: 24, duration: d.duration, ease: "power2.in" }, d.at);
		exit.set({}, {}, PAGE_EXIT.navigateAt); // pads the timeline so onComplete fires at navigateAt
	});

	// Back from the case study via the back-forward cache: the page comes back as we left it, blank.
	// Put everything back.
	window.addEventListener("pageshow", (e) => {
		if (!e.persisted || !exit) return;
		exit.revert();
		exit = null;
		getSplitTween(title)?.timeScale(1).progress(1);
		lenis?.start();
	});
}
