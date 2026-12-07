import EmblaCarousel from 'embla-carousel';
import Autoplay from 'embla-carousel-autoplay';
import AutoScroll from 'embla-carousel-auto-scroll';
import ClassNames from 'embla-carousel-class-names';


/**
 * Hàm parse JSON an toàn cho Embla (Tương tự dự án đang xài của Swiper)
 */
const parseOptions = (el) => {
	const raw = el.getAttribute('data-embla-options');
	if (!raw) return {};
	try {
		return JSON.parse(raw.replace(/'/g, '"'));
	} catch (e) {
		console.error('Embla: Lỗi định dạng JSON trong data-embla-options', raw, e);
		return {};
	}
};

/**
 * Chuẩn hóa navigation theo data-id-embla (giống tư duy Swiper)
 */
const getEmblaNavigationTargets = ($scope, customId) => {
	if (customId) {
		return {
			prevBtn: document.querySelector(`.btn-prev[data-id-embla="${customId}"]`),
			nextBtn: document.querySelector(`.btn-next[data-id-embla="${customId}"]`),
		};
	}

	return {
		prevBtn: $scope.find('.btn-prev')[0],
		nextBtn: $scope.find('.btn-next')[0],
	};
};

export function emblaInit(options, elEmbla) {
	const DEFAULT_OPTIONS = {
		duration: 15, // Tốc độ mặc định nhanh để click phản hồi tức thì
		dragFree: false,
		startIndex: 0,
		axis: 'x',
		align: 'start',
		delay: 3000,
		autoplay: false,
		autoScroll: false,
		stopOnHover: true,
		stopOnInteraction: false,
		loop: false,
		watchDrag: true,
		containScroll: 'trimSnaps', // 'trimSnaps' giúp thanh cuộn gọn vào khi chạm viền 2 đầu
		enableFastClick: true,
		clickDuration: null,
		clickTimeout: 1000,
	};

	const emblaClass = !elEmbla ? '.embla' : elEmbla;

	$(emblaClass).each(function (i) {
		const $this = $(this);

		// 1. Phân tích Options JSON từ thẻ div
		const jsonOptions = parseOptions(this);

		// Trộn 3 cấp độ: Cấu hình mặc định + Cấu hình truyền vào hàm + Cấu hình quét từ HTML JSon
		const config = { ...DEFAULT_OPTIONS, ...options, ...jsonOptions };

		// ---------------- TÍNH SỐ LƯỢNG SLIDE HIỂN THỊ (Embla Items Helper) ----------------
		// Tổng số slide thực tế bên trong viewport
		const slidesContainer = $this.find('.embla__viewport')[0] || this;
		const totalSlides = slidesContainer && slidesContainer.children ? $(slidesContainer).find('.embla__slide').length : 0;

		// Ưu tiên: jsonOptions.maxItems / options.maxItems / data-embla-max-items
		const dataMaxAttr = $this.attr('data-embla-max-items');
		const maxItemsConfig =
			jsonOptions.maxItems ?? (options && options.maxItems) ?? (dataMaxAttr ? parseFloat(dataMaxAttr) : null);

		const calcItems = (configuredVal) => {
			if (configuredVal == null || typeof configuredVal !== 'number' || isNaN(configuredVal))
				return configuredVal;

			const baseVal = parseFloat(configuredVal);
			const maxSlides = totalSlides || baseVal;

			if (maxItemsConfig == null || isNaN(maxItemsConfig)) {
				return Math.min(baseVal, maxSlides);
			}

			return Math.min(baseVal, maxSlides, parseFloat(maxItemsConfig));
		};

		// Dự án đang chia item bằng flex/CSS variable (--embla-items),
		// nên không dùng shorthand `res` trong Embla nữa.
		if (jsonOptions.res) {
			delete jsonOptions.res;
		}

		const updateItemsVar = () => {
			const dataItemsAttr = $this.attr('data-embla-items');
			const itemsFromOptions = jsonOptions.items ?? (options && options.items);
			const itemsToShow = calcItems(itemsFromOptions ?? (dataItemsAttr ? parseFloat(dataItemsAttr) : 1));

			if (itemsToShow && !isNaN(itemsToShow)) {
				$this.css('--embla-items', itemsToShow);
			}
			return itemsToShow;
		};

		const itemsToShow = updateItemsVar();

		// Đồng bộ slidesToScroll với số lượng item hiển thị (nếu có)
		const slidesToScroll = jsonOptions.slidesToScroll ?? config.slidesToScroll ?? itemsToShow;

		if (slidesToScroll != null) {
			config.slidesToScroll = Math.floor(calcItems(slidesToScroll)); // Embla cần số nguyên để ổn định snapping
		}
		// ----------------------------------------------------------------------

		// Lấy ID tự định nghĩa nếu có
		const customId = $this.attr('data-id-embla') || jsonOptions.id;

		$this.addClass(`embla-id-${customId || i}`);

		// 2. Kích hoạt Plugin
		const plugins = [];
		if (config.autoplay || $this.hasClass('autoplay')) {
			plugins.push(
				Autoplay({
					delay: config.delay,
					stopOnInteraction: config.stopOnInteraction,
					stopOnMouseEnter: config.stopOnHover, // Plugin tự xử lý hover dừng
				})
			);
		}

		// Plugin tự động quản lý Class (Active, Draggable...)
		plugins.push(
			ClassNames({
				selected: 'is-selected', // Class cho slide đang chọn
				snapped: 'is-snapped',   // Class khi slide đã khớp vị trí
				draggable: 'is-dragging' // Class khi đang kéo slider
			})
		);

		// Tối ưu hóa Speed cho Embla (Đọc từ data-speed / data-embla-speed / jsonOptions)
		const speedAttr = $this.attr('data-speed') || $this.attr('data-embla-speed');
		const configuredSpeed = jsonOptions.speed ?? (options && options.speed) ?? (speedAttr ? parseFloat(speedAttr) : null);
		if (configuredSpeed != null && !isNaN(configuredSpeed)) {
			config.speed = configuredSpeed;
		}

		const isAutoScroll = config.autoScroll || $this.hasClass('autoScroll') || $this.hasClass('embla-auto-scroll');

		// Khi chạy vô cực theo Speed (AutoScroll): Tự động bật loop: true và dragFree: true để trượt mượt không khựng
		if (isAutoScroll) {
			if (jsonOptions.loop === undefined && (!options || options.loop === undefined)) {
				config.loop = true;
			}
			if (jsonOptions.dragFree === undefined && (!options || options.dragFree === undefined)) {
				config.dragFree = true;
			}
		}

		if (isAutoScroll) {
			plugins.push(
				AutoScroll({
					speed: config.speed || 1,
					direction: config.direction || 'forward',
					stopOnInteraction: config.stopOnInteraction ?? false,
					stopOnMouseEnter: config.stopOnHover ?? true,
					playOnInit: true,
				})
			);
		}


		// Lấy khu vực Viewport của Embla (Khu chứa Slide trượt)
		const viewEmbla = $this.find('.embla__viewport')[0] || this; // Fallback lấy chính nó nếu k có lớp viewport
		if (!viewEmbla) return;

		// 3. Khởi tạo bộ máy Embla
		const emblaApi = EmblaCarousel(
			viewEmbla,
			{
				duration: config.duration,
				align: config.align,
				axis: config.axis,
				startIndex: config.startIndex,
				dragFree: config.dragFree,
				loop: config.loop,
				watchDrag: config.watchDrag,
				containScroll: config.containScroll,
				slidesToScroll: config.slidesToScroll,
				...jsonOptions, // Nhồi thêm json options để đảm bảo đè tính năng
			},
			plugins
		);

		// Lưu Object API lại để khi khác có thể bắt ra code chức năng riêng
		$this.data('embla', emblaApi);

		// 4. Xử lý Nút Trượt Navigation / Thanh Tiến Trình (Link qua Data-ID giống Swiper)
		const { prevBtn, nextBtn } = getEmblaNavigationTargets($this, customId);

		// Fast click: tạm hạ duration khi bấm nút rồi tự trả về duration gốc
		let clickDurationTimer = null;
		const baseDuration = config.duration;
		const fastDuration =
			config.clickDuration == null
				? Math.max(1, Math.round(baseDuration * 0.3))
				: Math.max(1, parseInt(config.clickDuration));

		const applyFastClickSettings = () => {
			if (!config.enableFastClick) return;
			try {
				emblaApi.reInit({ ...config, duration: fastDuration });
				if (clickDurationTimer) clearTimeout(clickDurationTimer);
				clickDurationTimer = setTimeout(() => {
					emblaApi.reInit({ ...config, duration: baseDuration });
				}, config.clickTimeout || 1000);
			} catch (err) {
				// Nếu Embla version cũ không hỗ trợ reInit options đầy đủ thì bỏ qua
				console.warn('Embla fast-click reInit warning:', err);
			}
		};
		// Gắn sự kiện click
		if (prevBtn) {
			prevBtn.addEventListener(
				'click',
				(e) => {
					e.preventDefault();
					applyFastClickSettings();
					if (emblaApi.plugins().autoScroll) emblaApi.plugins().autoScroll.reset();
					if (emblaApi.plugins().autoplay) emblaApi.plugins().autoplay.reset();
					emblaApi.scrollPrev();
				},
				false
			);
		}
		if (nextBtn) {
			nextBtn.addEventListener(
				'click',
				(e) => {
					e.preventDefault();
					applyFastClickSettings();
					if (emblaApi.plugins().autoScroll) emblaApi.plugins().autoScroll.reset();
					if (emblaApi.plugins().autoplay) emblaApi.plugins().autoplay.reset();
					emblaApi.scrollNext();
				},
				false
			);
		}
		if (!config.loop) {
			const updateBtns = () => {
				if (prevBtn) {
					const isDisabled = !emblaApi.canScrollPrev();
					prevBtn.classList.toggle('is-disabled', isDisabled);
					prevBtn.classList.toggle('button-disabled', isDisabled);
					prevBtn.setAttribute('aria-disabled', isDisabled ? 'true' : 'false');
				}
				if (nextBtn) {
					const isDisabled = !emblaApi.canScrollNext();
					nextBtn.classList.toggle('is-disabled', isDisabled);
					nextBtn.classList.toggle('button-disabled', isDisabled);
					nextBtn.setAttribute('aria-disabled', isDisabled ? 'true' : 'false');
				}
			};
			emblaApi.on('select', updateBtns);
			emblaApi.on('init', updateBtns);
			emblaApi.on('reInit', updateBtns);
		}

		// 5. Xử lý Pagination Dots (Tự động tạo dấu chấm)
		const dotsContainer = $this.find('.embla__dots')[0];
		if (dotsContainer) {
			const nodeNodes = [];
			const generateDots = () => {
				dotsContainer.innerHTML = ''; // Clear cũ
				const scrollSnaps = emblaApi.scrollSnapList();
				scrollSnaps.forEach((_, index) => {
					const dot = document.createElement('button');
					dot.classList.add('embla__dot');
					dot.type = 'button';
					dot.addEventListener('click', () => emblaApi.scrollTo(index), false);
					dotsContainer.appendChild(dot);
					nodeNodes.push(dot);
				});
			};

			const updateDots = () => {
				const selected = emblaApi.selectedScrollSnap();
				nodeNodes.forEach((dot, index) => {
					dot.classList.toggle('is-selected', index === selected);
				});
			};

			emblaApi.on('init', () => {
				generateDots();
				updateDots();
			});
			emblaApi.on('reInit', () => {
				generateDots();
				updateDots();
			});
			emblaApi.on('select', updateDots);
		}

		// 6. Resize handler để cập nhật Items CSS Variable
		emblaApi.on('reInit', () => {
			updateItemsVar();
		});
	});
}
