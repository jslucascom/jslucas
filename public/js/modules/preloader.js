
import { getLaptopLoadProgress, playLaptopIntro } from "/js/modules/laptop-3d.js";

const MODEL_SHARE = 0.8;
const CHASE = 0.08;
const SEEN_KEY = "jsl-preloaded";
const MAX_STEP = 1.5;
const REPEAT_GRACE_MS = 300;

export function initPreloader({ lenis, splitReady }) {
	const el = document.getElementById("preloader");
	// Opening a section link skips the hero, so the lid goes straight to rest
	const openLid = () => playLaptopIntro({ animate: !window.__pendingHash });
	if (!el) return openLid();
	const count = el.querySelector(".preloader__count");

	window.__preloaderStarted = true;

	const root = document.documentElement;
	if (root.classList.contains("is-preloaded")) {
		let splitDone = false;
		splitReady.then(() => (splitDone = true));
		const waited = performance.now();
		const wait = () => {
			if (splitDone && (window.__pendingHash || getLaptopLoadProgress() >= 1)) {
				gsap.ticker.remove(wait);
				openLid();
				gsap.to(el, { autoAlpha: 0, duration: 0.3, ease: "power1.inOut", onComplete: () => el.remove() });
			} else if (performance.now() - waited > REPEAT_GRACE_MS) {
				gsap.ticker.remove(wait);
				root.classList.remove("is-preloaded");
				start();
			}
		};
		gsap.ticker.add(wait);
		return;
	}
	start();

	function start() {
		lenis?.stop();

		let splitDone = false;
		let pageLoaded = document.readyState === "complete";
		splitReady.then(() => (splitDone = true));
		if (!pageLoaded) window.addEventListener("load", () => (pageLoaded = true), { once: true });

		let shown = 0;
		const laptop = () => (window.__pendingHash ? 1 : getLaptopLoadProgress());
		const target = () =>
			(laptop() * MODEL_SHARE + (splitDone ? 0.1 : 0) + (pageLoaded ? 0.1 : 0)) * 100;

		// Steps are scaled to a 60fps frame, so the count runs at the same speed on a slow phone as on a desktop
		// (per-frame steps took twice as long at 30fps). Capped so a stalled frame doesn't jump the count
		const tick = () => {
			const goal = target();
			const frames = Math.min(gsap.ticker.deltaRatio(60), 4);
			shown = Math.min(shown + Math.min((goal - shown) * CHASE + 0.2, MAX_STEP) * frames, goal);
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
				onStart: openLid,
				onComplete: () => {
					el.remove();
					try { sessionStorage.setItem(SEEN_KEY, "1"); } catch {}
					lenis?.start();
				}
			});
		}

		gsap.ticker.add(tick);
	}
}
