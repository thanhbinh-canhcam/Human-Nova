/**
 * Cấu hình khởi tạo thư viện Gumshoe (ScrollSpy)
 */
export const gumshoeInit = () => {
	// Kiểm tra xem biến Gumshoe đã có trong global scope chưa (được load qua config.json)
	if (typeof Gumshoe !== 'undefined') {
		// BẢO VỆ 1: Phải có phần tử menu trên trang thì mới khởi tạo thư viện
		const spyLinks = document.querySelectorAll('[data-gumshoe] a');
		if (!spyLinks.length) return null;
		try {
			// BẢO VỆ 2: Bọc try-catch để lỡ Gumshoe dính lỗi (ví dụ thẻ a có href="#id" nhưng id không tồn tại) cũng không làm sập toàn bộ trang
			const spy = new Gumshoe('[data-gumshoe] a', {
				// Offset: Tính tự động chiều cao của Header + các menu sticky phụ (nếu có) cộng thêm một chút buffer
				offset: function () {
					let totalOffset = 0;

					// 1. Chiều cao Header chính
					const header = document.querySelector('header');
					if (header) totalOffset += header.getBoundingClientRect().height;

					// 2. Chiều cao của TẤT CẢ các menu sticky phụ (sử dụng attribute dùng chung)
					const stickyMenus = document.querySelectorAll('[data-sticky-menu]');
					stickyMenus.forEach((menu) => {
						totalOffset += menu.getBoundingClientRect().height;
					});

					return totalOffset + 20; // 20px buffer để đảm bảo không bị off-by-one pixel
				},
				// Lớp CSS được thêm vào thẻ nav (li hoặc a) khi scroll tới mục tương ứng
				navClass: 'active',
				// Lớp CSS được thêm vào nội dung (section) khi scroll tới
				contentClass: 'active',
				// Nếu DOM thay đổi chiều cao (như tải thêm ảnh, mở accordion), cần tính toán lại
				reflow: true,
				// Có kích hoạt các custom event của gumshoe không
				events: true,
			});
			return spy;
		} catch (error) {
			console.warn('Lỗi khi khởi tạo GumshoeJS:', error);
			return null;
		}
	} else {
		console.warn('GumshoeJS chưa được tải. Hãy chắc chắn rằng bạn đã thêm nó vào config.json');
	}
};
