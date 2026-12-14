function documentTop(el) {
	let y = 0;
	for (let node = el; node; node = node.offsetParent) y += node.offsetTop;
	return y;
}

export function initDockPark(dock, content) {
	if (!dock || !content) return;
	const gap = () => parseFloat(getComputedStyle(dock).bottom) || 0;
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
