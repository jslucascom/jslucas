/**
 * Shared rAF loop for the WebGL canvases. Runs only while the canvas is on screen, the tab is
 * visible and shouldRender() agrees. start() is safe to call on every input event.
 */

export function createRenderLoop(container, { render, shouldRender = () => true }) {
	let onScreen = false;
	let tabVisible = !document.hidden;
	let frameId = null;

	const active = () => onScreen && tabVisible && shouldRender();

	function frame() {
		if (!active()) return void (frameId = null);
		frameId = requestAnimationFrame(frame);
		render();
	}

	function start() {
		if (!frameId && active()) frame();
	}

	function stop() {
		if (frameId) cancelAnimationFrame(frameId);
		frameId = null;
	}

	const sync = () => (active() ? start() : stop());

	new IntersectionObserver(([entry]) => {
		onScreen = entry.isIntersecting;
		sync();
	}, { threshold: 0 }).observe(container); // any of it: zoomed canvases can be mostly off screen and still showing

	document.addEventListener("visibilitychange", () => {
		tabVisible = !document.hidden;
		sync();
	});

	return { start, stop, isVisible: () => onScreen && tabVisible };
}
