/**
 * Magnetic buttons. .mag-btn follows the cursor within its .mag-zone, label drifts a touch further.
 */

const STRENGTH = 0.3;
const LABEL_STRENGTH = 0.1;
const MOTION_OK = "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)";

function bindZone(zone) {
	const btn = zone.querySelector(".mag-btn");
	const label = zone.querySelector(".mag-btn__label");
	if (!btn) return () => {};

	const pull = (x, y, duration, ease) => {
		gsap.to(btn, { x: x * STRENGTH, y: y * STRENGTH, duration, ease, overwrite: true });
		if (label) gsap.to(label, { x: x * LABEL_STRENGTH, y: y * LABEL_STRENGTH, duration, ease, overwrite: true });
	};

	// Offset from zone centre.
	const onMove = (e) => {
		const r = zone.getBoundingClientRect();
		pull(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2, 0.4, "power2.out");
	};
	const onLeave = () => pull(0, 0, 0.7, "elastic.out(1, 0.4)");

	zone.addEventListener("mousemove", onMove);
	zone.addEventListener("mouseleave", onLeave);
	return () => {
		zone.removeEventListener("mousemove", onMove);
		zone.removeEventListener("mouseleave", onLeave);
	};
}

export function initMagneticButtons() {
	const zones = [...document.querySelectorAll(".mag-zone")];
	if (!zones.length) return;

	// Mouse users only. Off for reduced motion. Context reverts tweens when unmatched.
	gsap.matchMedia().add(MOTION_OK, () => {
		const unbinds = zones.map(bindZone);
		return () => unbinds.forEach((fn) => fn());
	});
}
