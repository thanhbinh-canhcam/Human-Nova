export function initPopup() {
	// Open Popup
	$('[data-toggle="popup-form"]').on('click', function (e) {
		e.preventDefault();
		// Ưu tiên data-id-popup trước, sau đó mới đến href
		let targetId = $(this).attr('data-id-popup') || $(this).attr('data-id-poup') || $(this).attr('href');

		// Loại bỏ các link href không hợp lệ thường gặp
		if (targetId && (targetId === '#' || targetId.includes('javascript:'))) {
			targetId = null;
		}

		// Đảm bảo targetId có dấu #
		if (targetId && !targetId.startsWith('#')) targetId = `#${targetId}`;

		// Nếu có targetId thì tìm ID đó, không thì mặc định lấy cái popup đầu tiên
		const $popup = targetId ? $(targetId) : $('.popup-wrapper').first();

		if ($popup.length) {
			$('body').css('overflow', 'hidden'); // Khóa cuộn trang

			// Hiện overlay
			$popup.find('.overlay').removeClass('opacity-0 invisible').addClass('opacity-100 visible');

			// Hiện nội dung
			$popup
				.find('.popup-content')
				.removeClass('opacity-0 invisible scale-90')
				.addClass('opacity-100 visible scale-100');

			$popup.addClass('active'); // Vẫn giữ class active cho mục đích kiểm tra
		}
	});

	// Close Popup
	function closePopup(popupEl) {
		const $popup = $(popupEl).closest('.popup-wrapper');
		if (!$popup.length) return;

		$('body').css('overflow', ''); // Bỏ khóa cuộn

		$popup.find('.overlay').removeClass('opacity-100 visible').addClass('opacity-0 invisible');

		$popup
			.find('.popup-content')
			.removeClass('opacity-100 visible scale-100')
			.addClass('opacity-0 invisible scale-90');

		$popup.removeClass('active');
	}

	// Đóng khi ấn background hoặc nút X
	$(document).on('click', '.popup-wrapper .overlay, .popup-wrapper .close-btn', function (e) {
		e.preventDefault();
		closePopup(this);
	});

	// Close on Escape key
	$(document).on('keydown', function (e) {
		if (e.key === 'Escape') {
			const activePopup = $('.popup-wrapper.active');
			if (activePopup.length) {
				closePopup(activePopup);
			}
		}
	});
}

// ===================== DROPDOWN FILTER =====================
export function initDropFilter() {
	const TOGGLE_SELECTOR = '.filter-toggle, .dropfilter-toggle';
	const DROPDOWN_SELECTOR = '.filter-dropdown, .gsap-tabs-filter, .dropfilter-basic';
	const MENU_LINK_SELECTOR = '.filter-menu a, .dropfilter-menu a';

	// Toggle Dropdown (Mở/Đóng khi click nút toggle)
	$(document).on('click', TOGGLE_SELECTOR, function (e) {
		e.stopPropagation();
		const dropdown = $(this).closest(DROPDOWN_SELECTOR);
		$(DROPDOWN_SELECTOR).not(dropdown).removeClass('active'); // Đóng các dropdown khác
		dropdown.toggleClass('active');
	});

	// Select Item (Khi chọn một mục trong Menu)
	$(document).on('click', MENU_LINK_SELECTOR, function (e) {
		const item = $(this);
		const dropdown = item.closest(DROPDOWN_SELECTOR);
		const text = item.find('span').length ? item.find('span').text() : item.text();

		// 1. Cập nhật text hiển thị ở nút Toggle
		dropdown.find('.selected-text').text(text.trim());

		// 2. Đóng dropdown ngay lập tức
		dropdown.removeClass('active');

		// 3. Nếu là link ảo (chỉ để chuyển tab), ngăn chặn nhảy trang
		const href = item.attr('href');
		if (href === '#' || href === '' || href.startsWith('javascript')) {
			// e.preventDefault(); // Tabslet đã lo việc này (vẫn giữ comment hoặc uncomment túy thích)
		}
	});

	// Close when clicking outside (Click ra ngoài thì đóng menu)
	$(document).on('click', function (e) {
		if (!$(e.target).closest(DROPDOWN_SELECTOR).length) {
			$(DROPDOWN_SELECTOR).removeClass('active');
		}
	});
}

// ===================== SIDEBAR =====================
export function initSidebar() {
	const wrapper = $('.sidebar-wrapper');
	const toggleBtn = $('.sidebar-toggle');
	const closeBtn = $('.close-sidebar');
	const overlay = $('.sidebar-overlay');

	function openSidebar() {
		wrapper.addClass('active');
		$('body').addClass('overflow-hidden md:overflow-auto');
	}

	function closeSidebar() {
		wrapper.removeClass('active');
		$('body').removeClass('overflow-hidden md:overflow-auto');
	}

	toggleBtn.on('click', openSidebar);
	closeBtn.on('click', closeSidebar);
	overlay.on('click', closeSidebar);

	// Close on ESC
	$(document).on('keydown', function (e) {
		if (e.key === 'Escape' && wrapper.hasClass('active')) {
			closeSidebar();
		}
	});
	// Xử lý Active Menu Item
	$('.sidebar-menu .nav-link').on('click', function (e) {
		// Chỉ chặn chuyển trang nếu href="#" hoặc rỗng, còn nếu là link thật thì vẫn cho nhảy
		if ($(this).attr('href') === '#' || !$(this).attr('href')) {
			e.preventDefault();
		}
		// Xoá toàn bộ active hiện tại
		$('.sidebar-menu .nav-link').removeClass('active');
		// Add active vào thằng đang click
		$(this).addClass('active');
		// Tự đóng menu lại sau khi chọn nếu đang ở Mobile
		if (window.innerWidth < 768) {
			closeSidebar();
		}
	});
}

// ===================== BUTTON LOADING =====================
export function toggleBtnLoading(button, isLoading) {
	// Hỗ trợ cả jQuery object và DOM element
	const btn = button instanceof jQuery ? button[0] : button;
	if (!btn) return;

	if (isLoading) {
		const originalWidth = btn.offsetWidth;
		const height = btn.offsetHeight;

		// Khóa chiều rộng hiện tại
		btn.style.width = originalWidth + 'px';
		void btn.offsetWidth; // Force reflow

		// Thêm class và thu nhỏ bằng chiều cao
		btn.classList.add('loading');
		btn.style.width = height + 'px';
	} else {
		// Khôi phục trạng thái ban đầu
		btn.classList.remove('loading');
		btn.style.width = '';
	}
}
