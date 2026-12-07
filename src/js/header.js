import { ToggleMenuMobile } from './helper';
/*==================== Header ====================*/

export const header = {
	scrollActive: function () {
		let height = $('header').height();
		if ($(window).scrollTop() > height) {
			$('header').addClass('active');
		} else {
			$('header').removeClass('active');
		}
	},

	mobile: function () {
		const $overlay = $('.menu-overlay');
		const $menu = $('.navbar-mobile');

		// Clone menu desktop sang mobile
		const $desktopMenu = $('.header-menu > ul');
		const $mobileMenuContainer = $('.navbar-mobile .menu-list');
		if ($desktopMenu.length && $mobileMenuContainer.length) {
			$mobileMenuContainer.html($desktopMenu.clone());
		}

		// Click hamburger → toggle menu
		$(document).on('click', '.header-hamburger', function () {
			const $this = $(this);
			const isOpen = $('body').hasClass('isOpenMenu');

			$('body').toggleClass('isOpenMenu', !isOpen);
			$this.toggleClass('active', !isOpen);
			$overlay.toggleClass('active', !isOpen);
			$menu.toggleClass('active', !isOpen);
		});

		// Click overlay → đóng menu
		$(document).on('click', '.menu-overlay', function (e) {
			if ($(e.target).hasClass('menu-overlay')) {
				closeMenu();
			}
		});

		// ESC → đóng menu
		$(document).on('keydown', function (e) {
			if (e.key === 'Escape') {
				closeMenu();
			}
		});

		function closeMenu() {
			$('.header-hamburger').removeClass('active');
			$('body').removeClass('isOpenMenu');
			$overlay.removeClass('active');
			$menu.removeClass('active');
		}
	},

	desktopHamburger: function () {
		const $parent = $('.hamburger-desktop');
		if (!$parent.length) return;

		const $btn = $parent.find('.header-btn-desktop');

		$btn.on('click', function () {
			const $this = $(this);
			$this.toggleClass('active');
			$('body').toggleClass('isOpenMenu');
		});

		// Đóng khi click ra ngoài
		$(document).on('click', function (e) {
			if (!$parent.is(e.target) && $parent.has(e.target).length === 0) {
				$btn.removeClass('active');
				$('body').removeClass('isOpenMenu');
			}
		});
	},

	initVariable: function () {
		const headerEl = document.querySelector('header');
		if (!headerEl) return;

		const updateHeight = () => {
			const height = headerEl.getBoundingClientRect().height;
			document.documentElement.style.setProperty('--header-height', `${height}px`);
		};

		// Set initially
		updateHeight();

		// Update dynamically when header changes height (e.g. when sticky active)
		if (window.ResizeObserver) {
			const observer = new ResizeObserver(updateHeight);
			observer.observe(headerEl);
		}
	},

	accordionMenu: function () {
		ToggleMenuMobile();
	},

	scrollUp: function () {
		const $btn = $('.scroll-up');
		if (!$btn.length) return;

		$(window).on('scroll', function () {
			if ($(this).scrollTop() > 200) {
				$btn.addClass('active');
			} else {
				$btn.removeClass('active');
			}
		});

		$btn.on('click', function (e) {
			e.preventDefault();
			$('html, body').animate({ scrollTop: 0 }, 600);
		});
	},

	headerSearch: function () {
		const $searchForm = $('.header-search-form');
		const $searchBtn = $('.header-search');
		const $searchInput = $searchForm.find('input');
		const $body = $('body');

		if (!$searchBtn.length) return;

		const closeSearch = () => {
			$searchForm.removeClass('active');
			$searchBtn.removeClass('active');
			$body.removeClass('disable');
		};

		const openSearch = () => {
			$searchForm.addClass('active');
			$body.addClass('disable');
			setTimeout(() => {
				$searchInput.focus();
			}, 400);
		};

		$searchBtn.on('click', function (e) {
			e.preventDefault();
			e.stopPropagation();
			openSearch();
		});

		$searchForm.find('.close').on('click', function (e) {
			e.preventDefault();
			closeSearch();
		});

		$(document).on('keyup', function (e) {
			if (e.key === 'Escape' && $searchForm.hasClass('active')) {
				closeSearch();
			}
		});

		$(document).on('click', function (e) {
			if ($searchForm.hasClass('active')) {
				const isInside =
					$(e.target).closest('.productsearchbox').length || $(e.target).closest('.header-search').length;
				if (!isInside) {
					closeSearch();
				}
			}
		});
	},

	scrollSpy: function () {
		const sections = $('section[id]');
		if (!sections.length) return;

		const scrollPos = $(window).scrollTop() + $('header').height() + 50;

		sections.each(function () {
			const $this = $(this);
			const top = $this.offset().top;
			const bottom = top + $this.outerHeight();

			if (scrollPos >= top && scrollPos <= bottom) {
				const id = $this.attr('id');
				$('.header-menu ul li').removeClass('active');
				$(`.header-menu ul li a[href*="#${id}"]`).parent('li').addClass('active');
			}
		});
	},

	onResize: function () {
		let resizeTimer;

		$(window).on('resize.headerResize', function () {
			clearTimeout(resizeTimer);
			resizeTimer = setTimeout(function () {
				// 1. Cập nhật lại biến --header-height
				const headerEl = document.querySelector('header');
				if (headerEl) {
					const height = headerEl.getBoundingClientRect().height;
					document.documentElement.style.setProperty('--header-height', `${height}px`);
				}

				// 2. Tự động đóng menu mobile nếu thu/phóng lên màn hình Desktop (> 1024px)
				if ($(window).width() > 1024) {
					$('.header-hamburger').removeClass('active');
					$('body').removeClass('isOpenMenu');
					$('.menu-overlay').removeClass('active');
					$('.navbar-mobile').removeClass('active');
				}

				// 3. Tính toán lại trạng thái scrollActive & scrollSpy
				header.scrollActive();
				header.scrollSpy();
			}, 200);
		});
	},

	headerLanguage: function () {
		const $lang = $('.header-language');
		if (!$lang.length) return;

		$lang.find('.header-language-active').on('click', function (e) {
			e.preventDefault();
			e.stopPropagation();
			$lang.toggleClass('active');
		});

		$(document).on('click', function (e) {
			if (!$(e.target).closest('.header-language').length) {
				$lang.removeClass('active');
			}
		});

		$(document).on('keydown', function (e) {
			if (e.key === 'Escape') {
				$lang.removeClass('active');
			}
		});
	},

	init: function () {
		header.headerLanguage();
		header.headerSearch();
		header.scrollActive();
		header.mobile();
		header.desktopHamburger();
		header.initVariable();
		header.accordionMenu();
		header.scrollUp();
		header.scrollSpy();
		header.onResize();
	},
};

let isHeaderScrollTicking = false;
window.addEventListener(
	'scroll',
	function () {
		if (!isHeaderScrollTicking) {
			isHeaderScrollTicking = true;
			requestAnimationFrame(function () {
				header.scrollActive();
				header.scrollSpy();
				isHeaderScrollTicking = false;
			});
		}
	},
	{ passive: true }
);
