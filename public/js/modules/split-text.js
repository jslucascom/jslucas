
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

	initHoverTicker();
	return document.fonts.ready.then(() => {
		splitAll();
		const phone = window.matchMedia(PHONE);
		phone.addEventListener("change", () => {
			if (phone.matches) return;
			if (!splitAll()) return;
			window.ScrollTrigger?.refresh();
			document.dispatchEvent(new CustomEvent(SPLIT_ADDED));
		});
	});
}

const split = new WeakSet();
export const SPLIT_ADDED = "split-text:added";

// SplitText's default aria puts the whole text in an aria-label, which is only valid on elements that can be named
// (headings, links, buttons). A <p> or <span> instead gets its split pieces hidden and a visually hidden copy of the
// text inside it. onSplit runs again after every re-split (autoSplit restores the original HTML), so it re-adds both
const NAMEABLE = /^(H[1-6]|A|BUTTON)$/;
function readAloudAs(element, self, label) {
	[self.lines, self.words, self.chars, self.masks].flat().forEach((piece) => piece?.setAttribute("aria-hidden", "true"));
	if (element.firstElementChild?.classList.contains("split-text__read")) return;
	const copy = document.createElement("span");
	copy.className = "visually-hidden split-text__read";
	copy.textContent = label;
	element.prepend(copy);
}

function splitAll() {
	let added = 0;
	const phone = window.matchMedia(PHONE).matches;
	splitConfigs.forEach(({ attr, from, stagger, tween: make, kern, ...config }) => {
		document.querySelectorAll(`[${attr}]`).forEach((element) => {
			if (split.has(element) || (phone && !element.closest(PHONE_KEEP))) return;
			split.add(element);
			added++;
			const kerned = kern && charLefts(element);
			const label = !NAMEABLE.test(element.tagName) && !element.hasAttribute("role") && element.textContent.trim().replace(/\s+/g, " ");
			SplitText.create(element, {
				...config,
				...(label && { aria: "none" }),
				onSplit: (self) => {
					if (label) readAloudAs(element, self, label);
					if (kerned) restoreKerning(self.chars, kerned);
					const tween = make ? make(self[config.type], stagger) : gsap.from(self[config.type], { ...from, stagger, paused: true });
					tweens.set(element, tween);
					return tween;
				}
			});
			gsap.set(element, { opacity: 1 });
		});
	});
	return added;
}

export const getSplitTween = (element) => element && tweens.get(element);

export function revealSplitText(element, { delay = 0 } = {}) {
	getSplitTween(element)?.timeScale(1).delay(delay).restart(true);
}

const HOVER_TICKER = { duration: 0.6, ease: "power3.inOut", stagger: 0.02, outSpeed: 1.5 };
const CAN_HOVER = "(hover: hover) and (pointer: fine)";

export function initHoverTicker() {
	if (typeof SplitText === "undefined" || !window.matchMedia(CAN_HOVER).matches) return Promise.resolve();
	gsap.registerPlugin(SplitText);
	return document.fonts.ready.then(() => {
		document.querySelectorAll("[ticker-hover]").forEach((link) => {
			if (tweens.has(link)) return;
			const kerned = charLefts(link);
			const { duration, ease, stagger, outSpeed } = HOVER_TICKER;
			SplitText.create(link, {
				type: "chars",
				mask: "chars",
				smartWrap: true,
				charsClass: "char",
				onSplit: (self) => {
					restoreKerning(self.chars, kerned);
					const tween = gsap.to(self.chars, { yPercent: -100, duration, ease, stagger, paused: true });
					tweens.set(link, tween);
					return tween;
				}
			});
			const target = link.closest("a, button") || link;
			target.addEventListener("mouseenter", () => tweens.get(link).timeScale(1).play());
			target.addEventListener("mouseleave", () => tweens.get(link).timeScale(outSpeed).reverse());
		});
	});
}

const SCREEN_HIDE_SPEED = 2;
export function hideSplitText(element, { timeScale = element?.closest("#screen") ? SCREEN_HIDE_SPEED : 1 } = {}) {
	getSplitTween(element)?.timeScale(timeScale).reverse();
}
