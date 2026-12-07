import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const CONFIG = {
	duration: 1.05,
	stagger: 0.2,
	ease: 'power3.out',
	triggerStart: 'top 82%',
};

function formatNumber(num) {
	return Math.round(num).toLocaleString('vi-VN');
}

const homeNetwork = {
	init() {
		const chartEl = document.querySelector('.network-chart');
		if (!chartEl) return;

		const cols = Array.from(chartEl.querySelectorAll('[data-chart-col]'));
		if (!cols.length) return;

		const bars = cols.map((col) => col.querySelector('[data-chart-bar]')).filter(Boolean);
		gsap.set(bars, { scaleY: 0, transformOrigin: 'bottom center' });

		const tl = gsap.timeline({
			scrollTrigger: {
				trigger: chartEl,
				start: CONFIG.triggerStart,
				once: true,
			},
		});

		cols.forEach((col, index) => {
			const bar = col.querySelector('[data-chart-bar]');
			const valueEl = col.querySelector('[data-chart-value]');
			if (!bar || !valueEl) return;

			const target = Number(col.getAttribute('data-target') || 0);
			const barHeight = bar.offsetHeight || 60;
			const startAt = index * CONFIG.stagger;
			const counter = { val: 0 };

			gsap.set(valueEl, { y: barHeight, force3D: true });

			tl.to(
				bar,
				{
					scaleY: 1,
					duration: CONFIG.duration,
					ease: CONFIG.ease,
					force3D: true,
				},
				startAt
			).to(
				valueEl,
				{
					y: 0,
					duration: CONFIG.duration,
					ease: CONFIG.ease,
					force3D: true,
				},
				startAt
			).to(
				counter,
				{
					val: target,
					duration: CONFIG.duration,
					ease: CONFIG.ease,
					onUpdate: () => {
						valueEl.textContent = formatNumber(counter.val);
					},
				},
				startAt
			);
		});
	},
};

export default homeNetwork;
