/**
 * cc-woocommerce.js
 * WooCommerce frontend handler cho dự án CanhCam
 *
 * ─── FEATURE FLAGS (DEPLOY) ───────────────────────────────────────────────
 * Để bật/tắt từng module, chỉnh window.cc_woocommerce_params.DEPLOY
 * hoặc đổi giá trị mặc định trong DEPLOY_DEFAULTS bên dưới.
 *
 * Ví dụ tắt quick-add khi không cần:
 *   window.cc_woocommerce_params = { DEPLOY: { quickAddToCart: false } };
 * ─────────────────────────────────────────────────────────────────────────
 */
;(function ($) {
	"use strict";

	// ─── DEPLOY FLAGS – mặc định bật tất cả ────────────────────────────────
	var DEPLOY_DEFAULTS = {
		cart:            true,  // Mini-cart drawer + overlay
		quickAddToCart:  true,  // Nút thêm nhanh trên listing
		quantityHandler: true,  // Nút +/- số lượng
		search:          true,  // Live search suggest
		checkout:        true,  // Coupon form trang checkout
		ordersList:      true,  // Danh sách đơn hàng (hủy đơn)
		productDetail:   true,  // Biến thể sản phẩm + slide gallery
		loadingBar:      true,  // Thanh progress bar NProgress-style
	};

	// Merge với params được truyền từ PHP
	function getDeployConfig() {
		var userDeploy = (window.cc_woocommerce_params || {}).DEPLOY || {};
		var merged = {};
		var key;
		for (key in DEPLOY_DEFAULTS) {
			merged[key] = (userDeploy.hasOwnProperty(key)) ? userDeploy[key] : DEPLOY_DEFAULTS[key];
		}
		return merged;
	}

	var wooParams = window.cc_woocommerce_params || {};

	var CCWooCommerce = {

		params: wooParams,

		// ─── CORE INIT ───────────────────────────────────────────────────────
		init: function () {
			var D = getDeployConfig();
			if (D.loadingBar)      CCWooCommerce.loadingBar.init();
			if (D.cart)            CCWooCommerce.cart.init();
			if (D.quantityHandler) CCWooCommerce.quantityHandler.init();
			if (D.productDetail)   CCWooCommerce.productDetail.init();
			if (D.search)          CCWooCommerce.search.init();
			if (D.ordersList)      CCWooCommerce.ordersList.init();
			if (D.checkout)        CCWooCommerce.checkout.init();
		},

		// ─── LOADING BAR ─────────────────────────────────────────────────────
		// CSS: .woo-loading-bar trong _base.sass
		loadingBar: {
			$bar: null,
			_timer: null,

			init: function () {
				if (!$('#woo-loading-bar').length) {
					$('<div id="woo-loading-bar" class="woo-loading-bar"></div>').prependTo('body');
				}
				this.$bar = $('#woo-loading-bar');
			},

			start: function () {
				if (!this.$bar) return;
				clearTimeout(this._timer);
				this.$bar.removeClass('is-complete').addClass('is-active');
			},

			complete: function () {
				var self = this;
				if (!this.$bar) return;
				this.$bar.addClass('is-complete');
				this._timer = setTimeout(function () {
					self.$bar.removeClass('is-active is-complete');
				}, 500);
			},
		},

		// ─── PRODUCT DETAIL ──────────────────────────────────────────────────
		productDetail: {
			init: function () {
				this.watchVariation();
			},
			watchVariation: function () {
				$(document).on('change paste keyup', 'input.variation_id', function () {
					var variationId = $(this).val();
					if (!variationId) return;

					$('.price-range-fake').hide();
					$('.product-price-wrap').removeClass('loading');
					$('.content.format-content').hide();
					$('.content.format-content[data-variation-id="' + variationId + '"]').show();

					var dataStr = $('form.variations_form').attr('data-product_variations');
					if (dataStr) {
						try {
							var variations = JSON.parse(dataStr);
							var current = null;
							for (var i = 0; i < variations.length; i++) {
								if (variations[i].variation_id == variationId) { current = variations[i]; break; }
							}
							if (current) {
								if (current.sku)        $('.product-sku').text(current.sku);
								if (current.price_html) $('.product-price-wrap .product-price .price').html(current.price_html);
							}
						} catch (e) {}
					}

					// Slide ảnh tương ứng
					$('.product-main-image .swiper-slide').each(function (index) {
						if ($(this).data('variation-id') == variationId) {
							if (window.productDetail) window.productDetail.slideTo(index);
							return false;
						}
					});
				});
				setTimeout(function () {
					$('.product-price-wrap').removeClass('loading');
				}, 1000);
			},
		},

		// ─── QUANTITY HANDLER ────────────────────────────────────────────────
		quantityHandler: {
			init: function () {
				// Decimal helper
				if (!String.prototype.getDecimals) {
					String.prototype.getDecimals = function () {
						var match = ('' + this).match(/(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/);
						if (!match) return 0;
						return Math.max(0, (match[1] ? match[1].length : 0) - (match[2] ? +match[2] : 0));
					};
				}

				$(document).on(
					'click',
					'.quantity .plus, .quantity .minus, .product-quantity .plus, .product-quantity .minus',
					this.handleClick
				);
				$(document).on('input', '.product-quantity .qty', this.handleInput);
			},

			handleClick: function (e) {
				var $button   = $(e.currentTarget);
				var $qty      = $button.closest('.quantity, .product-quantity').find('.qty');
				var current   = parseFloat($qty.val()) || 0;
				var max       = parseFloat($qty.attr('max'));
				var min       = parseFloat($qty.attr('min'));
				var step      = $qty.attr('step');
				var isCart    = $button.closest('.product-quantity').length > 0;

				if (isNaN(max)) max = '';
				if (isNaN(min)) min = isCart ? 1 : 0;
				if (!step || step === 'any' || isNaN(parseFloat(step))) step = 1;

				var newVal = current;
				if ($button.is('.plus')) {
					newVal = (max && current >= max) ? max : (current + parseFloat(step)).toFixed(step.toString().getDecimals());
				} else {
					newVal = (min && current <= min) ? min : (current > 0 ? (current - parseFloat(step)).toFixed(step.toString().getDecimals()) : 0);
				}

				$qty.val(newVal);
				if (isCart) {
					CCWooCommerce.quantityHandler.updateCartAjax($qty, newVal);
				} else {
					$qty.trigger('change');
				}
			},

			handleInput: function (e) {
				var $qty  = $(e.currentTarget);
				var val   = parseFloat($qty.val());
				var max   = parseFloat($qty.attr('max'));
				var min   = parseFloat($qty.attr('min'));

				if (isNaN(val)) return;
				if (!isNaN(max) && val > max) { $qty.val(max); return; }
				if (!isNaN(min) && val < min) { $qty.val(min); return; }
				CCWooCommerce.quantityHandler.updateCartAjax($qty, val);
			},

			updateCartAjax: function ($qty, quantity) {
				var nameAttr = $qty.attr('name');
				if (!nameAttr) return;
				var match = nameAttr.match(/\[(.*?)\]/);
				if (!match) return;
				var cartKey = match[1];

				if ($qty.closest('.woocommerce-cart-form').length) {
					$('[name="update_cart"]').removeAttr('disabled').trigger('click');
				}

				$.ajax({
					type: 'POST',
					url: woocommerce_params.ajax_url,
					data: { action: 'update_cart_item', cart_item_key: cartKey, quantity: quantity },
					beforeSend: function () {
						$('.mini-cart-wrapper').addClass('loading');
						$('.mini-cart-wrapper .mini-cart-spinner').show();
					},
					success: function (res) {
						if (res.fragments) {
							if (res.fragments['div.widget_shopping_cart_content'])
								$('.widget_shopping_cart_content').replaceWith(res.fragments['div.widget_shopping_cart_content']);
							if (res.fragments['.count-cart'])
								$('.count-cart').replaceWith(res.fragments['.count-cart']);
						}
						$(document.body).trigger('wc_fragment_refresh');
					},
					error: function (xhr, status, err) {
						console.error('Cart update error:', status, err);
					},
					complete: function () {
						$('.mini-cart-wrapper').removeClass('loading');
						$('.mini-cart-wrapper .mini-cart-spinner').hide();
					},
				});
			},
		},

		// ─── LIVE SEARCH ─────────────────────────────────────────────────────
		search: {
			_timer: null,
			INTERVAL: 150,

			init: function () {
				var self        = this;
				var $input      = $('input[name="s"]');
				var $suggest    = $('.header-search-suggest');
				var $headerSearch = $('.wrap-form-search-result');

				$input.on('keyup', function () {
					clearTimeout(self._timer);
					if (!$input.val()) { $suggest.empty(); return; }
					self._timer = setTimeout(function () { self.doSearch($input.val(), $suggest, $headerSearch); }, self.INTERVAL);
				});
				$input.on('keydown', function () { clearTimeout(self._timer); });
				$(document).on('click', function (e) {
					if (!$(e.target).closest('.header-search').length) $suggest.empty();
				});
			},

			doSearch: function (keyword, $suggest, $headerSearch) {
				if (keyword.length < 3) return;
				$headerSearch.addClass('loading');

				$.ajax({
					url: woocommerce_params.ajax_url,
					method: 'POST',
					data: { action: 'product_category_search', keyword: keyword },
					success: function (res) {
						if (res.success && res.data) {
							$.each(res.data, function (i, cat) {
								$suggest.append('<div class="item-search-suggest category-suggest"><div class="category-title"><a href="' + cat.link + '">' + cat.name + '</a></div></div>');
							});
						}
					},
				});

				$.ajax({
					url: woocommerce_params.ajax_url,
					method: 'POST',
					data: { action: 'product_search', keyword: keyword },
					success: function (res) {
						$headerSearch.removeClass('loading');
						if (res.success && res.data && res.data.length) {
							$.each(res.data, function (i, p) {
								$suggest.append('<div class="item-search-suggest"><div class="img"><a href="' + p.link + '"><img src="' + p.image + '" alt="' + p.title + '"></a></div><div class="content"><div class="product-title"><h3><a href="' + p.link + '">' + p.title + '</a></h3></div><div class="product-price"><span>' + p.price + '</span></div></div></div>');
							});
						} else {
							$suggest.append('<p class="no-result p-5">' + (CCWooCommerce.params.no_result || 'Không tìm thấy kết quả.') + '</p>');
						}
					},
					error: function () { $headerSearch.removeClass('loading'); },
				});
			},
		},

		// ─── CART MODULE ─────────────────────────────────────────────────────
		cart: {
			init: function () {
				this.miniCart();
				if (getDeployConfig().quickAddToCart) this.quickAddToCart();
			},

			// Hàm tiện ích đóng cart
			closeCart: function () {
				$('body').removeClass('show-cart');
				$('.cart-overlay').removeClass('active');
				$('.mini-cart-wrapper').removeClass('active open');
			},

			miniCart: function () {
				var self = this;

				$(document).on('click', '.cart-overlay', function () { self.closeCart(); });
				$(document).on('click', '.mini-cart-wrapper .close, .mini-cart-wrapper button.close', function () { self.closeCart(); });
				$(document).on('click', '.overlay', function () { if ($('body').hasClass('show-cart')) self.closeCart(); });
				$(document).on('keyup', function (e) { if (e.key === 'Escape') self.closeCart(); });

				$(document).on('click', '.open-cart:not(.disabled)', function () {
					if ($('body').hasClass('show-cart')) {
						self.closeCart();
					} else {
						$('body').addClass('show-cart');
						$('.cart-overlay').addClass('active');
						$('.mini-cart-wrapper').addClass('active');
					}
				});
			},

			quickAddToCart: function () {
				var self = this;
				$(document).on('click', '.quick-add-to-cart', function (e) {
					e.preventDefault();
					var $btn = $(this);
					if ($btn.hasClass('disable')) return;

					var productId = $btn.data('product-id');
					if (!productId) { console.error('quick-add: missing product-id'); return; }

					var data = {
						action:       'woocommerce_ajax_add_to_cart',
						product_id:   productId,
						quantity:     $btn.data('quantity') || 1,
						variation_id: $btn.data('variation-id') || 0,
					};

					if (getDeployConfig().loadingBar) CCWooCommerce.loadingBar.start();

					$.ajax({
						type: 'post',
						url: CCWooCommerce.params.ajax_url,
						data: data,
						beforeSend: function () { $btn.addClass('disable loading'); },
						complete: function () {
							$btn.removeClass('loading');
							if (getDeployConfig().loadingBar) CCWooCommerce.loadingBar.complete();
						},
						success: function (res) {
							if (res.error) {
								alert(res.message || 'Có lỗi khi thêm vào giỏ hàng.');
								$btn.removeClass('disable');
								return;
							}
							if (res.fragments) {
								if (res.fragments['div.widget_shopping_cart_content'])
									$('.widget_shopping_cart_content').replaceWith(res.fragments['div.widget_shopping_cart_content']);
								if (res.fragments['.count-cart'])
									$('.count-cart').replaceWith(res.fragments['.count-cart']);
								if (res.fragments['.cart-number'])
									$('.cart-number').replaceWith(res.fragments['.cart-number']);
							}
							$(document.body).trigger('added_to_cart', [res.fragments, res.cart_hash, $btn]);
							$btn.addClass('added');
							$('body').addClass('show-cart');
							$('.cart-overlay').addClass('active');
							$('.mini-cart-wrapper').addClass('active');
						},
						error: function (xhr, status, err) {
							console.error('AJAX add to cart failed:', status, err);
							$btn.removeClass('disable loading');
						},
					});
				});
			},
		},

		// ─── CHECKOUT ────────────────────────────────────────────────────────
		checkout: {
			init: function () {
				$(document).on('click',    '.toggle-coupon-form',                                      this.toggleForm.bind(this));
				$(document).on('click',    '.ajax-apply-coupon',                                       this.applyClick.bind(this));
				$(document).on('keypress', '.ajax-coupon-form input[type="text"]',                     this.applyKeypress.bind(this));
				$(document).on('click',    '.woocommerce-remove-coupon',                               this.removeCoupon.bind(this));
				$(document).on('submit',   '.ajax-coupon-form',                                        this.preventSubmit.bind(this));
			},

			preventSubmit: function (e) {
				e.preventDefault();
				$(e.currentTarget).find('.ajax-apply-coupon').trigger('click');
			},

			toggleForm: function (e) {
				e.preventDefault();
				var $form = $('.ajax-coupon-form');
				if ($form.is(':visible')) {
					$form.slideUp(300);
					$(e.currentTarget).find('span').text('Nhập mã giảm giá');
				} else {
					$form.slideDown(300);
					$(e.currentTarget).find('span').text('Ẩn mã giảm giá');
					setTimeout(function () { $form.find('input[type="text"]').first().focus(); }, 350);
				}
			},

			applyClick: function (e) {
				e.preventDefault();
				var $btn   = $(e.currentTarget);
				var $form  = $btn.closest('.ajax-coupon-form');
				var $input = $form.find('input[type="text"]').first();
				var $msgs  = $form.find('.coupon-messages');
				this.process($btn, $input, $msgs);
			},

			applyKeypress: function (e) {
				if (e.which !== 13) return;
				e.preventDefault();
				var $input = $(e.currentTarget);
				var $form  = $input.closest('.ajax-coupon-form');
				var $btn   = $form.find('.ajax-apply-coupon');
				var $msgs  = $form.find('.coupon-messages');
				this.process($btn, $input, $msgs);
			},

			process: function ($btn, $input, $msgs) {
				var code = ($input.val() || '').trim();
				if ($msgs.length) $msgs.empty();
				if (!code) { this.showMsg($msgs, 'error', 'Vui lòng nhập mã giảm giá.'); return; }

				var self = this;
				$btn.prop('disabled', true).addClass('loading').text('Đang xử lý...');

				$.ajax({
					type: 'POST',
					url: CCWooCommerce.params.ajax_url,
					data: {
						action:      'apply_coupon_ajax',
						coupon_code: code,
						security:    CCWooCommerce.params.apply_coupon_nonce || '',
					},
					success: function (res) {
						$btn.prop('disabled', false).removeClass('loading').text('Áp dụng');
						if (res.success) {
							self.showMsg($msgs, 'success', res.data && res.data.message ? res.data.message : 'Mã đã được áp dụng!');
							$input.val('');
							$('body').trigger('update_checkout');
							$(document.body).trigger('wc_fragment_refresh');
						} else {
							self.showMsg($msgs, 'error', res.data && res.data.message ? res.data.message : 'Mã không hợp lệ.');
						}
					},
					error: function () {
						$btn.prop('disabled', false).removeClass('loading').text('Áp dụng');
						self.showMsg($msgs, 'error', 'Có lỗi xảy ra. Vui lòng thử lại.');
					},
				});
			},

			removeCoupon: function (e) {
				e.preventDefault();
				var code = $(e.currentTarget).data('coupon');
				if (!code) return;
				$.ajax({
					type: 'POST',
					url: CCWooCommerce.params.ajax_url,
					data: {
						action:      'remove_coupon_ajax',
						coupon_code: code,
						security:    CCWooCommerce.params.remove_coupon_nonce || '',
					},
					success: function () {
						$('body').trigger('update_checkout');
						$(document.body).trigger('wc_fragment_refresh');
					},
				});
			},

			showMsg: function ($container, type, text) {
				if (!$container || !$container.length) { alert(text); return; }
				var cls = type === 'success' ? 'woocommerce-message' : 'woocommerce-error';
				$container.html('<div class="' + cls + '" role="alert">' + text + '</div>');
			},
		},

		// ─── ORDERS LIST ─────────────────────────────────────────────────────
		ordersList: {
			init: function () {
				$(document).on('click', '.woocommerce-button.button.cancel', function (e) {
					var href = e.target.href;
					if (!href) { e.preventDefault(); return false; }
					var params = new URL(href).searchParams;
					if (params.has('cancel_order')) {
						if (!window.confirm(CCWooCommerce.params.cancel_order_confirm || 'Bạn có chắc muốn hủy đơn hàng này?')) {
							e.preventDefault();
							return false;
						}
					} else {
						e.preventDefault();
						return false;
					}
				});
			},
		},
	};

	// ─── DOM READY ───────────────────────────────────────────────────────────
	$(document).ready(function () {
		CCWooCommerce.init();
	});

	// Expose globally
	window.CCWooCommerce = CCWooCommerce;

}(jQuery));
