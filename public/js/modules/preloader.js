/**
 * Preloader. A 0–100% count over a dark screen (#preloader, markup and critical styles in
 * layout.astro) that holds until the laptop model, fonts/text splitting and window load are all
 * done, then fades away. Scrolling is locked while it shows.
 */

import { getLaptopLoadProgress } from "/jslucas/js/modules/laptop-3d.js";

const MODEL_SHARE = 0.8; // the model download is most of the wait, so most of the count
const CHASE = 0.08; // share of the gap the shown count closes each tick
const SEEN_KEY = "jsl-preloaded"; // read by layout.astro's head script too
const MAX_STEP = 1.5; // % per tick, so a cached load still visibly counts up

export function initPreloader({ lenis, splitReady }) {
	const el = document.getElementById("preloader");
	if (!el) return;
	const count = el.querySelector(".preloader__count");

	window.__preloaderStarted = true; // stands down layout.astro's no-JS fallback timeout

	// First load of the visit only. Later loads in the same tab (back from a case study, a reload) skip
	// it: layout.astro has already hidden it via html.is-preloaded.
	if (document.documentElement.classList.contains("is-preloaded")) {
		el.remove();
		return;
	}
	lenis?.stop();

	let splitDone = false;
	let pageLoaded = document.readyState === "complete";
	splitReady.then(() => (splitDone = true));
	if (!pageLoaded) window.addEventListener("load", () => (pageLoaded = true), { once: true });

	let shown = 0;
	const target = () =>
		(getLaptopLoadProgress() * MODEL_SHARE + (splitDone ? 0.1 : 0) + (pageLoaded ? 0.1 : 0)) * 100;

	const tick = () => {
		const goal = target();
		shown = Math.min(shown + Math.min((goal - shown) * CHASE + 0.2, MAX_STEP), goal);
		count.textContent = Math.floor(shown) + "%";
		if (goal >= 100 && shown >= 99.5) finish();
	};

	function finish() {
		gsap.ticker.remove(tick);
		count.textContent = "100%";
		gsap.to(el, {
			autoAlpha: 0,
			duration: 0.8,
			delay: 0.2,
			ease: "power2.inOut",
			onComplete: () => {
				el.remove();
				try { sessionStorage.setItem(SEEN_KEY, "1"); } catch {}
				lenis?.start();
			}
		});
	}

	gsap.ticker.add(tick);
}
