const toast = {
	containerToast: null,
	timeOutDefault: 3000,

	// Lấy nhãn dịch từ container HTML (hỗ trợ WPML)
	getTranslation: function (key, fallback) {
		this.ensureContainer();
		if (this.containerToast && this.containerToast.length) {
			const attrValue = this.containerToast.attr(`data-${key}`);
			if (attrValue) return attrValue;
		}
		return fallback;
	},

	// Cấu hình các loại toast
	get config() {
		return {
			success: {
				icon: 'fa-regular fa-check',
				title: this.getToastTitle('success', this.getTranslation('success', 'Thành công')),
			},
			warning: {
				icon: 'fa-regular fa-triangle-exclamation',
				title: this.getToastTitle('warning', this.getTranslation('warning', 'Cảnh báo')),
			},
			error: {
				icon: 'fa-regular fa-xmark',
				title: this.getToastTitle('error', this.getTranslation('error', 'Lỗi')),
			},
			message: {
				icon: 'fa-regular fa-info',
				title: this.getToastTitle('message', this.getTranslation('message', 'Thông báo')),
			},
		};
	},

	/**
	 * Hiển thị thông báo toast
	 * @param {string} type - Loại toast: success, warning, error, message
	 * @param {string} desc - Nội dung thông báo
	 * @param {number} customTimeOut - (Tùy chọn) Thời gian tự đóng
	 */
	toast: function (type, desc = '', customTimeOut = null) {
		const types = ['success', 'warning', 'error', 'message'];
		if (!types.includes(type)) return;

		this.ensureContainer();

		const config = this.config[type];
		const duration = customTimeOut || this.timeOutDefault;
		const closeLabel = this.getTranslation('close-label', 'Đóng thông báo');

		// Tạo HTML toast với các thuộc tính Accessibility
		const $toastHtml = $(`
			<div class="toast toast-${type} show" role="alert" aria-live="assertive" aria-atomic="true">
				<div class="toast-icon">
					<i class="${config.icon}"></i>
				</div>
				<div class="toast-main-content">
					<div class="toast-title">${config.title}</div>
					<div class="toast-desc">${desc}</div>
				</div>
				<button class="toast-action" aria-label="${closeLabel}">
					<i class="fa-light fa-xmark"></i>
				</button>
				<div class="toast-progress" style="animation-duration: ${duration}ms;"></div>
			</div>
		`);

		this.containerToast.append($toastHtml);

		// Khởi tạo timer hỗ trợ pause/resume
		const timer = this.createTimer(duration, () => {
			this.removeToast($toastHtml);
		});

		// Event: Click để đóng
		$toastHtml.find('.toast-action').on('click', (e) => {
			e.stopPropagation();
			timer.stop();
			this.removeToast($toastHtml);
		});

		// Event: Hover pause/resume
		$toastHtml
			.on('mouseenter', () => {
				timer.pause();
				this.pauseAnimation($toastHtml);
			})
			.on('mouseleave', () => {
				timer.resume();
				this.playAnimation($toastHtml);
			});

		timer.start();
	},

	/**
	 * Đảm bảo container toast luôn tồn tại trong DOM
	 */
	ensureContainer: function () {
		if (!this.containerToast || !this.containerToast.length) {
			let $container = $('#container-toast');
			if (!$container.length) {
				$container = $('<div id="container-toast"></div>').appendTo('body');
			}
			this.containerToast = $container;
		}
	},

	/**
	 * Xóa toast với animation
	 */
	removeToast: function ($toastHtml) {
		if (!$toastHtml) return;

		console.log('%c[Toast] Removing toast...', 'color: #e74c3c; font-weight: bold;');

		$toastHtml.removeClass('show').addClass('removing');
		$toastHtml.css('pointer-events', 'none');

		// Đảm bảo xóa element khỏi DOM sau khi animation kết thúc
		const forceRemove = () => {
			if ($toastHtml && $toastHtml.length > 0) {
				$toastHtml.off().remove();
				console.log('%c[Toast] Element removed from DOM', 'color: #2ecc71;');
			}
		};

		// Lắng nghe animation kết thúc hoặc cưỡng bức xóa sau thời gian ngắn
		$toastHtml.one('animationend webkitAnimationEnd', forceRemove);
		setTimeout(forceRemove, 700); // 700ms là dư dả cho animation 500ms
	},

	/**
	 * Điều khiển trạng thái animation của progress bar
	 */
	pauseAnimation: function ($toastHtml) {
		$toastHtml.add($toastHtml.find('.toast-progress')).css('animation-play-state', 'paused');
	},

	playAnimation: function ($toastHtml) {
		$toastHtml.add($toastHtml.find('.toast-progress')).css('animation-play-state', 'running');
	},

	/**
	 * Lấy tiêu đề từ cấu hình hoặc fallback mặc định
	 */
	getToastTitle: function (type, fallback) {
		if (typeof APP_CONFIG !== 'undefined' && APP_CONFIG?.toast?.title?.[type]) {
			return APP_CONFIG.toast.title[type];
		}
		return fallback;
	},

	/**
	 * Bộ đếm thời gian nâng cao
	 */
	createTimer: function (duration, callback) {
		let timerId;
		let start;
		let remaining = duration;
		let running = false;

		const startTimer = () => {
			if (running) return;
			running = true;
			start = Date.now();
			timerId = setTimeout(() => {
				running = false;
				callback();
			}, remaining);
		};

		return {
			start: startTimer,
			pause: () => {
				if (!running) return;
				running = false;
				clearTimeout(timerId);
				remaining -= Date.now() - start;
			},
			resume: () => {
				if (remaining > 0) startTimer();
			},
			stop: () => {
				clearTimeout(timerId);
				running = false;
				remaining = 0;
			},
		};
	},

	init: function () {
		this.ensureContainer();
	},
};

export default toast;
