/**
 * GSAP SplitText setup. Every [split-text] element is split up front and given a paused gsap.from()
 * tween, keyed by element, which scroll-controls.js plays, reverses or scrubs.
 */

// One config per selector attribute. "type" doubles as the self.<lines|words|chars> lookup key.
const splitConfigs = [
	{ attr: "lines-skew-up", type: "lines", mask: "lines", autoSplit: true, linesClass: "line", stagger: 0.12, from: { yPercent: 100, scaleY: ".2", skewX: "-60deg", skewY: "10deg", transformOrigin: "left", duration: 1.2, ease: "expo.out" } },
	{ attr: "chars-scroll-reveal", type: "chars", smartWrap: true, charsClass: "char", stagger: 0.025, from: { opacity: 0.1 } },
	{ attr: "letters-slide-up", type: "chars", mask: "chars", smartWrap: true, charsClass: "char", stagger: { amount: 0.2 }, from: { yPercent: 100, duration: 1, ease: "expo.inOut" } }
];

const tweens = new WeakMap();

// Resolves once splitting is done, so callers can wait before anything that depends on final layout.
export function initTextSplit() {
	if (typeof SplitText === "undefined") {
		console.warn("Split text: SplitText not loaded");
		return Promise.resolve();
	}
	gsap.registerPlugin(SplitText);

	// smartWrap measures once at split time. Splitting before the webfont loads freezes line breaks
	// against the fallback font's metrics, leaving orphan words once the real font swaps in.
	return document.fonts.ready.then(() => {
		splitConfigs.forEach(({ attr, from, stagger, ...split }) => {
			document.querySelectorAll(`[${attr}]`).forEach((element) => {
				SplitText.create(element, {
					...split,
					onSplit: (self) => {
						const tween = gsap.from(self[split.type], { ...from, stagger, paused: true });
						tweens.set(element, tween);
						return tween;
					}
				});
				gsap.set(element, { opacity: 1 }); // container was hidden by _split-text.scss. Pieces stay hidden via the tween
			});
		});
	});
}

// The element's tween, for direct scrubbing (tween.progress(scrollProgress)).
export const getSplitTween = (element) => element && tweens.get(element);

export function revealSplitText(element, { delay = 0 } = {}) {
	getSplitTween(element)?.timeScale(1).delay(delay).restart(true); // includeDelay keeps the stagger on repeat reveals
}

// timeScale before reverse(): setting a positive one afterwards would turn the tween forwards again
export function hideSplitText(element, { timeScale = 1 } = {}) {
	getSplitTween(element)?.timeScale(timeScale).reverse();
}
