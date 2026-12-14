
const FOOTER_PARALLAX = {
	from: 25,
	textFrom: 10,
	fadeFrom: 0.1,
	start: "bottom bottom",
	end: "max",
	scrub: 0.6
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
