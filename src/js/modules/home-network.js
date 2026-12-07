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
	initChart() {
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
	initRegions() {
		const mapWrap = document.querySelector('.network-map-wrap');
		if (!mapWrap) return;

		const boxes = Array.from(mapWrap.querySelectorAll('[data-region-box]'));
		if (!boxes.length) return;

		gsap.set(boxes, { autoAlpha: 0, y: 18, scale: 0.9, force3D: true });

		const tl = gsap.timeline({
			scrollTrigger: {
				trigger: mapWrap,
				start: CONFIG.triggerStart,
				once: true,
			},
		});

		boxes.forEach((box, index) => {
			const countEl = box.querySelector('[data-region-count]');
			const target = Number(countEl?.getAttribute('data-target') || 0);
			const startAt = index * 0.1;
			const counter = { val: 0 };

			tl.to(
				box,
				{
					autoAlpha: 1,
					y: 0,
					scale: 1,
					duration: 0.65,
					ease: 'back.out(1.4)',
					force3D: true,
				},
				startAt
			);

			if (countEl && target > 0) {
				tl.to(
					counter,
					{
						val: target,
						duration: 0.9,
						ease: CONFIG.ease,
						onUpdate: () => {
							countEl.textContent = Math.round(counter.val);
						},
					},
					startAt
				);
			}
		});
	},
	init() {
		this.initChart();
		this.initRegions();
	},
};

export default homeNetwork;
