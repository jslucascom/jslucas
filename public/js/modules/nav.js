/**
 * Liquid pill dock — recreated from https://codepen.io/cat999/pen/MWxBJer without jQuery.
 * Each link owns a ScrollTrigger on its target section; GSAP slides the shared shape to match.
 */

export function initDock() {
	const spacer = document.querySelector(".dock-container");
	const dock = document.querySelector("#dock");
	if (!spacer || !dock || typeof gsap === "undefined" || typeof ScrollTrigger === "undefined") return;

	const list = dock.querySelector(".dock-list");
	const shape = dock.querySelector(".dock-shape");
	const links = [...dock.querySelectorAll(".dock-link")];

	// keeps the page height stable once .dock leaves flow for position: fixed
	function syncSpacerHeight() {
		spacer.style.height = dock.offsetHeight + "px";
	}
	syncSpacerHeight();
	window.addEventListener("resize", syncSpacerHeight);

	// without an explicit endTrigger, ScrollTrigger defaults "end" to the spacer's own
	// (tiny) height, so it was un-fixing almost immediately — anchor it to #main's bottom instead
	const scrollRoot = document.querySelector("#main") || document.body;

	ScrollTrigger.create({
		trigger: spacer,
		start: "top bottom",
		endTrigger: scrollRoot,
		end: "bottom bottom",
		toggleClass: { targets: dock, className: "is-fixed" }
	});

	function moveShapeTo(link) {
		gsap.to(shape, {
			x: link.offsetLeft,
			opacity: 1,
			duration: 0.5,
			ease: "power3.out"
		});
	}

	function setActive(link) {
		links.forEach((l) => l.classList.toggle("is-active", l === link));
		if (link) moveShapeTo(link);
		else gsap.to(shape, { opacity: 0, duration: 0.3 });
	}

	links.forEach((link) => {
		const section = document.querySelector(link.getAttribute("href"));
		if (!section) return;

		ScrollTrigger.create({
			trigger: section,
			start: "top center",
			end: "bottom center",
			onEnter: () => setActive(link),
			onEnterBack: () => setActive(link)
		});
	});

	// offsets are viewport-relative, so a resize can leave the shape misaligned
	window.addEventListener("resize", () => {
		const current = list.querySelector(".is-active");
		if (current) moveShapeTo(current);
	});
}
