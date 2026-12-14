
export function initHeaderInvert() {
	const els = [...document.querySelectorAll("[data-invert]")];
	if (!els.length) return;

	const last = new Map();

	const update = () => {
		const rects = [...document.querySelectorAll(".dark")]
			.map((d) => d.getBoundingClientRect())
			.filter((r) => r.height && r.bottom > 0 && r.top < innerHeight)
			.sort((p, q) => p.top - q.top);
		const bands = [];
		for (const { top, bottom } of rects) {
			const prev = bands[bands.length - 1];
			if (prev && top <= prev.bottom + 1) prev.bottom = Math.max(prev.bottom, bottom);
			else bands.push({ top, bottom });
		}

		const lights = [...document.querySelectorAll(".dark .light")]
			.map((l) => l.getBoundingClientRect())
			.filter((l) => l.height)
			.sort((p, q) => p.top - q.top);
		for (const l of lights) {
			for (let i = bands.length - 1; i >= 0; i--) {
				const d = bands[i];
				if (l.bottom <= d.top || l.top >= d.bottom) continue;
				const parts = [];
				if (l.top > d.top) parts.push({ top: d.top, bottom: l.top });
				if (l.bottom < d.bottom) parts.push({ top: l.bottom, bottom: d.bottom });
				bands.splice(i, 1, ...parts);
			}
		}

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
			el.classList.toggle("is-on-dark", a <= r.height / 2 && b >= r.height / 2);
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
