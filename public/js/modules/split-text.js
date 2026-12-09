/**
 * GSAP SplitText setup. Every [split-text] element is split up front and given a paused tween, keyed by
 * element, which scroll-controls.js plays, reverses or scrubs. Most are a gsap.from() (hidden until played);
 * a config with its own tween() builds that instead.
 */

// Ticker (after GreenSock's SplitText ticker pen, codepen.io/GreenSock/pen/WNaEBNo): shown at rest. Each character
// drops out of its mask and back in from above, one after another, like a departure board ticking over to the same
// text. Out on expo.in, back on expo.out: together an expo.inOut, a touch slower than the pen's one second.
const ticker = (chars, stagger) =>
	gsap.to(chars, {
		keyframes: [
			{ yPercent: 130, duration: 0.65, ease: "expo.in" }, // past 100: the masks have room for tall glyphs (_split-text.scss)
			{ yPercent: -130, duration: 0 },
			{ yPercent: 0, duration: 0.65, ease: "expo.out" }
		],
		stagger,
		paused: true
	});

// One config per selector attribute. "type" doubles as the self.<lines|words|chars> lookup key.
const splitConfigs = [
	{ attr: "lines-skew-up", type: "lines", mask: "lines", autoSplit: true, linesClass: "line", stagger: 0.12, from: { yPercent: 100, scaleY: ".2", skewX: "-60deg", skewY: "10deg", transformOrigin: "left", duration: 1.2, ease: "expo.out" } },
	{ attr: "chars-scroll-reveal", type: "chars", smartWrap: true, charsClass: "char", stagger: 0.025, from: { opacity: 0.1 } },
	{ attr: "letters-slide-up", type: "chars", mask: "chars", smartWrap: true, charsClass: "char", stagger: { amount: 0.2 }, from: { yPercent: 100, duration: 1, ease: "expo.inOut" } },
	{ attr: "ticker-line", type: "chars", mask: "chars", smartWrap: true, charsClass: "char", stagger: 0.01, tween: ticker, kern: true }
];

// Where each visible character of element starts, in reading order, as laid out with the font's kerning.
function charLefts(element) {
	const lefts = [];
	const range = document.createRange();
	const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		for (let i = 0; i < node.data.length; i++) {
			if (!node.data[i].trim()) continue;
			range.setStart(node, i);
			range.setEnd(node, i + 1);
			lefts.push(range.getBoundingClientRect().left);
		}
	}
	return lefts;
}

// Split characters each sit in their own box, which drops kerning between pairs ("W" "h" drift apart). Nudges
// each one back to where the unsplit text had it, in em so it holds at any viewport size. Only within a line:
// a character that starts a new line keeps its place.
function restoreKerning(chars, kerned) {
	if (chars.length !== kerned.length) return;
	chars.forEach((char, i) => {
		if (!i) return;
		const want = kerned[i] - kerned[i - 1];
		if (want <= 0) return; // a new line
		const prev = chars[i - 1].getBoundingClientRect().left;
		const delta = want - (char.getBoundingClientRect().left - prev);
		if (Math.abs(delta) < 0.05) return;
		const box = char.parentElement.classList.contains("char-mask") ? char.parentElement : char;
		box.style.marginLeft = delta / parseFloat(getComputedStyle(box).fontSize) + "em";
	});
}

const tweens = new WeakMap();

// Phones and tablets (_mobile.scss's $mobile-max) get no split-text animations outside #screen (the intro): that
// text is left whole and shown as it is. With no tween for an element, every caller (getSplitTween()?.…) has nothing
// to play. Decided once at load, so a page loaded wide and narrowed keeps its splits, and one loaded narrow stays
// plain when widened.
const PHONE = "(max-width: 1023.98px)";
const PHONE_KEEP = "#screen";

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
		splitConfigs.forEach(({ attr, from, stagger, tween: make, kern, ...split }) => {
			const phone = window.matchMedia(PHONE).matches;
			document.querySelectorAll(`[${attr}]`).forEach((element) => {
				if (phone && !element.closest(PHONE_KEEP)) return;
				const kerned = kern && charLefts(element);
				SplitText.create(element, {
					...split,
					onSplit: (self) => {
						if (kerned) restoreKerning(self.chars, kerned);
						const tween = make ? make(self[split.type], stagger) : gsap.from(self[split.type], { ...from, stagger, paused: true });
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

// Inside #screen (the intro), out at twice the speed it came in, so scrolling back into the zoom clears it quickly.
// timeScale before reverse(): setting a positive one afterwards would turn the tween forwards again
const SCREEN_HIDE_SPEED = 2;
export function hideSplitText(element, { timeScale = element?.closest("#screen") ? SCREEN_HIDE_SPEED : 1 } = {}) {
	getSplitTween(element)?.timeScale(timeScale).reverse();
}
