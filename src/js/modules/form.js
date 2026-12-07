import toast from './toast';

const form = {
	outputValidatorForm: '.wpcf7-response-output',

	// Cấu hình bật/tắt tự động theo dõi và chèn spinner cho nút loading: true (bật) / false (tắt)
	enableBtnLoadingObserver: true,

	// Chế độ hiển thị spinner: 'center' (căn giữa nút) hoặc 'side' (hiển thị bên cạnh nút)
	btnLoadingMode: 'center',

	/**
	 * Loại bỏ các thuộc tính cols, rows, size, maxlength mặc định của Contact Form 7
	 */
	initCf7Layout: function () {
		const $formElements = $('.wpcf7-form-control');
		if (!$formElements.length) return;

		$formElements.each(function () {
			$(this).removeAttr('cols').removeAttr('rows').removeAttr('size').removeAttr('maxlength');
		});
	},

	/**
	 * Lắng nghe sự kiện submit của Contact Form 7 và hiển thị Toast
	 */
	validatorFormToast: function () {
		// wpcf7submit
		$(document).on('wpcf7submit', (e) => {
			$(e.target).find('.wpcf7-submit, button[type="submit"], .btn').removeClass('loading');

			const { status, apiResponse } = e.originalEvent.detail;
			const msg = apiResponse.message;

			// check status form và hiển thị toast tương ứng
			if (status === 'mail_sent') {
				toast.toast('success', msg);
			} else if (status === 'validation_failed') {
				toast.toast('warning', msg);
			} else if (status === 'mail_failed') {
				toast.toast('error', msg);
			} else if (status === 'spam') {
				toast.toast('warning', msg);
			} else {
				toast.toast('error', msg || 'Có lỗi xảy ra, vui lòng thử lại.');
			}
		});
	},

	/**
	 * Xử lý hiển thị lỗi Contact Form 7 ra block ngoài
	 */
	handleCf7Errors: function () {
		$(document).on('wpcf7invalid', (e) => {
			const $form = $(e.target);
			// Đợi một chút để CF7 kịp render các thẻ span lỗi
			setTimeout(() => {
				$form.find('.wpcf7-not-valid-tip').each(function () {
					const $tip = $(this);
					const $parent = $tip.closest('.block-input, .block-textarea');
					const $mbParent = $tip.closest('.is-cf7-mb');

					if ($parent.length) {
						$parent.attr('data-error', $tip.text());
						// Loại trừ trường hợp đặc biệt: Không add mb-3 nếu thẻ bọc ngoài là .is-cf7-mb
						if (!$mbParent.length) {
							$parent.addClass('mb-3 transition-all duration-300');
						}
					}

					if ($mbParent.length) {
						$mbParent.addClass('mb-3 transition-all duration-300');
					}

					// Gắn sự kiện để xóa lỗi trên thẻ
					const $wrapper = $parent.length ? $parent : $mbParent;
					if ($wrapper.length) {
						// Xóa lỗi khi người dùng bắt đầu nhập lại hoặc thay đổi lựa chọn
						$wrapper.find('input, textarea, select').one('input change', function () {
							if ($parent.length) {
								$parent.removeAttr('data-error');
								$parent.removeClass('mb-4 transition-all duration-300');
							}
							if ($mbParent.length) {
								$mbParent.removeClass('mb-4 transition-all duration-300');
							}
						});
					}
				});
			}, 100);
		});

		// Xóa lỗi khi form gửi thành công
		$(document).on('wpcf7mailsent', (e) => {
			const $blocks = $(e.target).find('.block-input, .block-textarea, .is-cf7-mb');
			$blocks.removeAttr('data-error');
			$blocks.removeClass('mb-3 transition-all duration-300');
		});
	},

	/**
	 * Bắt đầu hiện loading trước khi gửi form
	 */
	initCf7Loading: function () {
		$(document).on('wpcf7beforesubmit', (e) => {
			const $form = $(e.target);
			$form.find('.wpcf7-spinner, .ajax-loader').remove();
			const $btn = $form.find('.wpcf7-submit, button[type="submit"], input[type="submit"], .btn');
			$btn.addClass('loading');
		});

		// Xóa trạng thái loading và dọn sạch inline style khi form submit thành công hoặc gặp lỗi
		$(document).on('wpcf7submit wpcf7invalid wpcf7spam wpcf7mailfailed', (e) => {
			const $form = $(e.target);
			$form.find('.wpcf7-spinner, .ajax-loader').remove();
			const $btn = $form.find('.wpcf7-submit, button[type="submit"], input[type="submit"], .btn');
			$btn.removeClass('loading').css({ width: '', height: '' }).removeAttr('data-lock-size');
		});
	},

	/**
	 * Theo dõi class .loading trên các nút .btn để tự động chèn spinner
	 */
	initBtnLoadingObserver: function () {
		if (!this.enableBtnLoadingObserver) return;

		const mode = this.btnLoadingMode || 'center';

		const applyBtnLoading = (target) => {
			if (!target.classList.contains('btn') && !target.classList.contains('wpcf7-submit')) return;

			if (target.classList.contains('loading')) {
				if (!target.dataset.lockSize) {
					const rect = target.getBoundingClientRect();
					if (rect.width > 0 && rect.height > 0) {
						target.style.width = `${rect.width}px`;
						target.style.height = `${rect.height}px`;
						target.dataset.lockSize = 'true';
					}
				}

				// Chỉ append element nếu không phải thẻ input
				if (target.tagName !== 'INPUT' && !target.querySelector('.btn-spinner')) {
					const spinner = document.createElement('div');
					spinner.className = mode === 'side' ? 'btn-spinner is-side' : 'btn-spinner';

					// Ưu tiên chọn ô icon nhỏ nhất (.icon) để spinner được căn chính giữa khung icon
					const iconContainer =
						target.querySelector('.icon') ||
						target.querySelector('.wrap-icon') ||
						target.querySelector('i');
					if (iconContainer) {
						iconContainer.appendChild(spinner);
					} else {
						target.appendChild(spinner);
					}
				}
			} else {
				// Xóa sạch thuộc tính style inline và data-lock-size khi kết thúc loading
				target.style.width = '';
				target.style.height = '';
				delete target.dataset.lockSize;
				target.removeAttribute('data-lock-size');

				// Dọn sạch tất cả spinner (cả btn-spinner, wpcf7-spinner và ajax-loader) khi gỡ loading
				target.querySelectorAll('.btn-spinner, .wpcf7-spinner, .ajax-loader').forEach((s) => s.remove());
			}
		};

		const observer = new MutationObserver((mutations) => {
			mutations.forEach((mutation) => {
				if (mutation.type === 'attributes' && mutation.attributeName === 'class') {
					applyBtnLoading(mutation.target);
				}
				if (mutation.type === 'childList') {
					mutation.addedNodes.forEach((node) => {
						if (
							node.nodeType === 1 &&
							(node.classList.contains('wpcf7-spinner') || node.classList.contains('ajax-loader'))
						) {
							node.remove();
						}
					});
				}
			});
		});

		document.querySelectorAll('.btn, .wpcf7-submit').forEach((btn) => {
			if (btn.classList.contains('loading')) {
				applyBtnLoading(btn);
			}
		});

		observer.observe(document.body, {
			attributes: true,
			childList: true,
			subtree: true,
			attributeFilter: ['class'],
		});
	},

	// --init
	init: function () {
		this.initCf7Layout();
		this.validatorFormToast();
		this.handleCf7Errors();
		this.initCf7Loading();
		this.initBtnLoadingObserver();
	},
};

export default form;
