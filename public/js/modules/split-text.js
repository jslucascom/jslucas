/**
 * GSAP SplitText — the 7 split-text selectors (lines/words/letters × slide-up/fade-up, plus lines-skew-up),
 * plus manual reveal/hide for elements gated behind .no-split.
 */

// Elements whose closest ancestor (or self) carries .no-split are still split up front, just played later by revealSplitText()/hideSplitText().
function isSplitDeferred(element) {
	return !!element.closest(".no-split");
}

// One config per selector. "type" also doubles as the self.<lines|words|chars> lookup key.
// "from" holds the gsap.from() start vars — everything the tween animates away from.
const splitConfigs = [
	{ attr: "lines-slide-up", ease:"expo.inOut", type: "lines", mask: "lines", stagger: 0.05, autoSplit: true, linesClass: "line", from: { yPercent: 100, opacity: 1 } },
	{ attr: "lines-fade-up", ease:"expo.inOut", type: "lines", stagger: 0.05, autoSplit: true, linesClass: "line", from: { yPercent: 100, opacity: 0 } },
	{ attr: "lines-skew-up", ease:"expo.inOut", type: "lines", mask: "lines", stagger: 0.05, autoSplit: true, linesClass: "line", from: { yPercent: 100, scaleY: ".2", skewX: "-60deg", skewY: "10deg", transformOrigin: "left" } },
	{ attr: "words-slide-up", ease:"expo.inOut", type: "words", mask: "words", stagger: 0.05, wordsClass: "word", from: { yPercent: 100, opacity: 1 } },
	{ attr: "words-fade-up", ease:"expo.inOut", type: "words", stagger: 0.05, wordsClass: "word", from: { yPercent: 100, opacity: 0 } },
	{ attr: "letters-slide-up", ease:"expo.inOut", type: "chars", mask: "chars", stagger: 0.01, smartWrap: true, charsClass: "char", from: { yPercent: 100, opacity: 1 } },
	{ attr: "letters-fade-up", ease:"expo.inOut", type: "chars", stagger: 0.01, smartWrap: true, charsClass: "char", from: { yPercent: 100, opacity: 0 } }
];

const splitTweens = new WeakMap();

function createScrollTrigger(triggerElement, tween) {
	ScrollTrigger.create({
		trigger: triggerElement,
		start: "top top",
		end: "bottom top",
		onUpdate: (self) => (self.direction === -1 ? tween.reverse() : tween.play())
	});
}

export function initTextSplit() {
	if (typeof SplitText === "undefined") {
		console.warn("Split text: SplitText not loaded");
		return;
	}
	gsap.registerPlugin(SplitText);

	splitConfigs.forEach(({ attr, type, mask, stagger, from, autoSplit, smartWrap, linesClass, wordsClass, charsClass }) => {
		document.querySelectorAll(`[${attr}]`).forEach((element) => {
			const deferred = isSplitDeferred(element);
			SplitText.create(element, {
				type,
				mask,
				autoSplit: !!autoSplit,
				smartWrap: !!smartWrap,
				linesClass,
				wordsClass,
				charsClass,
				onSplit: (self) => {
					const tween = gsap.from(self[type], {
						...from,
						stagger,
						paused: true
					});
					splitTweens.set(element, tween);
					if (!deferred) createScrollTrigger(element, tween);
					return tween;
				}
			});
			gsap.set(element, { opacity: 1 }); // reveal the container — lines/words/chars stay hidden via their own tween's "from" state
		});
	});
}

// ─── Deferred split reveal ────────────────────────────────────────────────
// Plays/reverses the paused tween initTextSplit() already built for a .no-split-gated element.
export function revealSplitText(element, { delay = 0 } = {}) {
	const tween = element && splitTweens.get(element);
	if (!tween) return null;
	tween.timeScale(1).delay(delay).restart(true); // includeDelay: true — keep the stagger offset on repeat reveals
	return tween;
}

export function hideSplitText(element) {
	const tween = element && splitTweens.get(element);
	if (tween) tween.timeScale(2).reverse();
}

// Exposes a .no-split-gated element's tween so it can be scrubbed directly (e.g. tween.progress(scrollProgress)).
export function getSplitTween(element) {
	return element && splitTweens.get(element);
}
