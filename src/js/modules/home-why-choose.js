import Swiper from 'swiper';
import { Navigation } from 'swiper/modules';

const homeWhyChoose = {
	initAccordion() {
		const rows = Array.from(document.querySelectorAll('[data-accordion-btn]'));
		if (!rows.length) return;

		const setActiveRow = (target) => {
			rows.forEach((item) => {
				const isCurrent = item === target;
				item.classList.toggle('is-active', isCurrent);
				item.setAttribute('aria-expanded', isCurrent ? 'true' : 'false');
			});
		};

		rows.forEach((row) => {
			row.addEventListener('mouseenter', () => {
				if (!row.classList.contains('is-active')) {
					setActiveRow(row);
				}
			});
			row.addEventListener('click', () => {
				const wasActive = row.classList.contains('is-active');
				if (wasActive) {
					row.classList.remove('is-active');
					row.setAttribute('aria-expanded', 'false');
				} else {
					setActiveRow(row);
				}
			});
		});
	},
	initSlider() {
		const sliderEl = document.querySelector('.commits-slider');
		if (!sliderEl) return;

		const prevBtn = document.querySelector('.commits-prev');
		const nextBtn = document.querySelector('.commits-next');
		const currentEl = document.querySelector('[data-commit-current]');
		const totalEl = document.querySelector('[data-commit-total]');
		const slideCount = sliderEl.querySelectorAll('.swiper-slide').length;

		if (totalEl) totalEl.textContent = String(slideCount);

		const swiper = new Swiper(sliderEl, {
			modules: [Navigation],
			slidesPerView: 'auto',
			spaceBetween: 16,
			speed: 600,
			navigation: {
				prevEl: prevBtn,
				nextEl: nextBtn,
			},
			breakpoints: {
				768: {
					spaceBetween: 20,
				},
				1200: {
					spaceBetween: 24,
				},
			},
			on: {
				slideChange(instance) {
					if (currentEl) currentEl.textContent = String(instance.realIndex + 1);
				},
			},
		});

		if (currentEl) currentEl.textContent = String(swiper.realIndex + 1);
	},
	init() {
		this.initAccordion();
		this.initSlider();
	},
};

export default homeWhyChoose;
