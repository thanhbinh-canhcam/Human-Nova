let observer = null;
let settings = {};

function parseBoolean(value, fallback) {
	if (value === undefined || value === null || value === '') return fallback;
	if (typeof value === 'boolean') return value;
	return value === 'true';
}

function parseNumber(value, fallback) {
	const nextValue = Number(value);
	return Number.isFinite(nextValue) ? nextValue : fallback;
}

function getAnimationElements() {
	return Array.from(document.querySelectorAll('[data-aos]'));
}

function applyElementStyles(element) {
	const duration = parseNumber(element.getAttribute('data-aos-duration'), settings.duration);
	const delay = parseNumber(element.getAttribute('data-aos-delay'), settings.delay);
	const easing = element.getAttribute('data-aos-easing') || settings.easing;

	element.classList.add('aos-init');
	element.style.transitionDuration = `${duration}ms`;
	element.style.transitionDelay = `${delay}ms`;
	element.style.transitionTimingFunction = easing;
}

function shouldAnimate(entry, element) {
	const mirror = parseBoolean(element.getAttribute('data-aos-mirror'), settings.mirror);

	if (entry.isIntersecting) return true;
	if (mirror) return false;

	element.classList.remove('aos-animate');
	return false;
}

function createObserver() {
	const offset = parseNumber(settings.offset, 120);
	const threshold = settings.anchorPlacement === 'center-bottom' ? 0.35 : 0.15;

	return new IntersectionObserver(
		(entries) => {
			entries.forEach((entry) => {
				const element = entry.target;
				const once = parseBoolean(element.getAttribute('data-aos-once'), settings.once);

				if (!shouldAnimate(entry, element)) {
					if (once) observer.unobserve(element);
					return;
				}

				element.classList.add('aos-animate');

				if (once) observer.unobserve(element);
			});
		},
		{
			root: null,
			rootMargin: `0px 0px -${offset}px 0px`,
			threshold,
		}
	);
}

function observeElements() {
	const elements = getAnimationElements();

	if (observer) observer.disconnect();
	observer = createObserver();

	elements.forEach((element) => {
		applyElementStyles(element);
		observer.observe(element);
	});
}

const AOS = {
	init(options = {}) {
		settings = {
			duration: 1000,
			delay: 0,
			easing: 'ease',
			offset: 120,
			once: true,
			mirror: false,
			anchorPlacement: 'top-bottom',
			...options,
		};

		observeElements();
	},

	refresh() {
		observeElements();
	},
};

export default AOS;
