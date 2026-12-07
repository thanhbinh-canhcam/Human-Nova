#!/usr/bin/env python3
"""
Suocer-Pug UI & Slicing Rule Linter
==================================
Kiểm tra tự động các quy tắc cắt giao diện bắt buộc:
1. Chia width layout/cột bắt buộc bằng % (cấm px cố định).
2. Responsive modifier (md:, lg:, xl:, 2xl:) bắt buộc có variant rem: (lg:rem:, xl:rem:).
3. Tuyệt đối CẤM sử dụng .swiper-dynamic-config.
4. Thụt lề bắt buộc dùng Tab (\t), cấm dùng Spaces trong .sass và .pug.
5. Cú pháp aspect-ratio ảnh bắt buộc dùng class="img-ratio ratio:pt-[H_W]" (cấm .ratio:pt-[...]).
6. Cấm viết raw CSS properties (width: .., font-size: ..) trực tiếp trong SASS thay vì @apply.
7. Tuyệt đối CẤM viết utility classes Tailwind vào file Pug (chuyển sang SASS @apply).
8. Card Component trong Pug bắt buộc là thẻ a mang class group (a.item-*.group).
9. Cấm chuỗi transition Tailwind thuần dài dòng (transition-all duration-300...); bắt buộc dùng token cấu hình sẵn (.transition-300, .ease-in-out-300, .linear-300, .transition-smooth...).
10. Cấm giữ nguyên thông số [Npx] trần từ Figma trong @apply.
11. Cấm dùng group-hover:* — bắt buộc viết khối SASS tường minh (.group:hover &, &:hover) theo chuẩn _core/animation.sass:L5-L8.
12. Cấm viết lại hiệu ứng zoom ảnh (scale-105 / scale(1.05)) trong modules/*.sass khi đã có .zoom-img.
13. Chia @apply thành cụm nhỏ dễ debug (tối đa 7 utility tokens/dòng trong modules/*.sass).
14. Cấm tạo thẻ trang trí rỗng thừa trong modules/*.pug (.overlay, .bg-overlay, .line, .divider, .separator...) — dùng ::before/::after hoặc border 1 phía.
15. Gom toàn bộ override mỗi breakpoint vào 1 khối @screen <bp> thống nhất cho mỗi section/component trong modules/*.sass (cấm xé lẻ nhiều @screen trùng breakpoint).
16. Cấm data-swiper-options / data-embla-options JSON attributes trong .pug và .js ngoài thư viện swiper.js/embla.js.
17. Cấm hardcode mã màu Hex (#fff, #123456) trong modules/*.sass — phải khai báo token trong tailwind.config.js / styles-variants.sass.
18. Token .title-14..64 chỉ dành cho Icon; cấm áp lên thẻ text/heading (h1..h6, p, .title-heading, .sub-item-title, .subtitle, .desc).
19. Cấm reset gutter bằng :first-child/:last-child { pl-0 / pr-0 } trong modules/*.sass — dùng --gutter-x trên .row.
20. Cấm gắn data-gsap="..." trực tiếp lên +PugImg/+Img/.img-ratio/.sub-item-thumb/img/video hoặc .filter-dropdown trong .pug.
21. Cấm bọc pxToRem() quanh thuộc tính DOM sống (offsetHeight/Width, clientHeight/Width, scrollHeight/Width, getBoundingClientRect) trong .js.
22. Thư mục/tên file module phải đặt PascalCase {Module}{Purpose} (vd: Home/HomeBanner), cấm dạng số (Home-1, Section1) hoặc tên cụt (Banner).
23. Cấm viết aspect-ratio hoặc padding-top thủ công trên .img-ratio/.sub-item-thumb trong modules/*.sass — dùng class="img-ratio ratio:pt-[H_W]" ở Pug.
24. Cấm dùng helper đã loại bỏ `clampRem:*` trong .sass (dùng `setVw-*` hoặc `rem:`).
25. Cấm đặt tên selector trùng class tiện ích Tailwind (.prose, .shadow, .flex, .grid, .text-center) ở mức độc lập trong modules/*.sass.

Sử dụng:
    python .agent/scripts/lint_ui_rules.py                 # Quét các file git modified/untracked
    python .agent/scripts/lint_ui_rules.py --all           # Quét toàn bộ src/components và src/pages
    python .agent/scripts/lint_ui_rules.py path/to/file    # Quét file cụ thể
"""

import sys
import os
import re
import argparse
import subprocess
from pathlib import Path

# ANSI colors
RED = '\033[91m'
GREEN = '\033[92m'
YELLOW = '\033[93m'
CYAN = '\033[96m'
BOLD = '\033[1m'
RESET = '\033[0m'

def get_changed_files():
    """Lấy danh sách các file pug, sass, js đang được sửa đổi trong git"""
    files = set()
    try:
        # Files changed in working tree
        out = subprocess.check_output(
            ['git', 'status', '--porcelain'],
            stderr=subprocess.DEVNULL,
            text=True
        )
        for line in out.splitlines():
            line = line.strip()
            if not line:
                continue
            parts = line.split(maxsplit=1)
            if len(parts) == 2:
                path = parts[1]
                if '->' in path: # rename
                    path = path.split('->')[1].strip()
                if path.endswith(('.sass', '.pug', '.js')) and path.startswith('src'):
                    files.add(path)
    except Exception:
        pass
    return list(files)

def lint_file(file_path):
    """Kiểm tra 1 file cụ thể và trả về danh sách lỗi [(line_num, message, line_text)]"""
    errors = []
    path_str = str(file_path).replace('\\', '/')
    ext = file_path.suffix.lower()

    try:
        with open(file_path, 'r', encoding='utf-8', errors='ignore') as f:
            lines = f.readlines()
    except Exception as e:
        return [(0, f"Không thể đọc file: {e}", "")]

    is_sass = ext == '.sass'
    is_pug = ext == '.pug'
    is_js = ext == '.js'
    is_module = 'components/modules' in path_str

    # Bỏ qua các file core hệ thống nếu quét --all
    if '_mixins.sass' in path_str or 'styles-variants.sass' in path_str or 'styles-components.sass' in path_str:
        return []

    screen_seen = {}
    selector_stack = []  # [(indent_tabs, selector_text)]

    # RULE 22: Đặt tên thư mục module bắt buộc {Module}{Purpose} PascalCase (cấm Home-1, Section1, tên cụt)
    if is_module and (is_sass or is_pug) and 'components/modules/' in path_str:
        rel_parts = path_str.split('components/modules/', 1)[1].split('/')
        if len(rel_parts) >= 3:
            module_name, section_folder = rel_parts[0], rel_parts[1]
            if (
                not re.match(rf'^{re.escape(module_name)}[A-Z][a-zA-Z0-9]*$', section_folder)
                or re.search(r'(?:[-_]|\d+$)', section_folder)
            ):
                errors.append((
                    1,
                    f"❌ Tên thư mục module '{module_name}/{section_folder}' sai chuẩn. Bắt buộc '{module_name}<Purpose>' PascalCase (vd: '{module_name}/{module_name}Banner'), cấm số thứ tự hoặc gạch nối.",
                    section_folder
                ))

    css_prop_re = re.compile(
        r'^(?:color|background|background-color|border|border-color|padding|padding-[a-z]+|margin|margin-[a-z]+|'
        r'width|height|max-width|min-width|max-height|min-height|position|display|font-[a-z]+|'
        r'aspect-ratio|transition|transform|opacity|content|top|left|right|bottom|z-index|gap|overflow):'
    )

    for i, line in enumerate(lines):
        line_num = i + 1
        raw_line = line.rstrip('\r\n')
        stripped = raw_line.strip()

        # Bỏ qua dòng trống hoặc comment
        if not stripped or stripped.startswith('//') or stripped.startswith('/*') or stripped.startswith('*'):
            continue

        # Cập nhật selector stack chính xác theo thụt lề tab trong .sass
        if is_sass:
            indent_tabs = len(raw_line) - len(raw_line.lstrip('\t'))
            while selector_stack and selector_stack[-1][0] >= indent_tabs:
                selector_stack.pop()
            if (
                not stripped.startswith('@')
                and not stripped.startswith('+')
                and not stripped.startswith('$')
                and not css_prop_re.match(stripped)
            ):
                selector_stack.append((indent_tabs, stripped))

        # RULE 3: Cấm class .swiper-dynamic-config
        if 'swiper-dynamic-config' in stripped:
            # Cho phép nếu là comment hoặc chính file swiper.js
            if not ('swiper.js' in path_str and ('function' in stripped or '//' in stripped)):
                errors.append((
                    line_num,
                    "🚨 TUYỆT ĐỐI CẤM sử dụng .swiper-dynamic-config. Luôn dùng .swiper-column-auto hoặc .swiper-featured-center.",
                    raw_line
                ))

        # RULE 4: Thụt lề bằng spaces trong .sass và .pug (Chỉ bắt lỗi khi đầu dòng có 2+ spaces)
        if (is_sass or is_pug) and re.match(r'^ +[^\s*]', raw_line):
            errors.append((
                line_num,
                "⚠️ Thụt lề phải dùng Tab (\\t), không được dùng Spaces.",
                raw_line
            ))

        # RULE 5: Cấm cú pháp dot notation cho ratio trong Pug: .ratio:pt-[...]
        if is_pug and re.search(r'\.ratio:pt-\[', raw_line):
            errors.append((
                line_num,
                '❌ Cú pháp sai: Pug không hỗ trợ dấu chấm .ratio:pt-[...]. Bắt buộc dùng class="img-ratio ratio:pt-[H_W]".',
                raw_line
            ))

        # RULE 1: Cấm chia width bằng px cố định (w-[...px], rem:w-[...px], lg:w-[...px]) trong modules
        # Cho phép icon/avatar nhỏ (<= 48px)
        if 'components/modules' in path_str:
            width_matches = re.finditer(r'(?:[a-z0-9\-:]+)?(?:rem:)?w-\[(\d+)px\]', stripped)
            for m in width_matches:
                val = int(m.group(1))
                # Nếu width > 48px (chắc chắn là kích thước cột/container/layout)
                if val > 48:
                    errors.append((
                        line_num,
                        f"❌ Cấm chia width bằng px cố định ({m.group(0)}). Bắt buộc chia theo % (vd: w-[calc(W/total*100%)], w-1/2, w-full, .col-*).",
                        raw_line
                    ))

        # RULE 2: Breakpoint responsive (sm:, md:, lg:, xl:, 2xl:) phải có variant rem:
        # Bắt lỗi các dạng: lg:mt-[30px], xl:gap-[40px], md:p-[20px] (thiếu chữ 'rem:')
        bp_px_match = re.search(r'\b(sm|md|lg|xl|2xl):(mt|mb|ml|mr|mx|my|pt|pb|pl|pr|px|py|gap|top|bottom|left|right|inset|min-w|max-w|min-h|max-h)-\[(\d+)px\]', stripped)
        if bp_px_match:
            bp, prop, val = bp_px_match.group(1), bp_px_match.group(2), bp_px_match.group(3)
            errors.append((
                line_num,
                f"❌ Breakpoint thiếu variant rem: '{bp}:{prop}-[{val}px]'. Bắt buộc viết dạng: '{bp}:rem:{prop}-[{val}px]' (hoặc @screen {bp} -> @apply rem:{prop}-[{val}px]).",
                raw_line
            ))

        # RULE 6: Cấm viết raw CSS properties trong SASS module component
        if is_sass and ('components/modules' in path_str):
            # Nhận diện các thuộc tính CSS trần phổ biến không qua @apply
            raw_css_match = re.match(r'^\t+(width|height|max-width|min-width|max-height|min-height|position|display|font-size|margin-left|margin-right|padding|margin|color|background):\s*[^@\s]', raw_line)
            if raw_css_match and not stripped.startswith('&') and not stripped.startswith('$'):
                errors.append((
                    line_num,
                    f"❌ Cấm viết raw CSS declaration '{raw_css_match.group(1)}'. Bắt buộc dùng @apply với Tailwind utilities và design system tokens.",
                    raw_line
                ))

        # RULE 7: CẤM viết utility classes của Tailwind trong file Pug
        # Bắt buộc Pug dùng semantic class (.section-*, .block-*, .item-*, .sub-item-*, .title-heading, .subtitle, .desc, .card, .btn, .group, .zoom-img, .container, .row, .col-*)
        if is_pug and not ('mixin.pug' in path_str):
            # 1. Quét trong class="..." hoặc class='...'
            class_attr_matches = re.finditer(r'class=["\']([^"\']+)["\']', stripped)
            for cm in class_attr_matches:
                class_content = cm.group(1)
                tokens = class_content.split()
                for tok in tokens:
                    if '{' in tok or '?' in tok or (':' in tok and 'ratio:pt-' not in tok and not re.match(r'^(?:sm|md|lg|xl|2xl):', tok)):
                        continue
                    if tok.startswith('img-ratio') or tok.startswith('img-parallax') or tok.startswith('ratio:pt-'):
                        continue
                    if any(tok.startswith(p) for p in ('section-', 'block-', 'item-', 'sub-item-', 'title-', 'btn', 'card', 'sub-', 'meta-', 'arrow', 'icon', 'swiper', 'col-', 'gutter-', 'row', 'container', 'group', 'zoom-img', 'active', 'is-')):
                        continue
                    tw_pattern = r'^(?:(?:sm|md|lg|xl|2xl):)?(?:flex(?:-col|-row|-center|-between)?|grid(?:-cols-\d+)?|items-(?:center|start|end)|justify-(?:between|center|start|end)|[wh]-(?:full|screen|fit|\d+|\[.+?\])|(?:p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap|gap-x|gap-y)-(?:\d+|base|\[.+?\])|bg-(?:white|black|primary|secondary|gray|utility|\w+)|text-(?:white|black|primary|secondary|gray|center|right|left|\w+)|rounded-(?:\w+|\d+)|shadow-(?:\w+)|border-(?:\w+|\d+)|relative|absolute|fixed|overflow-(?:hidden|auto)|z-\d+)$'
                    if re.match(tw_pattern, tok):
                        errors.append((
                            line_num,
                            f"❌ CẤM viết class Tailwind vào file Pug ('{tok}'). Bắt buộc dùng class ngữ nghĩa (.section-*, .block-*, .item-*, .sub-item-*, .title-heading, .subtitle, .desc) và đưa styling @apply vào file SASS tương ứng.",
                            raw_line
                        ))
                        break

            # 2. Quét dot-shorthand trong Pug: e.g. .w-full, .flex, .items-center, .p-4, .bg-white
            dot_tw_match = re.search(r'\.(flex|flex-col|items-center|items-start|items-end|justify-between|justify-center|w-full|h-full|[wh]-\d+|[pm]-\d+|p[xy]-\d+|m[tbrlxy]-\d+|gap-\d+|bg-(?:white|black|primary-\d+)|text-(?:center|white|black|primary-\d+))\b', stripped)
            if dot_tw_match:
                tok = dot_tw_match.group(1)
                if not any(tok.startswith(p) for p in ('btn', 'col', 'card', 'title', 'sub')):
                    errors.append((
                        line_num,
                        f"❌ CẤM viết class Tailwind shorthand '.{tok}' trong file Pug. Bắt buộc dùng class ngữ nghĩa và đưa @apply vào SASS tương ứng.",
                        raw_line
                    ))

        # RULE 8: Card Component trong Pug bắt buộc dùng thẻ 'a' mang class 'group'
        if is_pug and ('components/modules' in path_str):
            if re.search(r'^\t*(?:div)?\.(?:item-[a-zA-Z0-9\-_]+|[a-zA-Z0-9\-_]+-card|card)\b', raw_line):
                if not raw_line.strip().startswith('a.') or '.group' not in raw_line:
                    errors.append((
                        line_num,
                        "⚠️ Card Component trong Pug bắt buộc dùng cú pháp thẻ 'a' mang class 'group' (vd: a.item-[name].group(href=\"#\")) để kích hoạt đồng thời hiệu ứng zoom-img và mover icon.",
                        raw_line
                    ))

        # RULE 9: Cấm viết chuỗi transition Tailwind thuần dài dòng (transition-all duration-300, transition-colors duration-300...)
        if is_sass and '@apply' in stripped:
            verbose_trans = re.search(r'\b(?:transition-(?:all|colors|opacity|transform|shadow)\s+duration-\d+|duration-\d+\s+transition-(?:all|colors|opacity|transform|shadow|\d+))\b', stripped)
            if verbose_trans:
                errors.append((
                    line_num,
                    f"❌ Cấm dùng chuỗi transition Tailwind thuần dài dòng ('{verbose_trans.group(0)}'). Bắt buộc dùng token đã cấu hình tại tailwind.config.js:L692-L717 & L858-L872 (.transition-300, .ease-in-out-300, .linear-300, .transition-smooth, .transition-snappy...).",
                    raw_line
                ))

        # RULE 10: Cấm giữ nguyên thông số [Npx] trần từ Figma trong @apply (phải đổi sang Tailwind token px/4, .heading-*/.body-* hoặc rem:)
        if is_sass and '@apply' in stripped:
            raw_px_matches = re.finditer(r'(?<![\w:-])(?:(?:sm|md|lg|xl|2xl|hover|focus|group-hover):)*(p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap|gap-x|gap-y|space-x|space-y|h|min-w|max-w|min-h|max-h|top|bottom|left|right|inset|text|rounded(?:-(?:t|r|b|l|tl|tr|br|bl))?)-\[(\d+(?:\.\d+)?)px\]', stripped)
            for m in raw_px_matches:
                tok = m.group(0)
                if 'rem:' in tok:
                    continue
                prop, val_str = m.group(1), m.group(2)
                val = int(float(val_str))
                if val <= 1:
                    continue
                hint = f"{prop}-{val // 4 if val % 4 == 0 else round(val / 4, 2)}" if prop not in ('text', 'rounded', 'max-w') and 1 <= val <= 240 else f"rem:{tok}"
                errors.append((
                    line_num,
                    f"❌ Chưa quy đổi thông số Figma '{tok}' sang Tailwind Suocer-Pug (vd: '{hint}' hoặc token .heading-*/.body-* / rem:).",
                    raw_line
                ))

        # RULE 11: Cấm group-hover:* trong .sass và .pug — bắt buộc viết .group:hover &, &:hover
        if (is_sass or is_pug) and re.search(r'(?:^|\s|["\'])group-hover:', stripped):
            errors.append((
                line_num,
                "❌ Cấm dùng 'group-hover:*'. Bắt buộc tách khối SASS tường minh '.group:hover &, &:hover' theo chuẩn src/components/_core/animation.sass:L5-L8.",
                raw_line
            ))

        # RULE 12: Cấm viết lại hiệu ứng zoom ảnh (scale-105 / scale(1.05)) trong modules/*.sass
        if is_sass and is_module and re.search(r'(?:scale-105|scale\(1\.05\))', stripped):
            scope_ctx = ' '.join(s for _, s in selector_stack)
            if any(k in scope_ctx for k in ('.zoom-img', '.sub-item-thumb', 'img')):
                errors.append((
                    line_num,
                    "❌ Không viết lại hiệu ứng zoom ảnh (scale 1.05). Đã có sẵn class '.zoom-img' tại src/components/_core/animation.sass:L1-L8.",
                    raw_line
                ))

        # RULE 13: Chia cụm @apply nhỏ dễ debug (tối đa 7 utility tokens/dòng trong modules/*.sass)
        if is_sass and is_module and stripped.startswith('@apply'):
            apply_body = stripped[6:].replace('#{!important}', '').strip()
            apply_tokens = [t for t in apply_body.split() if t]
            if len(apply_tokens) > 7:
                errors.append((
                    line_num,
                    f"❌ Dòng @apply quá lớn ({len(apply_tokens)} tokens). Hãy chia thành nhiều cụm @apply nhỏ (<= 7 tokens/dòng theo nhóm: Layout/Position, Sizing/Spacing, Visual/Border, Typography/Color, Transition) để dễ debug.",
                    raw_line
                ))

        # RULE 14: Cấm thẻ trang trí rỗng thừa (.overlay, .line, .divider, .separator...) trong modules/*.pug
        if is_pug and is_module:
            decor_match = re.match(
                r'^(\t*)(?:div|span)?\.(?:overlay|bg-overlay|img-overlay|color-overlay|line|divider|separator|border-line|decor-line)(?:\.[a-zA-Z0-9\-_]+)*\s*$',
                raw_line
            )
            if decor_match:
                curr_tabs = len(decor_match.group(1))
                is_empty_tag = True
                for next_line in lines[i + 1:]:
                    next_raw = next_line.rstrip('\r\n')
                    next_stripped = next_raw.strip()
                    if not next_stripped or next_stripped.startswith('//'):
                        continue
                    next_tabs = len(next_raw) - len(next_raw.lstrip('\t'))
                    if next_tabs > curr_tabs:
                        is_empty_tag = False
                    break
                if is_empty_tag:
                    errors.append((
                        line_num,
                        "❌ Thẻ DOM trang trí thừa/rỗng. Với overlay màu hãy dùng '&::before'/'&::after' trên thẻ cha; với line ngăn cách hãy dùng 'border' 1 phía hoặc '&::before'/'&::after'.",
                        raw_line
                    ))

        # RULE 15: Gom @screen thành 1 cụm thống nhất cho mỗi breakpoint trong modules/*.sass
        if is_sass and is_module:
            screen_match = re.match(r'^\t*@screen\s+(xs|sm|md|lg|xl|2xl)\b', raw_line)
            if screen_match:
                bp = screen_match.group(1)
                if bp in screen_seen:
                    errors.append((
                        line_num,
                        f"❌ Trùng '@screen {bp}' (đã khai báo ở dòng {screen_seen[bp]}). Bắt buộc gom toàn bộ override của '@screen {bp}' vào MỘT cụm chung cho từng màn hình thay vì tách rời rạc.",
                        raw_line
                    ))
                else:
                    screen_seen[bp] = line_num

        # RULE 16: Cấm data-swiper-options & data-embla-options trong .pug và .js ngoài thư viện gốc
        if (is_pug or is_js) and not ('swiper.js' in path_str or 'embla.js' in path_str):
            opt_match = re.search(r'\bdata-(?:swiper|embla)-options\b', stripped)
            if opt_match:
                errors.append((
                    line_num,
                    f"🚨 Cấm dùng '{opt_match.group(0)}' (chỉ dùng test). Dùng .swiper-column-auto, .swiper-featured-center, emblaInit() hoặc tách file src/js/modules/{{name}}.js.",
                    raw_line
                ))

        # RULE 17: Cấm hardcode mã màu Hex trong modules/*.sass
        if is_sass and is_module:
            hex_match = re.search(
                r'(?:(?:bg|text|border|fill|stroke|ring|from|to|via)-\[#[0-9a-fA-F]{3,8}\]|^(?:color|background-color|border-color):\s*#[0-9a-fA-F]{3,8}\b)',
                stripped
            )
            if hex_match:
                errors.append((
                    line_num,
                    f"❌ Cấm hardcode màu Hex '{hex_match.group(0)}' trong module SASS. Phải khai báo token tại tailwind.config.js & styles-variants.sass.",
                    raw_line
                ))

        # RULE 18: .title-14..64 chỉ dành cho Icon — cấm dùng cho thẻ text/heading
        if is_sass and is_module and stripped.startswith('@apply'):
            title_icon_match = re.search(r'\btitle-(?:14|16|18|20|24|28|32|40|48|64)\b', stripped)
            if title_icon_match and selector_stack:
                current_sel = selector_stack[-1][1]
                is_text_sel = re.search(r'(?:^|\s|,)(?:h[1-6]|p|\.(?:title-heading|sub-item-title|subtitle|desc|heading))\b', current_sel)
                is_icon_sel = re.search(r'(?:\.icon|\bi\b|svg|::before|::after)', current_sel)
                if is_text_sel and not is_icon_sel:
                    errors.append((
                        line_num,
                        f"❌ Token '{title_icon_match.group(0)}' chỉ dành cho Icon. Với chữ/tiêu đề ('{current_sel}') bắt buộc dùng .heading-* hoặc .body-*.",
                        raw_line
                    ))

        # RULE 19: Cấm reset gutter bằng :first-child/:last-child { pl-0 / pr-0 }
        if is_sass and is_module and any(':first-child' in s or ':last-child' in s for _, s in selector_stack):
            if re.search(r'(?:\b(?:pl-0|pr-0)\b|padding-(?:left|right):\s*0)', stripped):
                errors.append((
                    line_num,
                    "❌ Cấm reset gutter bằng ':first-child/:last-child { pl-0 / pr-0 }'. Hãy chỉnh gutter qua biến '--gutter-x' trên .row.",
                    raw_line
                ))

        # RULE 20: Cấm gắn data-gsap entrance trực tiếp lên media (+PugImg/+Img/img-ratio/img/video) hoặc .filter-dropdown
        if is_pug and 'data-gsap=' in stripped:
            if re.search(r'(?:\+PugImg|\+Img|img-ratio|sub-item-thumb|filter-dropdown|^(?:img|video)\()', stripped):
                errors.append((
                    line_num,
                    "❌ Cấm gắn entrance 'data-gsap=...' trực tiếp lên thẻ ảnh/media hoặc '.filter-dropdown'.",
                    raw_line
                ))

        # RULE 21: Cấm bọc pxToRem() quanh thuộc tính DOM sống trong .js (--vw Sync Rule)
        if is_js:
            px_dom_match = re.search(
                r'pxToRem\s*\([^)]*(?:offsetHeight|offsetWidth|clientHeight|clientWidth|scrollHeight|scrollWidth|getBoundingClientRect)',
                stripped
            )
            if px_dom_match:
                errors.append((
                    line_num,
                    "❌ Sai '--vw Sync Rule': Giá trị DOM sống đã là CSS px, tuyệt đối KHÔNG bọc trong pxToRem(). Xuất trực tiếp `${px}px`.",
                    raw_line
                ))

        # RULE 23: Cấm viết aspect-ratio hoặc padding-top thủ công trên .img-ratio/.sub-item-thumb
        if is_sass and is_module:
            scope_ctx = ' '.join(s for _, s in selector_stack)
            if re.search(r'(?:^aspect-ratio\s*:|\baspect-\[)', stripped) or (
                any(k in scope_ctx for k in ('.img-ratio', '.sub-item-thumb'))
                and re.search(r'(?:^padding-top\s*:|\bpt-\[)', stripped)
            ):
                errors.append((
                    line_num,
                    "❌ Cấm viết 'aspect-ratio' hoặc 'padding-top' thủ công cho ảnh. Đã có class=\"img-ratio ratio:pt-[H_W]\" tại Pug.",
                    raw_line
                ))

        # RULE 24: Cấm dùng helper đã loại bỏ clampRem:* trong .sass
        if is_sass:
            bad_tok = re.search(r'\bclampRem:[a-zA-Z0-9_-]+', stripped)
            if bad_tok:
                errors.append((
                    line_num,
                    f"❌ Helper '{bad_tok.group(0)}' đã bị loại bỏ khỏi tailwind.config.js. Hãy dùng 'setVw-{{prop}}-[min/max]' hoặc 'rem:'.",
                    raw_line
                ))

        # RULE 25: Chống đè class tiện ích/plugin Tailwind ở mức độc lập trong modules/*.sass
        if is_sass and is_module:
            collide_match = re.match(r'^\t*\.(prose|shadow|flex|grid|text-center)\s*$', raw_line)
            if collide_match:
                errors.append((
                    line_num,
                    f"❌ Cấm đặt selector độc lập '.{collide_match.group(1)}' trùng tên tiện ích/plugin Tailwind. Dùng tên ngữ nghĩa hoặc modifier '&.{collide_match.group(1)}'.",
                    raw_line
                ))

        # RULE 26: Ưu tiên gap-base (> 30px) và *-base / section-* (40/60/80/100px) thay cho số lẻ trong @apply
        if is_sass and is_module and stripped.startswith('@apply'):
            in_wide_screen = any(re.search(r'@screen\s+(?:lg|xl|2xl)\b', s) for _, s in selector_stack)
            if not in_wide_screen:
                gap_large_match = re.search(r'(?<![\w:-])(gap(?:-[xy])?)-([89]|[1-5][0-9]|60)\b', stripped)
                if gap_large_match:
                    g_prop = gap_large_match.group(1)
                    errors.append((
                        line_num,
                        f"❌ Gap > 30px ('{gap_large_match.group(0)}') phải ưu tiên dùng '{g_prop}-base'.",
                        raw_line
                    ))
            sp_preset_match = re.search(r'(?<![\w:-])(p|py|px|pt|pb|pl|pr|m|my|mx|mt|mb|ml|mr)-(10|15|20|25)\b', stripped)
            if sp_preset_match:
                sp_prop, sp_num = sp_preset_match.group(1), sp_preset_match.group(2)
                sec_map = {'10': f'{sp_prop}-base', '15': f'section-{sp_prop}-60', '20': f'section-{sp_prop}-80', '25': f'section-{sp_prop}-100'}
                errors.append((
                    line_num,
                    f"❌ Đã có token chuẩn '{sec_map[sp_num]}' — không dùng '{sp_preset_match.group(0)}' trong @apply.",
                    raw_line
                ))

        # RULE 27: Cấm href="#!" trong .pug (gây lỗi querySelector('#!') trong lenis-setup.js)
        if is_pug and re.search(r'href\s*=\s*["\']#!["\']', stripped):
            errors.append((
                line_num,
                "❌ Cấm dùng href=\"#!\" trong .pug (gây lỗi querySelector trong lenis-setup.js) — dùng href=\"#\" hoặc href=\"javascript:void(0)\".",
                raw_line
            ))

    return errors

def _detect_space_unit(lines):
    """Phát hiện đơn vị thụt lề space phổ biến (2 hoặc 4) trong file."""
    counts = []
    for line in lines:
        raw = line.rstrip('\r\n')
        if not raw.strip() or raw.lstrip().startswith('/*') or raw.lstrip().startswith('*'):
            continue
        m = re.match(r'^( +)[^\s*]', raw)
        if m:
            counts.append(len(m.group(1)))
    if not counts:
        return 2
    min_sp = min(counts)
    return 4 if min_sp >= 4 else 2

def fix_file(filepath):
    """Tự động sửa các lỗi cơ học (Rules 2, 4, 5, 9, 10, 13, 24) không cần LLM."""
    path_str = str(filepath).replace('\\', '/')
    is_sass = path_str.endswith('.sass')
    is_pug = path_str.endswith('.pug')
    is_module = 'components/modules' in path_str

    if not (is_sass or is_pug):
        return 0

    try:
        with open(filepath, 'r', encoding='utf-8') as f:
            orig_content = f.read()
    except Exception:
        return 0

    lines = orig_content.splitlines(keepends=True)
    space_unit = _detect_space_unit(lines)
    new_lines = []
    changes = 0

    for line in lines:
        eol = '\r\n' if line.endswith('\r\n') else ('\n' if line.endswith('\n') else '')
        raw = line.rstrip('\r\n')
        fixed = raw

        # RULE 4: Đổi leading spaces -> tabs
        sp_match = re.match(r'^( +)([^\s*].*)$', fixed)
        if sp_match:
            n_tabs = max(1, (len(sp_match.group(1)) + space_unit - 1) // space_unit)
            fixed = ('\t' * n_tabs) + sp_match.group(2)

        # RULE 27: Đổi href="#!" -> href="#" trong Pug
        if is_pug and '#!' in fixed:
            fixed = re.sub(r'href\s*=\s*["\']#!["\']', 'href="#"', fixed)

        # RULE 5: Sửa .ratio:pt-[H_W] dot-shorthand trong Pug -> class="img-ratio ratio:pt-[H_W]"
        if is_pug and '.ratio:pt-[' in fixed:
            ratio_m = re.search(r'(?:\.img-ratio)?\.ratio:pt-\[(\d+_\d+)\]', fixed)
            if ratio_m:
                ratio_val = ratio_m.group(1)
                fixed_wo = re.sub(r'(?:\.img-ratio)?\.ratio:pt-\[\d+_\d+\]', '', fixed, count=1)
                if 'class="' in fixed_wo:
                    fixed_wo = fixed_wo.replace('class="', f'class="img-ratio ratio:pt-[{ratio_val}] ', 1)
                elif "class='" in fixed_wo:
                    fixed_wo = fixed_wo.replace("class='", f"class='img-ratio ratio:pt-[{ratio_val}] ", 1)
                else:
                    # Chèn (class="...") ngay sau selector/tag đầu dòng
                    m_tag = re.match(r'^(\t*[^\s(]+)(.*)$', fixed_wo)
                    if m_tag:
                        fixed_wo = f'{m_tag.group(1)}(class="img-ratio ratio:pt-[{ratio_val}]"){m_tag.group(2)}'
                fixed = fixed_wo

        # RULE 2: Thêm rem: cho breakpoint responsive thiếu rem:
        fixed = re.sub(
            r'\b(sm|md|lg|xl|2xl):(mt|mb|ml|mr|mx|my|pt|pb|pl|pr|px|py|gap|top|bottom|left|right|inset|min-w|max-w|min-h|max-h)-\[(\d+)px\]',
            r'\1:rem:\2-[\3px]',
            fixed
        )

        # RULE 9, 10, 24 trong SASS @apply
        if is_sass and '@apply' in fixed:
            # RULE 24: clampRem:* -> rem:*
            fixed = re.sub(r'\bclampRem:', 'rem:', fixed)

            # RULE 9: transition-* duration-N -> transition-smooth / transition-N
            def _repl_trans(m):
                dur = m.group(1) or m.group(2)
                return 'transition-smooth' if dur == '300' else f'transition-{dur}'

            fixed = re.sub(
                r'\b(?:transition-(?:all|colors|opacity|transform|shadow)\s+duration-(\d+)|duration-(\d+)\s+transition-(?:all|colors|opacity|transform|shadow|\d+))\b',
                _repl_trans,
                fixed
            )

            # RULE 10: Quy đổi [Npx] trần sang spacing token (chia hết 4, <= 240) hoặc rem:
            spacing_props = {
                'p', 'px', 'py', 'pt', 'pb', 'pl', 'pr',
                'm', 'mx', 'my', 'mt', 'mb', 'ml', 'mr',
                'gap', 'gap-x', 'gap-y', 'space-x', 'space-y',
                'h', 'top', 'bottom', 'left', 'right', 'inset'
            }

            def _repl_px(m):
                prefix = m.group(1) or ''
                prop = m.group(2)
                val_str = m.group(3)
                if 'rem:' in prefix:
                    return m.group(0)
                val_f = float(val_str)
                val = int(val_f)
                if val <= 1:
                    return m.group(0)
                if prop in spacing_props and val_f == val and val % 4 == 0 and val <= 240 and not prefix:
                    unit = val // 4
                    if prop in ('gap', 'gap-x', 'gap-y') and unit >= 8:
                        return f'{prop}-base'
                    if prop in ('p', 'py', 'px', 'pt', 'pb', 'pl', 'pr', 'm', 'my', 'mx', 'mt', 'mb', 'ml', 'mr'):
                        if unit == 10:
                            return f'{prop}-base'
                        if unit in (15, 20, 25):
                            return f'section-{prop}-{val}'
                    return f'{prop}-{unit}'
                return f'{prefix}rem:{prop}-[{val_str}px]'

            fixed = re.sub(
                r'(?<![\w:-])((?:(?:sm|md|lg|xl|2xl|hover|focus):)*)(p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap|gap-x|gap-y|space-x|space-y|h|min-w|max-w|min-h|max-h|top|bottom|left|right|inset|text|rounded(?:-(?:t|r|b|l|tl|tr|br|bl))?)-\[(\d+(?:\.\d+)?)px\]',
                _repl_px,
                fixed
            )

            # RULE 26: Chuẩn hóa gap-8..11/13..15 -> gap-base và (p|m)*-(10|15|20|25) -> *-base / section-*-{60|80|100}
            fixed = re.sub(
                r'(?<![\w:-])(gap(?:-[xy])?)-(?:[89]|1[01345])\b',
                r'\1-base',
                fixed
            )
            _sec_preset = {'10': 'base', '15': '60', '20': '80', '25': '100'}
            fixed = re.sub(
                r'(?<![\w:-])(p|py|px|pt|pb|pl|pr|m|my|mx|mt|mb|ml|mr)-(10|15|20|25)\b',
                lambda m: f'{m.group(1)}-base' if m.group(2) == '10' else f'section-{m.group(1)}-{_sec_preset[m.group(2)]}',
                fixed
            )

        # RULE 13: Chia cụm @apply > 7 tokens thành nhiều dòng <= 6 tokens
        stripped_fixed = fixed.strip()
        if is_sass and is_module and stripped_fixed.startswith('@apply'):
            indent_prefix = fixed[:len(fixed) - len(fixed.lstrip('\t'))]
            has_imp = '#{!important}' in stripped_fixed
            body = stripped_fixed[6:].replace('#{!important}', '').strip()
            toks = [t for t in body.split() if t]
            if len(toks) > 7:
                changes += 1
                for idx in range(0, len(toks), 6):
                    chunk = ' '.join(toks[idx:idx + 6])
                    imp_suffix = ' #{!important}' if has_imp else ''
                    new_lines.append(f'{indent_prefix}@apply {chunk}{imp_suffix}{eol}')
                continue

        if fixed != raw:
            changes += 1
        new_lines.append(fixed + eol)

    if changes > 0:
        with open(filepath, 'w', encoding='utf-8') as f:
            f.writelines(new_lines)
    return changes

def main():
    parser = argparse.ArgumentParser(description="Suocer-Pug UI Rule Linter")
    parser.add_argument('files', nargs='*', help="Các file cần kiểm tra")
    parser.add_argument('--all', action='store_true', help="Quét toàn bộ components và pages trong src/")
    parser.add_argument('--fix', action='store_true', help="Tự động sửa các lỗi cơ học (Rules 2, 4, 5, 9, 10, 13, 24) trước khi lint")
    args = parser.parse_args()

    files_to_check = []

    if args.files:
        for f in args.files:
            p = Path(f)
            if p.is_file():
                files_to_check.append(p)
            elif p.is_dir():
                for ext in ('*.sass', '*.pug', '*.js'):
                    files_to_check.extend(p.rglob(ext))
    elif args.all:
        src_path = Path('src')
        if src_path.exists():
            for ext in ('*.sass', '*.pug', '*.js'):
                files_to_check.extend(src_path.rglob(ext))
    else:
        # Mặc định: Quét các file đang sửa đổi trong git (chỉ kiểm tra file đang code)
        changed = get_changed_files()
        if changed:
            files_to_check = [Path(f) for f in changed if Path(f).exists()]
        else:
            print(f"{BOLD}{GREEN}✔ Git sạch: Không có file src/ nào đang sửa đổi cần kiểm tra.{RESET}")
            print(f"{CYAN}💡 Mẹo: Dùng 'npm run lint:ui -- --all' nếu muốn quét toàn bộ mã nguồn.{RESET}\n")
            return 0

    if not files_to_check:
        print(f"{GREEN}✔ Không có file nào cần kiểm tra.{RESET}")
        return 0

    if args.fix:
        total_fixed_lines = 0
        fixed_files = 0
        for f in files_to_check:
            n = fix_file(f)
            if n > 0:
                fixed_files += 1
                total_fixed_lines += n
        print(f"{BOLD}{CYAN}🔧 Auto-Fix: Đã sửa {total_fixed_lines} dòng tại {fixed_files} file.{RESET}")

    total_errors = 0
    files_with_errors = 0

    print(f"\n{BOLD}{CYAN}🔍 Đang kiểm tra {len(files_to_check)} files theo chuẩn Suocer-Pug Skill...{RESET}\n")

    for f in files_to_check:
        errors = lint_file(f)
        if errors:
            files_with_errors += 1
            total_errors += len(errors)
            print(f"{BOLD}{RED}❌ {f}{RESET}")
            for line_num, msg, text in errors:
                print(f"   {YELLOW}Dòng {line_num}:{RESET} {msg}")
                if text:
                    print(f"      {text.strip()}")
            print()

    if total_errors > 0:
        print(f"{BOLD}{RED}⛔ TỔNG CỘNG: {total_errors} lỗi vi phạm tại {files_with_errors} file.{RESET}")
        print(f"{YELLOW}👉 Vui lòng sửa lại các lỗi trên trước khi bàn giao!{RESET}\n")
        return 1
    else:
        print(f"{BOLD}{GREEN}✅ TẤT CẢ FILE ĐỀU ĐẠT CHUẨN SKILL (Zero Rule Violations)!{RESET}\n")
        return 0

if __name__ == '__main__':
    sys.exit(main())

