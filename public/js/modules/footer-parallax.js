/**
 * Footer parallax, on the homepage and the case studies.
 * The footer sits pinned to the screen's foot under the page (_footer.scss), so it's revealed by the page's bottom
 * edge lifting off it: the cover passed in, #main on the homepage, .cs-cover on a case study. Over that reveal its
 * metal mark and the text under it rise into place, the mark further (no blur, no scale), and the footer fades up
 * from 10% to full, all landing as the page reaches its end. Keyed off the cover: the pinned footer's own position
 * never moves.
 */

const FOOTER_PARALLAX = {
	from: 25, // logo's offset as the reveal starts, as % of the logo's own height (+ is down). Lands at 0
	textFrom: 10, // the © line and links': the logo's old 10%, so they rise the same distance it used to
	fadeFrom: 0.1, // footer's opacity as the reveal starts. Lands at 1
	start: "bottom bottom", // the cover's bottom leaves the viewport's bottom: the footer starts to show
	end: "max", // the end of the page: the footer fully uncovered
	scrub: 0.6 // seconds to catch up with the scroll
};

export function initFooterParallax(cover) {
	const footer = document.querySelector("#footer");
	const logo = footer?.querySelector(".site-footer__logo");
	if (!cover || !logo || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

	const { from, textFrom, fadeFrom, start, end, scrub } = FOOTER_PARALLAX;
	const scrollTrigger = { trigger: cover, start, end, scrub, invalidateOnRefresh: true };
	gsap.fromTo(logo, { yPercent: from }, { yPercent: 0, ease: "none", scrollTrigger });
	const text = footer.querySelector(".site-footer__bottom");
	if (text) gsap.fromTo(text, { y: () => logo.offsetHeight * textFrom / 100 }, { y: 0, ease: "none", scrollTrigger: { ...scrollTrigger } });
	gsap.fromTo(footer, { opacity: fadeFrom }, { opacity: 1, ease: "none", scrollTrigger: { ...scrollTrigger } });
}
