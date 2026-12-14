
import { getSplitTween, hideSplitText } from "/jslucas/js/modules/split-text.js";

const PAGE_EXIT = {
	cards: { duration: 0.5, stagger: 0.06, y: 60 },
	pills: { duration: 0.45, stagger: 0.04, at: 0.2 },
	title: { timeScale: 1.8, at: 0.35 },
	navigateAt: 0.95
};

const isPlainClick = (e) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

export function initPageExit({ lenis } = {}) {
	const portfolio = document.querySelector("#portfolio");
	if (!portfolio || typeof gsap === "undefined") return;
	if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

	const title = portfolio.querySelector(".portfolio-title");
	const pills = [...portfolio.querySelectorAll(".skills__pills .tag-button")];
	let exit = null;

	portfolio.addEventListener("click", (e) => {
		const card = e.target.closest("a.gallery-card");
		if (!card || !isPlainClick(e) || card.target === "_blank") return;
		const url = new URL(card.href, location.href);
		if (url.origin !== location.origin || url.pathname === location.pathname) return;
		e.preventDefault();
		if (exit) return;

		lenis?.stop();
		const cards = [...portfolio.querySelectorAll(".gallery-card.is-visible")];
		const { cards: c, pills: p, title: t } = PAGE_EXIT;

		exit = gsap.timeline({ onComplete: () => location.assign(url.href) })
			.to(cards, { y: c.y, autoAlpha: 0, duration: c.duration, ease: "power3.in", stagger: { each: c.stagger, from: "end" } }, 0)
			.to(pills, { yPercent: 140, scaleY: 0.2, skewX: -60, skewY: 10, transformOrigin: "left", autoAlpha: 0, duration: p.duration, ease: "power3.in", stagger: { each: p.stagger, from: "end" } }, p.at)
			.call(() => hideSplitText(title, { timeScale: t.timeScale }), null, t.at);
		exit.set({}, {}, PAGE_EXIT.navigateAt);
	});

	window.addEventListener("pageshow", (e) => {
		if (!e.persisted || !exit) return;
		exit.revert();
		exit = null;
		getSplitTween(title)?.timeScale(1).progress(1);
		lenis?.start();
	});
}
