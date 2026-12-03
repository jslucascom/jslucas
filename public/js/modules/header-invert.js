/**
 * Header reversal over .dark sections.
 *
 * The header lives inside #screen's stacking context, so mix-blend-mode can't see the sections
 * scrolling under it. Instead, each [data-invert] element gets --inv-a / --inv-b: the top and
 * bottom of the .dark band behind it, in px from its own top edge. CSS paints the light colour
 * between those two lines (_global.scss), so the switch tracks the section edge pixel by pixel
 * rather than flicking a class on and off.
 */

export function initHeaderInvert() {
	const els = [...document.querySelectorAll("[data-invert]")];
	if (!els.length) return;

	const last = new Map(); // skip style writes when nothing moved

	const update = () => {
		const bands = [...document.querySelectorAll(".dark")]
			.map((d) => d.getBoundingClientRect())
			.filter((r) => r.height && r.bottom > 0 && r.top < innerHeight);

		for (const el of els) {
			const r = el.getBoundingClientRect();
			let a = 0, b = 0;
			for (const d of bands) {
				if (d.bottom > r.top && d.top < r.bottom) {
					a = Math.max(0, d.top - r.top);
					b = Math.min(r.height, d.bottom - r.top);
					break;
				}
			}
			const key = `${a.toFixed(1)},${b.toFixed(1)}`;
			if (last.get(el) === key) continue;
			last.set(el, key);
			el.style.setProperty("--inv-a", `${a}px`);
			el.style.setProperty("--inv-b", `${b}px`);
		}
	};

	let queued = false;
	const schedule = () => {
		if (queued) return;
		queued = true;
		requestAnimationFrame(() => {
			queued = false;
			update();
		});
	};

	addEventListener("scroll", schedule, { passive: true });
	addEventListener("resize", schedule);
	update();
}
