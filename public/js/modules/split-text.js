
const ticker = (chars, stagger) =>
	gsap.to(chars, {
		keyframes: [
			{ yPercent: 130, duration: 1, ease: "expo.in" },
			{ yPercent: -130, duration: 0 },
			{ yPercent: 0, duration: 1, ease: "expo.out" }
		],
		stagger,
		paused: true
	});

const splitConfigs = [
	{ attr: "lines-skew-up", type: "lines", mask: "lines", autoSplit: true, linesClass: "line", stagger: 0.12, from: { yPercent: 100, scaleY: ".2", skewX: "-60deg", skewY: "10deg", transformOrigin: "left", duration: 1.2, ease: "expo.out" } },
	{ attr: "chars-scroll-reveal", type: "chars", smartWrap: true, charsClass: "char", stagger: 0.025, from: { opacity: 0.1 } },
	{ attr: "letters-slide-up", type: "chars", mask: "chars", smartWrap: true, charsClass: "char", stagger: { amount: 0.2 }, from: { yPercent: 100, duration: 1, ease: "expo.inOut" } },
	{ attr: "ticker-line", type: "chars", mask: "chars", smartWrap: true, charsClass: "char", stagger: 0.0075, tween: ticker, kern: true }
];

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

function restoreKerning(chars, kerned) {
	if (chars.length !== kerned.length) return;
	chars.forEach((char, i) => {
		if (!i) return;
		const want = kerned[i] - kerned[i - 1];
		if (want <= 0) return;
		const prev = chars[i - 1].getBoundingClientRect().left;
		const delta = want - (char.getBoundingClientRect().left - prev);
		if (Math.abs(delta) < 0.05) return;
		const box = char.parentElement.classList.contains("char-mask") ? char.parentElement : char;
		box.style.marginLeft = delta / parseFloat(getComputedStyle(box).fontSize) + "em";
	});
}

const tweens = new WeakMap();

const PHONE = "(max-width: 1023.98px)";
const PHONE_KEEP = "#screen";

export function initTextSplit() {
	if (typeof SplitText === "undefined") {
		console.warn("Split text: SplitText not loaded");
		return Promise.resolve();
	}
	gsap.registerPlugin(SplitText);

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
				gsap.set(element, { opacity: 1 });
			});
		});
	});
}

export const getSplitTween = (element) => element && tweens.get(element);

export function revealSplitText(element, { delay = 0 } = {}) {
	getSplitTween(element)?.timeScale(1).delay(delay).restart(true);
}

const SCREEN_HIDE_SPEED = 2;
export function hideSplitText(element, { timeScale = element?.closest("#screen") ? SCREEN_HIDE_SPEED : 1 } = {}) {
	getSplitTween(element)?.timeScale(timeScale).reverse();
}
