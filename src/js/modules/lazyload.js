import lozad from 'lozad';

let observer = null;
let mutationObserver = null;

/**
 * Khởi tạo lozad lazy-load observer (Idempotent — chỉ tạo 1 instance duy nhất).
 * Expose ra window.lozadObserver, window.FE.lozad và window.refreshLazyload.
 */
function initLazyload() {
	if (!observer) {
		observer = lozad();
		window.lozadObserver = observer;
		window.FE = Object.assign(window.FE || {}, {
			lozad: observer.observe,
		});
	}
	observer.observe();

	if (!mutationObserver && document.body) {
		mutationObserver = new MutationObserver(function (mutations) {
			var hasNewLozad = mutations.some(function (mutation) {
				return Array.from(mutation.addedNodes).some(function (node) {
					if (node.nodeType !== 1) return false;
					return node.classList.contains('lozad') || node.querySelector('.lozad') !== null;
				});
			});

			if (hasNewLozad) {
				observer.observe();
			}
		});

		mutationObserver.observe(document.body, {
			childList: true,
			subtree: true,
		});
	}
}

function refreshLazyload() {
	if (observer) {
		observer.observe();
	}
}

const lazyload = {
	init: initLazyload,
	refresh: refreshLazyload,
};

window.refreshLazyload = refreshLazyload;

export default lazyload;
