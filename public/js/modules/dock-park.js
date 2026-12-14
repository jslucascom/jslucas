/**
 * The dock rides fixed at the foot of the screen until the end of the page's content (the homepage's #main, a case
 * study's .cs-cover) rises to where its own foot would be: it then parks there, in document px, and scrolls away with
 * the content, never riding over the footer. Shared by scroll-controls.js (initDock) and case-study.js.
 *
 * Measured live on every scroll, not from a trigger's start: on phones the viewport's height changes as the browser's
 * toolbars show and hide, and ScrollTrigger doesn't refresh for that, so a start worked out earlier parked it off by
 * the toolbar's height (over the form) and unparked it late or not at all.
 */
// Layout position, walking offsetParents: getBoundingClientRect() would read #main's live sticky offset
function documentTop(el) {
	let y = 0;
	for (let node = el; node; node = node.offsetParent) y += node.offsetTop;
	return y;
}

export function initDockPark(dock, content) {
	if (!dock || !content) return;
	const gap = () => parseFloat(getComputedStyle(dock).bottom) || 0; // read while fixed: .unstuck sets bottom: auto
	let parkGap = gap();
	const park = () => {
		if (!dock.classList.contains("unstuck")) parkGap = gap();
		const contentBottom = documentTop(content) + content.offsetHeight;
		dock.style.setProperty("--dock-unstuck-top", (contentBottom - parkGap - dock.offsetHeight) + "px");
		dock.classList.toggle("unstuck", window.scrollY + window.innerHeight >= contentBottom);
	};
	window.addEventListener("scroll", park, { passive: true });
	window.addEventListener("resize", park);
	if (typeof ScrollTrigger !== "undefined") ScrollTrigger.addEventListener("refresh", park);
	park();
}
