import tippy from 'tippy.js';

/**
 * Hàm parse JSON an toàn
 */
const parseOptions = (el, attr) => {
	const raw = el.getAttribute(attr);
	if (!raw) return {};
	try {
		return JSON.parse(raw.replace(/'/g, '"'));
	} catch (e) {
		console.error(`TippyJS: Lỗi định dạng JSON trong ${attr}`, raw, e);
		return {};
	}
};

export const initTooltip = () => {
	const triggers = document.querySelectorAll('[data-tooltip-options]');

	if (triggers.length === 0) return;

	const instances = [];

	triggers.forEach((trigger) => {
		const options = parseOptions(trigger, 'data-tooltip-options');
		
		const templateID = options.template;
		const placement = options.address || 'top';
		const isActive = options.active === true;
		// Mặc định là 'mouseenter focus' (hover), có thể truyền 'click' hoặc combine
		const triggerMode = options.trigger || 'mouseenter focus';
		const destUrl = options.href;
		
		if (!templateID) return;

		const templateEl = document.getElementById(templateID);

		if (templateEl) {
			const instance = tippy(trigger, {
				content: templateEl.innerHTML,
				allowHTML: true,
				placement: placement, // top, bottom, left, right, auto
				interactive: true,
				trigger: triggerMode,
				showOnCreate: isActive,
				appendTo: document.body,
				onShow(instance) {
					// Ẩn tất cả các tooltip khác khi hiển thị cái này
					instances.forEach((tippyInstance) => {
						if (tippyInstance !== instance) {
							tippyInstance.hide();
						}
					});
				},
				...options // Cho phép ghi đè bất kỳ option nào của Tippy qua JSON
			});
			instances.push(instance);

			// Nếu có href thì click vào sẽ chuyển trang (giả lập thẻ a)
			if (destUrl) {
				trigger.style.cursor = 'pointer';
				trigger.addEventListener('click', (e) => {
					// Nếu bản thân nó là thẻ a thì để mặc định, còn không thì tự redirect
					if (trigger.tagName.toLowerCase() !== 'a') {
						e.preventDefault(); // Ngừa behaviour mặc định của button/submit nếu có
						window.location.href = destUrl;
					}
				});
			}
		}
	});
};

/**
 * Hướng dẫn sử dụng Clean Code (Option-based):
 * 
 * Cấu trúc: data-tooltip-options='{"template": "id", "address": "top", "trigger": "click", "href": "url"}'
 * 
 * - template: ID của phần tử chứa nội dung HTML cho tooltip
 * - address: Vị trí hiển thị (top, bottom, left, right, auto)
 * - trigger: Sự kiện kích hoạt (mouseenter, click, focus, mouseenter click)
 * - active: true/false (tự động hiện khi load trang)
 * - href: URL chuyển trang khi click vào trigger (nếu không phải thẻ <a>)
 * 
 * Các CSS selector được sinh ra: .tippy-box, .tippy-content, .tippy-arrow
 */
