// ==UserScript==
// @name         悬浮窗中文字幕 · 自动外挂
// @namespace    https://github.com/lingyuncrystal/pip-zh-subtitle
// @author       lingyuncrystal
// @license      MIT
// @icon         data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAAXNSR0IArs4c6QAAADhlWElmTU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAAqACAAQAAAABAAAAQKADAAQAAAABAAAAQAAAAABlmWCKAAADf0lEQVR4Ae1bP28TMRR/tigTCxJqSReaioopUQUViAGmDkggtg5IXRDwHfgI/Q78W5AY2BADQycYEChFVcqCGjWwNKJCYmFqJJv37mLHvdylbprk7Dt78fn52X6/n599jnMPIKRyM8BOAJ9VqrVbTLB7krOb2G4JG58HYGdP0McEVOWhBPiLHe8yIT9LLt932jufsIzi45MNAXz+Uv0hcP4Uu7t8fJdOaLRAiI39X81XaI0YZtFQAi5U61dmgL9GpZVhnbhahy7Q6IJY/9Nu/siyMZOAykL9DjD2lgE7l9XYB7kE+Q+kXOv8bH5IszeVAALPGH+HDWbSGnko60op7qeRMEBA7Pas4fvMJyeJPKELciW5HHhCkcdr3m+3T2CKijShhA0LRzAfKdBu7+uGlwY6KSNs0RvNqDhjPLPeq84Q9R9nry7C7LXFvsDhp4OtPTj4tpduYfw6f4mV0TlBE3BxoXYbhZnveQJfe7Ka3qlj0h3YzCYAMdKBDg9LH8lsvQS4ZHcdwzExc+g0qzrXHkDH24FXgtJK5ORev9HNXEpz6KG0TG1S7ygfqWoCsLRk05h0CPz3Z5u26lPSW7UmAA3SWPUSwNnHHzblSCZWTUD+v+qmSX7/F6xBwDQNcGesQIA7c5GPJcED8uHdnVGDB7gzF/lYEjwgH97dGTV4gDtzkY8lwQPy4d2dUYMHuDMX+Vhi3ghZW0DXTwBuXZDGNllD0IojERBdkVvev+mRHH0o/R5g7QH0ZwPdt/uQyFbbZE8AXoVn/ttiO5qDeqVfAoEAB71yqiaV3gOsN8Fh0/Lg68aw6onVvblOH66dLpXeAwIBp3Mg/1vrTwLmq8tWn5b6DzlGsN/ejrCHJVCUGR0Vh+EB8nDUTvxr18eqCcANgD45L0UysZoHoV1EPzcuBsZ9OBrHocfARlijpD2Agg2UsOi5iVUTQJEWRQeu8JlYNQG9MJOWUipw3uphjSDqgxCV8EPiR/i98PMCg8cAGvEYQ2leKIxHCEAhr1SXv6DQyxAZBSorx92/0Wlv38B6oXT0EugJBMXYRGEmSqMgeRwwIdYRjgZP0JIEQBRRgTE2WNclhYIkDBaRa8loEcI2QAAJKbaGYmyK4AmEISteKJMARQLF2NC6obKPiWwnDGnBUgpPchNUcjMvb+CkyQI+M4oqocCKIoXOJjCGYukY+A/YWQJyZatFNgAAAABJRU5ErkJggg==
// @version      0.4.7
// @updateURL    https://raw.githubusercontent.com/lingyuncrystal/pip-zh-subtitle/main/pip-zh-subtitle.user.js
// @downloadURL  https://raw.githubusercontent.com/lingyuncrystal/pip-zh-subtitle/main/pip-zh-subtitle.user.js
// @description  视频没有中文字幕时，按番号自动从字幕库取简体中文 SRT；网页播放器与悬浮窗 / 画中画都会显示（已在 iOS Alook 悬浮播放实测通过）。站点自带字幕时默认不重复获取，可在菜单手动开启
// @match        *://*/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @grant        GM_registerMenuCommand
// @connect      subtitlecat.com
// @connect      www.subtitlecat.com
// @run-at       document-idle
// @noframes
// ==/UserScript==

(function () {
    'use strict';

    /* ===== 模块 0：常量与运行时状态 ===== */

    const SCRIPT_TAG = '[PipZhSub]';

    // 缓存 key 带脚本前缀与版本号，结构变更时升版本号（规范约定）
    const CACHE_PREFIX = 'pip-zh-sub/v1/';
    const CACHE_KEY_HOSTS = CACHE_PREFIX + 'hosts';
    const CACHE_TTL_MS = 30 * 24 * 3600 * 1000;

    const SUB_SOURCE_BASE = 'https://www.subtitlecat.com';

    // 按片长估算偏差时，认为字幕末条之后通常还会剩这么长（片尾/ED）
    const OFFSET_TYPICAL_TAIL_SEC = 4;
    // 常见片头/删减长度（秒）；估算结果靠近这些值时吸附过去，避免 62.3s 这种假精确
    const OFFSET_SNAP_CANDIDATES = [10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 300, 480, 600];
    const OFFSET_SNAP_TOLERANCE_SEC = 6;
    // 字幕挂载后是否自动估算并套用偏差（默认开启，可在菜单里关）
    const AUTO_ESTIMATE_KEY = CACHE_PREFIX + 'autoEstimate';
    // 站点自带字幕时是否跳过自动获取（默认开启，可在菜单里关）
    const SITE_TRACK_SKIP_KEY = CACHE_PREFIX + 'siteTrackSkip';
    // 是否在网页主播放器上叠加一层 DOM 字幕（默认开启，可在菜单里关）
    const INPAGE_OVERLAY_KEY = CACHE_PREFIX + 'inpageOverlay';
    // 后台等片长就绪的最长轮询：60 × 500ms = 30s
    const AUTO_ESTIMATE_WAIT_TRIES = 60;
    const AUTO_ESTIMATE_WAIT_MS = 500;

    // 自动生效的站点：这些站点的视频页几乎都有番号，命中即自动跑
    const AUTO_HOSTS = [
        'getav.net',
        'missav.com', 'missav.ai', 'missav.ws', 'missav.org',
        'jable.tv',
        'netflav.com', 'netflav1.com',
        '7mmtv.sx', '7mmtv.tv',
    ];

    // 番号前缀黑名单：这些「字母+数字」是格式名/协议名，不是番号
    const PREFIX_BLOCKLIST = new Set([
        'HTTP', 'HTTPS', 'WWW', 'COM', 'NET', 'ORG', 'HTML', 'HTML5', 'PHP', 'JSON',
        'MP4', 'MKV', 'AVI', 'M3U8', 'FLV', 'WEBM', 'MOV', 'TS', 'IMG', 'JPG', 'JPEG',
        'PNG', 'GIF', 'WEBP', 'SVG', 'CSS', 'JS', 'API', 'CDN', 'IOS', 'APP',
        'HD', 'FHD', 'UHD', 'SD', 'K', 'P', 'GB', 'MB', 'KB', 'TB',
        'V', 'VER', 'EP', 'NO', 'VOL', 'PART', 'PT',
        'VP', 'AVC', 'HEVC', 'DIVX', 'XVID', 'MPEG', 'HDR', 'FPS', 'WIFI',
        'GPU', 'CPU', 'RAM', 'SSD', 'HDD', 'USB', 'PDF', 'RT', 'AT', 'ON', 'IN',
    ]);

    const TRACK_LABEL = '中文（自动）';
    const TRACK_LANG = 'zh';

    const VIDEO_POLL_INTERVAL_MS = 300;
    const VIDEO_POLL_MAX_TRIES = 100;   // 300ms × 100 ≈ 30s，慢网络足够
    const REQUEST_TIMEOUT_MS = 20000;

    // 时间轴偏移的调整步长（秒）：0.5 秒是肉眼可辨、又不至于一次调过头的粒度
    const OFFSET_STEP = 0.5;

    const state = {
        busy: false,            // 防止并发重复查询
        attached: false,        // 本次页面是否已挂载成功
        // 用普通 Set 而非 WeakSet：collectOwnTracks 需要遍历它，WeakSet 不可迭代
        injectedTracks: new Set(),
        lastError: '',
        lastChannel: '',   // 'blob' | 'cue'，用于诊断显示走了哪条通道
        lastCode: null,
        lastSrt: null,
        lastVideo: null,
        lastOffset: null,
        lastCues: null,      // 缓存的解析结果，拖动调节时不重复解析同一份 SRT
        plannedOffset: 0,    // 面板上正在显示、尚未落到轨上的偏移值
        liveTimer: 0,        // 实时应用的防抖定时器
        panelEl: null,       // 常驻调节面板
        pendingEstimate: null, // 面板上「估算但还没确认应用」的结果
        durationWait: null,    // 等待片长加载的轮询句柄（估算按钮用）
        autoEstimateTimer: 0,  // 字幕挂载后自动估算的轮询句柄
        overlayTimer: 0,       // 网页主播放器字幕覆盖层的刷新句柄
        overlayCues: [],       // 覆盖层当前使用的（已带偏移的）cue 列表
    };

    /* ===== 模块 1：通用工具 ===== */

    function log(...args) {
        console.log(SCRIPT_TAG, ...args);
    }

    // 存储统一包一层：GM 不可用时退回 localStorage，失败静默降级（规范约定）
    function gmGet(key, fallback) {
        try {
            if (typeof GM_getValue === 'function') return GM_getValue(key, fallback);
            const raw = localStorage.getItem(key);
            return raw === null ? fallback : JSON.parse(raw);
        } catch (err) {
            return fallback;
        }
    }

    function gmSet(key, value) {
        try {
            if (typeof GM_setValue === 'function') { GM_setValue(key, value); return true; }
            localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch (err) {
            return false;
        }
    }

    function gmDelete(key) {
        try {
            if (typeof GM_deleteValue === 'function') { GM_deleteValue(key); return; }
            localStorage.removeItem(key);
        } catch (err) { /* 忽略 */ }
    }

    // 轻量提示条：不碰页面布局，pointer-events 关闭，避免挡住播放器控件
    let toastEl = null;
    let toastTimer = 0;
    function toast(text, duration = 2600) {
        try {
            if (!toastEl) {
                toastEl = document.createElement('div');
                toastEl.setAttribute('data-pip-zh-sub', 'toast');
                toastEl.style.cssText = [
                    'position:fixed', 'left:50%', 'bottom:96px', 'transform:translateX(-50%)',
                    'max-width:82vw', 'padding:10px 16px', 'border-radius:999px',
                    'background:rgba(20,24,32,.94)', 'color:#e8edf5', 'font-size:14px',
                    'line-height:1.45', 'text-align:center', 'z-index:2147483647',
                    'box-shadow:0 6px 24px rgba(0,0,0,.36)', 'pointer-events:none',
                    'transition:opacity .2s', 'opacity:0', 'word-break:break-all',
                ].join(';');
                (document.body || document.documentElement).appendChild(toastEl);
            }
            toastEl.textContent = text;
            toastEl.style.opacity = '1';
            clearTimeout(toastTimer);
            toastTimer = setTimeout(() => {
                if (toastEl) toastEl.style.opacity = '0';
            }, duration);
        } catch (err) { /* 提示失败不影响主流程 */ }
    }

    /* ===== 模块 2：番号提取与归一化 ===== */

    // 分隔符分三种情况处理：连字符/下划线最可信；纯拼接（SSIS001）常见；
    // 空格分隔只在「前缀是全大写」时才认（SSIS 001 认，hello world 2026 不认），
    // 否则任何「英文单词 + 空格 + 数字」都会被误判成番号。
    const CODE_RE = /\b([A-Za-z]{2,6})([-_\s]?)(\d{2,5})\b/g;

    /**
     * 把各种写法归一成字幕库认的形式：jur-958 / JUR00958 / jur_958 → JUR-958
     * 跨站同一性主键必须先归一化再当缓存键或查询参数（规范第 10 条）。
     */
    function normalizeCode(prefix, digits) {
        const p = String(prefix || '').toUpperCase();
        const n = String(digits || '').replace(/^0+(?=\d{3})/, '');
        if (!p || !n) return '';
        if (PREFIX_BLOCKLIST.has(p)) return '';
        return p + '-' + n;
    }

    /**
     * 从一段文本里找最可能的番号。优先取「紧邻字幕/中文标记」或位于 URL 路径中的那个，
     * 否则退回第一个通过黑名单过滤的候选。
     */
    function extractCodeFromText(text) {
        if (!text) return '';
        const source = String(text).replace(/[\uFF01-\uFF5E]/g, (ch) =>
            String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));
        const found = [];
        let match;
        CODE_RE.lastIndex = 0;
        while ((match = CODE_RE.exec(source)) !== null) {
            const rawPrefix = match[1];
            const separator = match[2] || '';
            // 空格分隔且前缀不是全大写 → 几乎可以断定是普通英文短语，直接丢弃
            if (separator && /\s/.test(separator) && rawPrefix !== rawPrefix.toUpperCase()) continue;
            const code = normalizeCode(rawPrefix, match[3]);
            if (!code) continue;
            // 记录上下文，供打分用
            const after = source.slice(match.index, match.index + match[0].length + 12);
            found.push({ code, raw: match[0], after });
        }
        if (!found.length) return '';

        const scored = found.map((item) => {
            let score = 0;
            if (/字幕|中文|中字|chinese|sub(title)?/i.test(item.after)) score += 40;
            // 番号本身带连字符的更可信（JUR-958 比 JUR958 更像正式写法）
            if (/[-_]/.test(item.raw)) score += 20;
            // 出现在文件路径形态里的更可信
            if (/videos?|detail|watch|play/i.test(source)) score += 10;
            return { ...item, score };
        }).sort((a, b) => b.score - a.score);

        return scored[0].code;
    }

    function detectCode() {
        // 顺序有讲究：URL 路径 > 页面标题 > 页面内第一段可见文本
        const fromPath = extractCodeFromText(decodeURIComponent(location.pathname + location.search));
        if (fromPath) return fromPath;
        const fromTitle = extractCodeFromText(document.title);
        if (fromTitle) return fromTitle;
        const heading = document.querySelector('h1, h2, .title, [class*="title"]');
        if (heading && heading.textContent) {
            return extractCodeFromText(heading.textContent.slice(0, 300));
        }
        return '';
    }

    /* ===== 模块 3：网络请求（GM_xhr 绕 CORS，退回 fetch） ===== */

    function requestBinary(url) {
        return new Promise((resolve, reject) => {
            if (typeof GM_xmlhttpRequest === 'function') {
                GM_xmlhttpRequest({
                    method: 'GET',
                    url,
                    responseType: 'arraybuffer',
                    timeout: REQUEST_TIMEOUT_MS,
                    headers: { Referer: SUB_SOURCE_BASE + '/' },
                    onload(res) {
                        if (res.status >= 200 && res.status < 300 && res.response) {
                            resolve(res.response);
                        } else {
                            reject(new Error('HTTP ' + res.status));
                        }
                    },
                    onerror() { reject(new Error('网络请求失败')); },
                    ontimeout() { reject(new Error('请求超时')); },
                });
                return;
            }
            // 没有 GM 权限时只能用 fetch，跨站大概率被 CORS 拦，属于降级路径
            fetch(url, { credentials: 'omit' })
                .then((res) => {
                    if (!res.ok) throw new Error('HTTP ' + res.status);
                    return res.arrayBuffer();
                })
                .then(resolve, reject);
        });
    }

    function requestText(url) {
        return requestBinary(url).then(decodeBytes);
    }

    /**
     * 中文 SRT 常见 UTF-8 与 GBK 两种编码，硬按 UTF-8 解会整片乱码。
     * 这里先严格试 UTF-8，失败再试 GB18030/GBK/BIG5，最后才宽松 UTF-8。
     */
    function decodeBytes(buffer) {
        const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
        const order = ['utf-8', 'gb18030', 'gbk', 'big5'];
        for (const encoding of order) {
            try {
                return new TextDecoder(encoding, { fatal: true }).decode(bytes);
            } catch (err) { /* 换下一个编码 */ }
        }
        try {
            return new TextDecoder('utf-8').decode(bytes);
        } catch (err) {
            return '';
        }
    }

    /* ===== 模块 4：字幕源查询（SubtitleCat） ===== */

    /**
     * 把站点内的链接统一成绝对地址。字幕库的链接有三种写法，处理方式不同：
     *   1) /subs/1827/x.srt   —— 站根绝对，直接用
     *   2) subs/1827/x.srt    —— 无前导斜杠的站根相对；若按「详情页相对」解析会拼出
     *                            /subs/1827/subs/1827/x.srt 这种重复路径（实测踩过）
     *   3) x.srt              —— 真正的同目录相对
     */
    function toSiteAbsolute(href, baseUrl) {
        const raw = String(href || '').trim();
        if (!raw) return '';
        if (/^https?:\/\//i.test(raw)) return raw;
        const origin = new URL(SUB_SOURCE_BASE + '/').origin;
        if (raw.startsWith('/')) return new URL(raw, origin).href;
        if (/^subs\//i.test(raw)) return new URL('/' + raw, origin).href;
        return new URL(raw, baseUrl).href;
    }

    function parseHtml(html) {
        return new DOMParser().parseFromString(html, 'text/html');
    }

    /**
     * 在检索结果里挑最像「简体中文」的一条。
     * 打分依据：slug/标题含 zh-cn 最高，其次含中文相关字样，再参考下载量。
     */
    function pickBestEntry(doc) {
        const rows = [...doc.querySelectorAll('table.sub-table tbody tr')];
        const candidates = [];
        for (const row of rows) {
            const anchor = row.querySelector('td a[href^="subs/"]');
            if (!anchor) continue;
            const href = anchor.getAttribute('href') || '';
            const label = (anchor.textContent || '').trim();
            let score = 0;
            if (/zh[-_. ]?cn|zh[-_. ]?hans/i.test(href) || /简|简体/i.test(label)) score += 100;
            if (/zh[-_. ]?cn|zh[-_. ]?hans/i.test(label)) score += 60;
            if (/中文|中字/.test(label)) score += 30;
            if (/zh[-_. ]?tw|繁/i.test(href + label)) score += 15;
            const downloads = /([\d,]+)\s*downloads?/i.exec(row.textContent || '');
            if (downloads) score += Math.min(parseInt(downloads[1].replace(/,/g, ''), 10) / 100, 20);
            candidates.push({ href, label, score });
        }
        if (!candidates.length) return null;
        candidates.sort((a, b) => b.score - a.score);
        return candidates[0];
    }

    /**
     * 详情页里挑简体中文的 .srt 直链；抓不到就按命名规律拼一个。
     * 规律实测：subs/1827/JUR-958.zh-cn(by transub).html → 同目录 -zh-CN.srt
     */
    function pickSimplifiedSrt(doc, detailUrl) {
        const links = [...doc.querySelectorAll('a[href*=".srt"]')];
        let best = null;
        let bestScore = -Infinity;
        for (const anchor of links) {
            const href = anchor.getAttribute('href') || '';
            let score = -100;
            if (/-zh-CN\.srt$/i.test(href)) score = 100;
            else if (/-zh-TW\.srt$/i.test(href)) score = 60;
            else if (/-zh\.srt$/i.test(href)) score = 50;
            if (score > bestScore) { bestScore = score; best = href; }
        }
        if (best && bestScore > 0) {
            try {
                const absolute = toSiteAbsolute(best, detailUrl);
                if (absolute) return absolute;
            } catch (err) { /* 落到下面的兜底 */ }
        }
        // 兜底：把 .html 换成 -zh-CN.srt（实测该站文件名就是这么排的）
        if (/\.html?$/i.test(detailUrl)) {
            return detailUrl.replace(/\.html?$/i, '-zh-CN.srt');
        }
        return '';
    }

    async function resolveSrtUrl(code) {
        const searchUrl = SUB_SOURCE_BASE + '/index.php?search=' + encodeURIComponent(code);
        const searchHtml = await requestText(searchUrl);
        const searchDoc = parseHtml(searchHtml);
        const entry = pickBestEntry(searchDoc);
        if (!entry) {
            log('检索无结果', code);
            return '';
        }
        const detailUrl = toSiteAbsolute(entry.href, SUB_SOURCE_BASE + '/');
        if (!detailUrl) return '';
        log('命中条目', entry.label, detailUrl);
        try {
            const detailHtml = await requestText(detailUrl);
            const srtUrl = pickSimplifiedSrt(parseHtml(detailHtml), detailUrl);
            if (srtUrl) return srtUrl;
        } catch (err) {
            log('详情页解析失败，改用命名规律兜底', err);
        }
        return pickSimplifiedSrt(parseHtml(''), detailUrl);
    }

    /* ===== 模块 5：SRT 解析 ===== */

    const TIME_LINE_RE =
        /(\d{1,3}):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d{1,3}):(\d{2}):(\d{2})[,.](\d{1,3})/;

    function timeToSeconds(h, m, s, ms) {
        return (+h) * 3600 + (+m) * 60 + (+s) + (+String(ms).padEnd(3, '0')) / 1000;
    }

    /**
     * 解析 SRT。除了标准格式，还要对付两类脏数据：
     * 1) ASS 覆盖标记 {\an8}、<font> 等标签 —— 直接剥掉，否则会原样显示；
     * 2) 序号行缺失或多行文本 —— 以时间轴行为锚点定位，不依赖序号。
     */
    function parseSrt(text) {
        const cues = [];
        const cleaned = String(text || '')
            .replace(/^\uFEFF/, '')
            .replace(/\r\n?/g, '\n');
        const blocks = cleaned.split(/\n{2,}/);
        for (const block of blocks) {
            const lines = block.split('\n');
            const timeIndex = lines.findIndex((line) => TIME_LINE_RE.test(line));
            if (timeIndex === -1) continue;
            const m = TIME_LINE_RE.exec(lines[timeIndex]);
            if (!m) continue;
            const start = timeToSeconds(m[1], m[2], m[3], m[4]);
            const end = timeToSeconds(m[5], m[6], m[7], m[8]);
            if (!(end > start)) continue;
            const body = lines.slice(timeIndex + 1).join('\n')
                .replace(/\{[^}]*\}/g, '')
                .replace(/<\/?[^>]+>/g, '')
                .replace(/&nbsp;/g, ' ')
                .replace(/&amp;/g, '&')
                .replace(/&lt;/g, '<')
                .replace(/&gt;/g, '>')
                .trim();
            if (!body) continue;
            cues.push({ start, end, text: body });
        }
        return cues;
    }

    /* ===== 模块 6：字幕轨道注入 ===== */

    const OWN_TRACK_ATTR = 'data-pip-zh-sub-track';
    // 网页字幕覆盖层 / 检测时用来排除自己插的 DOM 节点
    const OWN_OVERLAY_ATTR = 'data-pip-zh-sub-overlay';
    const BLOB_TRACK_TIMEOUT_MS = 6000;   // 慢网络/大字幕文件留出余量
    const CUES_WAIT_MS = 1500;            // 插入后等待 cues 填充的上限

    function pickMainVideo() {
        const videos = [...document.querySelectorAll('video')];
        if (!videos.length) return null;
        let best = null;
        let bestArea = -1;
        for (const video of videos) {
            const rect = video.getBoundingClientRect();
            const area = Math.max(rect.width, 0) * Math.max(rect.height, 0);
            if (area > bestArea) { bestArea = area; best = video; }
        }
        return best || videos[0];
    }

    /**
     * 判断播放器是否已经有中文字幕轨。
     * 必须跳过自己插的轨——否则第二次进入页面时，「自己插的」会被误判成
     * 「站点已有中文字幕」，脚本就再也不干活了。
     */
    /**
     * 收集「本脚本插入的轨」。
     * 关键：<track> 元素一插进 DOM，textTracks 里立刻就多出一条轨，而它的 load 事件
     * 可能几百毫秒后才到。若只依赖 load 时登记，这段窗口里自己的轨会被误认成
     * 「站点自带的中文字幕」，脚本随即自我禁用 —— 这个坑实测踩过。
     */
    function collectOwnTracks(video) {
        const own = new Set(state.injectedTracks);
        if (!video || typeof video.querySelectorAll !== 'function') return own;
        for (const el of video.querySelectorAll('track[' + OWN_TRACK_ATTR + ']')) {
            try {
                if (el.track) own.add(el.track);
            } catch (err) { /* 忽略 */ }
        }
        return own;
    }

    function hasChineseTrack(video) {
        if (!video || !video.textTracks) return false;
        const own = collectOwnTracks(video);
        for (const track of video.textTracks) {
            if (own.has(track)) continue;
            if (track.kind !== 'subtitles' && track.kind !== 'captions') continue;
            const lang = String(track.language || '').toLowerCase();
            const label = String(track.label || '');
            if (/^zh/.test(lang)) return true;
            if (/中文|简体|繁体|中字|chinese|chs|cht/i.test(label)) return true;
        }
        return false;
    }

    /**
     * 站点是否已经有「网页上看得见」的字幕。
     * 用户的要求是「只要网页上能看到字幕就默认不获取」，所以判定范围比 hasChineseTrack 更宽：
     *   1) 任意语言、任意 mode 的非本脚本字幕轨（disabled 除外——关掉的不算看得见）；
     *   2) 页面上可见的 DOM 字幕容器（很多站点用 div 自绘字幕，不走 TextTrack）。
     *
     * 硬字幕（直接烧进画面）无法从页面结构判断，这种情况只能靠用户手动 force 挂载——
     * 在自己的页面上无法读取视频像素，如实留作已知限制。
     *
     * 注意排除本脚本插入的轨与覆盖层，否则挂载后自查会永远返回「有字幕」，脚本自我禁用。
     */
    function hasSiteSubtitle(video) {
        // 1) 任意字幕 / 字幕说明轨
        if (video && video.textTracks) {
            const own = collectOwnTracks(video);
            for (const track of video.textTracks) {
                if (own.has(track)) continue;
                const kind = String(track.kind || '').toLowerCase();
                if (kind !== 'subtitles' && kind !== 'captions') continue;
                if (track.mode === 'disabled') continue;   // 明确关闭的轨不算「看得见」
                return true;
            }
        }
        // 2) 页面上可见的 DOM 字幕容器
        return hasVisibleDomSubtitle();
    }

    /** DOM 字幕容器启发式：class/id 命中字幕关键词 + 有可见文本 + 实际展开尺寸。 */
    function hasVisibleDomSubtitle() {
        if (typeof document.querySelectorAll !== 'function') return false;
        const selector = '[class*="subtitle" i],[id*="subtitle" i],' +
            '[class*="caption" i],[id*="caption" i],' +
            '[class*="字幕"],[id*="字幕"],[class*="ass" i],[id*="ass" i]';
        let nodes;
        try { nodes = document.querySelectorAll(selector); } catch (err) { return false; }
        for (const el of nodes) {
            if (!el || typeof el !== 'object') continue;
            try {
                if (el.hasAttribute && el.hasAttribute(OWN_OVERLAY_ATTR)) continue;
                const text = String(el.textContent || '').trim();
                if (!text) continue;
                // 有尺寸才算展开（display:none 的元素 offsetWidth/Height 为 0）
                if (typeof el.offsetWidth === 'number' && typeof el.offsetHeight === 'number' &&
                    el.offsetWidth <= 0 && el.offsetHeight <= 0) continue;
                if (typeof el.getBoundingClientRect === 'function') {
                    const rect = el.getBoundingClientRect();
                    if (rect && rect.width <= 0 && rect.height <= 0) continue;
                }
                const style = typeof window !== 'undefined' && window.getComputedStyle
                    ? window.getComputedStyle(el) : null;
                if (style && (style.display === 'none' || style.visibility === 'hidden' ||
                    style.opacity === '0')) continue;
                return true;
            } catch (err) { /* 单个元素判定失败就跳过，不影响整体 */ }
        }
        return false;
    }

    function findOwnTextTrack(video) {
        if (!video || !video.textTracks) return null;
        const own = collectOwnTracks(video);
        for (const track of video.textTracks) {
            if (own.has(track)) return track;
        }
        return null;
    }

    /**
     * 清掉本脚本插过的所有轨。
     * <track> 节点删掉即可；通过 addTextTrack 建的轨对象删不掉，只能清空 cue 并关闭。
     * 顺带回收 Blob URL，否则反复切换线路会一路积压内存。
     */
    function removeOwnTracks(video) {
        if (!video) return;
        const elements = [...video.querySelectorAll('track[' + OWN_TRACK_ATTR + ']')];
        for (const el of elements) {
            const src = el.getAttribute('src') || '';
            if (el.track) state.injectedTracks.delete(el.track);
            if (src.startsWith('blob:')) {
                try { URL.revokeObjectURL(src); } catch (err) { /* 忽略 */ }
            }
            el.remove();
        }
        for (const track of [...(video.textTracks || [])]) {
            if (!state.injectedTracks.has(track)) continue;
            try {
                const cues = track.cues || [];
                for (let i = cues.length - 1; i >= 0; i -= 1) track.removeCue(cues[i]);
                track.mode = 'disabled';
            } catch (err) { /* 忽略 */ }
        }
    }

    /**
     * SRT → VTT。
     * 悬浮窗只认 <track src> 加载的轨道，而浏览器只接受 VTT，
     * 所以外站下回来的 SRT 必须先转：时间戳逗号改点、补 WEBVTT 头、剥掉内联标记
     * （ASS 的 {\an8} 与 <font> 之类若留着，会在字幕里原样显示出来）。
     */
    function srtToVtt(srtText) {
        const lines = String(srtText || '')
            .replace(/^\uFEFF/, '')
            .replace(/\r\n?/g, '\n')
            .split('\n');
        const body = [];
        for (const rawLine of lines) {
            if (/^\s*WEBVTT\s*$/i.test(rawLine)) continue;   // 已有头就丢掉，避免出现两个
            if (TIME_LINE_RE.test(rawLine)) {
                body.push(rawLine.replace(/,/g, '.').replace(/\s*-->\s*/, ' --> ').trim());
                continue;
            }
            body.push(rawLine
                .replace(/\{[^}]*\}/g, '')
                .replace(/<\/?[^>]+>/g, '')
                .replace(/&nbsp;/g, ' ')
                .replace(/\s+$/, ''));
        }
        const text = body.join('\n').replace(/\n{3,}/g, '\n\n').trim();
        return 'WEBVTT\n\n' + text + '\n';
    }

    /** 把秒数格式化成 VTT 时间戳：HH:MM:SS.mmm */
    function formatVttTimestamp(seconds) {
        const total = Math.max(0, seconds);
        const hours = Math.floor(total / 3600);
        const minutes = Math.floor((total % 3600) / 60);
        const secs = Math.floor(total % 60);
        let millis = Math.round((total - Math.floor(total)) * 1000);
        const pad = (value, width) => String(value).padStart(width, '0');
        // 毫秒四舍五入可能进位到 1000，此时整体进一秒
        if (millis >= 1000) return formatVttTimestamp(Math.floor(total) + 1);
        return pad(hours, 2) + ':' + pad(minutes, 2) + ':' + pad(secs, 2) + '.' + pad(millis, 3);
    }

    /**
     * 给整条 VTT 加时间偏移（秒）。正数=字幕推后，负数=字幕提前。
     *
     * 按「块」而不是按行处理：块内第一条时间轴行被改写，整块保留。
     * 若整块落到 0 之前必须整块丢弃——只删时间轴行会在 VTT 里留下
     * 没有时间轴的孤立文本行，解析器会直接报错。
     */
    function applyOffsetToVtt(vttText, offsetSeconds) {
        if (!offsetSeconds) return vttText;
        const blocks = String(vttText || '').replace(/\r\n?/g, '\n').split(/\n{2,}/);
        const out = [];
        for (const block of blocks) {
            if (!block.trim()) continue;
            if (/^\s*WEBVTT\s*$/i.test(block.trim())) { out.push('WEBVTT'); continue; }
            const lines = block.split('\n');
            const index = lines.findIndex((line) => TIME_LINE_RE.test(line));
            if (index === -1) { out.push(block); continue; }   // NOTE / STYLE 段原样保留
            const match = TIME_LINE_RE.exec(lines[index]);
            const start = timeToSeconds(match[1], match[2], match[3], match[4]) + offsetSeconds;
            const end = timeToSeconds(match[5], match[6], match[7], match[8]) + offsetSeconds;
            if (end <= 0) continue;                            // 整块在视频开始之前
            lines[index] = formatVttTimestamp(Math.max(0, start)) +
                ' --> ' + formatVttTimestamp(Math.max(end, 0.001));
            out.push(lines.join('\n'));
        }
        return out.join('\n\n') + '\n';
    }

    /** 数一条 VTT 里还有多少个带时间轴的块（用来判断偏移是否把内容全推没了） */
    function countVttCues(vttText) {
        let count = 0;
        for (const line of String(vttText || '').split('\n')) {
            if (TIME_LINE_RE.test(line)) count += 1;
        }
        return count;
    }

    /** 降级通道用：直接平移 cue 时间，负偏移越界的那部分裁掉 */
    function shiftCues(cues, offsetSeconds) {
        if (!offsetSeconds) return cues;
        const shifted = [];
        for (const cue of cues) {
            const end = cue.end + offsetSeconds;
            if (end <= 0) continue;
            shifted.push({ start: Math.max(0, cue.start + offsetSeconds), end, text: cue.text });
        }
        return shifted;
    }

    /**
     * 首选通道：把 VTT 做成 Blob URL 挂到 <track src> 上。
     *
     * 这是 iOS Alook 悬浮播放器唯一认的通道——实测结论：
     *   静态 <track src="文件"> → 悬浮窗显示 ✅
     *   <track src="blob:">     → 悬浮窗显示 ✅
     *   addTextTrack + VTTCue   → 悬浮窗不显示 ❌
     * 也就是说悬浮窗是「按 <track> 的 src 自己把字幕文件拉下来渲染」，
     * 既不看 mode，也不认运行时创建的轨对象。
     * 用 Blob 而非静态文件，是因为字幕内容要在运行时从外站取回。
     */
    function injectBlobTrack(video, vttText) {
        return new Promise((resolve) => {
            let blobUrl = '';
            let timeoutTimer = 0;
            let settled = false;
            const cueDeadline = Date.now() + CUES_WAIT_MS;

            const cleanup = () => {
                if (!blobUrl) return;
                try { URL.revokeObjectURL(blobUrl); } catch (err) { /* 忽略 */ }
                blobUrl = '';
            };

            const finish = (ok) => {
                if (settled) return;
                settled = true;
                clearTimeout(timeoutTimer);
                // 失败时不留下半成品轨，否则会和降级轨叠加成两条
                if (!ok) {
                    cleanup();
                    try {
                        // 复用中的元素不删：删掉会把原生播放器正挂着的轨一起带走，
                        // 反而让它彻底没字幕。保留元素，交给降级通道补 cue。
                        if (ownElement && !ownElement.isConnected) ownElement.remove();
                        if (ownTrack) state.injectedTracks.delete(ownTrack);
                    } catch (err) { /* 忽略 */ }
                }
                resolve(ok ? 1 : 0);
            };

            let ownElement = null;
            let ownTrack = null;

            // cues 是异步填充的：轮询而不是定一个固定延时猜（open 时机因浏览器而异）
            const pollCues = () => {
                if (settled) return;
                const track = ownElement && ownElement.track;
                const count = track && track.cues ? track.cues.length : 0;
                if (count > 0) {
                    try { track.mode = 'showing'; } catch (err) { log('设置轨道模式失败', err); }
                    finish(true);
                    return;
                }
                if (Date.now() >= cueDeadline) {
                    log('等待 cues 超时');
                    finish(false);
                    return;
                }
                setTimeout(pollCues, 100);
            };

            try {
                // 复用同一个 <track> 元素，只换 src，而不是删掉重建。
                //
                // 原因：iOS Alook 的悬浮播放器弹出时会按 <track src> 自己读取字幕，
                // 之后不再回看页面。删元素重建等于换了一个对象，原生层完全看不到；
                // 保持元素不变、只更新 src，原生层才有机会感知到「同一轨的新内容」
                // 而热重载（是否真的热重载取决于它的实现，需真机确认）。
                blobUrl = URL.createObjectURL(new Blob([vttText], { type: 'text/vtt' }));

                let el = video.querySelector('track[' + OWN_TRACK_ATTR + ']');
                const reusing = Boolean(el);
                if (!el) {
                    el = document.createElement('track');
                    el.setAttribute(OWN_TRACK_ATTR, '1');
                    el.kind = 'subtitles';
                    el.label = TRACK_LABEL;
                    el.srclang = TRACK_LANG;
                }
                el.src = blobUrl;

                ownElement = el;
                if (!reusing) video.appendChild(el);

                // 插入后立刻登记：textTracks 里此时已经有它了，不能被自己误判成站点字幕
                try {
                    if (el.track) {
                        ownTrack = el.track;
                        state.injectedTracks.add(el.track);
                        el.track.mode = 'showing';
                    }
                } catch (err) { log('登记自插轨失败', err); }

                el.addEventListener('load', () => {
                    try {
                        if (el.track) {
                            ownTrack = el.track;
                            state.injectedTracks.add(el.track);
                            el.track.mode = 'showing';
                        }
                    } catch (err) { log('设置轨道模式失败', err); }
                    pollCues();
                }, { once: true });

                el.addEventListener('error', () => {
                    log('Blob 轨加载失败');
                    finish(false);
                }, { once: true });

                timeoutTimer = setTimeout(() => {
                    log('Blob 轨加载超时');
                    finish(false);
                }, BLOB_TRACK_TIMEOUT_MS);

                // 个别环境下 load 事件可能不触发，直接开始轮询兜底
                setTimeout(pollCues, 200);
            } catch (err) {
                log('插入 Blob 轨异常', err);
                finish(false);
            }
        });
    }

    /**
     * 降级通道：addTextTrack + VTTCue。
     * 桌面 Chromium 下完全可用且不产生 Blob，但悬浮窗看不到，
     * 所以只在前一条通道失败时使用。
     */
    function injectCues(video, cues) {
        let track = findOwnTextTrack(video);
        if (!track) {
            if (typeof video.addTextTrack !== 'function') {
                throw new Error('该播放器不支持 addTextTrack');
            }
            track = video.addTextTrack('subtitles', TRACK_LABEL, TRACK_LANG);
            state.injectedTracks.add(track);
        }
        try {
            const existing = track.cues || [];
            for (let i = existing.length - 1; i >= 0; i -= 1) {
                track.removeCue(existing[i]);
            }
        } catch (err) { log('清理旧 cue 失败', err); }

        let added = 0;
        for (const cue of cues) {
            try {
                track.addCue(new VTTCue(cue.start, cue.end, cue.text));
                added += 1;
            } catch (err) {
                state.lastError = 'addCue 失败';
            }
        }
        track.mode = 'showing';
        return added;
    }

    /** 注入调度：先走悬浮窗可见的 Blob 通道，失败再退到 cue 通道 */
    async function injectSubtitle(video, srtText, cues, offsetSeconds = 0) {
        let offset = offsetSeconds || 0;
        let vtt = applyOffsetToVtt(srtToVtt(srtText), offset);
        let shifted = shiftCues(cues, offset);

        // 偏移过大（尤其是很负的值）会把字幕全部移出视频范围，此时 VTT 只剩头、
        // cue 一条不剩。若直接往下走会被判成「注入失败」，用户看到的是「挂载失败」，
        // 完全猜不到真实原因。这里自动退回无偏移，并把实际生效的偏移回传给调用方。
        if (offset && (!shifted.length || countVttCues(vtt) === 0)) {
            log('偏移 ' + offset + 's 使字幕全部越界，自动退回无偏移');
            offset = 0;
            vtt = srtToVtt(srtText);
            shifted = cues;
        }

        const blobOk = await injectBlobTrack(video, vtt);
        if (blobOk) return { channel: 'blob', count: cues.length, offset };
        try {
            const added = injectCues(video, shifted);
            if (added > 0) return { channel: 'cue', count: added, offset };
        } catch (err) {
            log('降级注入失败', err);
        }
        return { channel: 'none', count: 0, offset };
    }

    /* ===== 模块 6b：网页主播放器 DOM 字幕覆盖层 ===== */

    /*
     * 悬浮窗走 blob <track src>，但网页里的主播放器常常是站点自绘的（hls.js / video.js 等），
     * 不渲染原生 textTrack，所以字幕只在小窗可见、网页上不显示。
     * 这里在网页 <video> 上方叠一层绝对定位的 DOM 字幕：按 currentTime 匹配已带偏移的 cue。
     * 覆盖层只在页面里，不进悬浮窗，两者互补；若某浏览器原生已在网页渲染导致双重字幕，
     * 可在菜单里关掉覆盖层（开关默认开）。
     */
    const OVERLAY_STYLE_ID = 'pip-zh-sub-overlay-style';
    const OVERLAY_TEXT_ID = 'pip-zh-sub-overlay-text';
    const OVERLAY_REFRESH_MS = 200;   // 覆盖层位置/字幕刷新间隔

    function ensureOverlayStyle() {
        if (document.getElementById(OVERLAY_STYLE_ID)) return;
        const style = document.createElement('style');
        style.id = OVERLAY_STYLE_ID;
        style.textContent = [
            '#' + OVERLAY_TEXT_ID + '{',
            'position:absolute;left:0;right:0;bottom:8%;z-index:1;',
            'margin:0 auto;padding:0 6%;box-sizing:border-box;pointer-events:none;',
            'text-align:center;font:600 clamp(15px,3.4vw,34px)/1.35 -apple-system,"PingFang SC",sans-serif;',
            'color:#fff;white-space:pre-line;word-break:break-word;',
            'text-shadow:0 1px 3px #000,0 0 6px rgba(0,0,0,.9),1px 0 2px #000,-1px 0 2px #000;',
            'display:none}',
        ].join('');
        (document.head || document.documentElement).appendChild(style);
    }

    function getOverlayTextEl() {
        let el = document.getElementById(OVERLAY_TEXT_ID);
        if (el) return el;
        ensureOverlayStyle();
        el = document.createElement('div');
        el.id = OVERLAY_TEXT_ID;
        el.setAttribute(OWN_OVERLAY_ATTR, '1');
        el.style.display = 'none';
        (document.body || document.documentElement).appendChild(el);
        return el;
    }

    /** 找到此刻应该显示的字幕文本（取结束时间最晚的一条，覆盖叠加区间）。 */
    function cueTextAtTime(cues, time) {
        let text = '';
        if (!Number.isFinite(time)) return text;
        for (const cue of cues) {
            if (time >= cue.start && time < cue.end) text = cue.text;
        }
        return text;
    }

    /** 定位覆盖层到 video 的实际可视区域；全屏时以视口为准。 */
    function positionOverlayText(el, video) {
        let box;
        try {
            box = video && typeof video.getBoundingClientRect === 'function'
                ? video.getBoundingClientRect() : null;
        } catch (err) { box = null; }
        const host = document.fullscreenElement || document.webkitFullscreenElement;
        if (host) {
            // 全屏：把字幕挂到全屏容器内，坐标按视口算
            if (el.parentNode !== host) {
                try { host.appendChild(el); } catch (err) { /* 忽略 */ }
            }
            el.style.position = 'fixed';
            el.style.left = '0';
            el.style.width = '100vw';
            el.style.top = '0';
            el.style.height = '100vh';
            return;
        }
        if (!box || box.width <= 0 || box.height <= 0) {
            el.style.display = 'none';
            return false;
        }
        if (el.parentNode !== (document.body || document.documentElement)) {
            (document.body || document.documentElement).appendChild(el);
        }
        el.style.position = 'fixed';
        el.style.left = box.left + 'px';
        el.style.top = box.top + 'px';
        el.style.width = box.width + 'px';
        el.style.height = box.height + 'px';
        return true;
    }

    /** 启动/刷新网页覆盖层的定时循环（幂等）。cue 用已带偏移的结果。 */
    function startInpageOverlay(cues) {
        if (!readInpageOverlay()) {
            stopInpageOverlay();
            return;
        }
        state.overlayCues = cues || [];
        if (state.overlayTimer) return;   // 已在跑，换引用即可
        state.overlayTimer = setInterval(() => {
            const video = state.lastVideo || pickMainVideo();
            if (!video) return;
            const el = getOverlayTextEl();
            if (!positionOverlayText(el, video)) return;
            const text = cueTextAtTime(state.overlayCues, video.currentTime || 0);
            if (text) {
                el.textContent = text;
                el.style.display = 'block';
            } else {
                el.textContent = '';
                el.style.display = 'none';
            }
        }, OVERLAY_REFRESH_MS);
    }

    function stopInpageOverlay() {
        if (state.overlayTimer) {
            clearInterval(state.overlayTimer);
            state.overlayTimer = 0;
        }
        const el = document.getElementById(OVERLAY_TEXT_ID);
        if (el) el.style.display = 'none';
    }

    /* ===== 模块 7：缓存 ===== */

    function readCache(code) {
        const entry = gmGet(CACHE_PREFIX + code, null);
        if (!entry || typeof entry !== 'object' || !entry.srt) return '';
        if (Date.now() - (entry.ts || 0) > CACHE_TTL_MS) {
            gmDelete(CACHE_PREFIX + code);
            return '';
        }
        return entry.srt;
    }

    function writeCache(code, srt) {
        gmSet(CACHE_PREFIX + code, { srt, ts: Date.now() });
    }

    function clearCache(code) {
        gmDelete(CACHE_PREFIX + code);
    }

    /**
     * 时间轴偏移的存储范围（单位秒，正数=字幕推后）。
     *
     * v0.4.4 起 key 从「按番号」扩成「番号 + 站点 + 片长分桶 + 分辨率」：
     * 同一番号在 GetAV / MissAV 上的片头长度可能不同，4K 与 HD 也可能是不同片源，
     * 各自记住自己的偏差才是真正的「自动套用」。老 key 仍作为兜底读取，平滑升级。
     */
    function offsetScopeKey(code, video) {
        const host = String(location.hostname || 'unknown').replace(/^www\./, '');
        let bucket = 'unknown';
        let resolution = '0x0';
        if (video) {
            const duration = Number(video.duration);
            if (Number.isFinite(duration) && duration > 0) {
                bucket = String(Math.round(duration / 10) * 10);   // 10 秒分桶，容忍元数据 rounding
            }
            const width = Number(video.videoWidth) || 0;
            const height = Number(video.videoHeight) || 0;
            if (width && height) resolution = width + 'x' + height;
        }
        return 'offset/' + (code || '') + '/' + host + '/' + bucket + '/' + resolution;
    }

    function legacyOffsetKey(code) {
        return CACHE_PREFIX + 'offset/' + (code || '');
    }

    function readOffset(code, video) {
        if (!code) return 0;
        const scoped = gmGet(CACHE_PREFIX + offsetScopeKey(code, video), null);
        if (scoped !== null && scoped !== undefined) {
            const value = Number(scoped);
            return Number.isFinite(value) ? value : 0;
        }
        // 升级前的旧数据：没有新 key 时继续生效
        const legacy = Number(gmGet(legacyOffsetKey(code), 0));
        return Number.isFinite(legacy) ? legacy : 0;
    }

    function writeOffset(code, seconds, video) {
        const rounded = Math.round(seconds * 10) / 10;   // 0.1 秒精度足够
        const key = CACHE_PREFIX + offsetScopeKey(code, video);
        if (!rounded) {
            gmDelete(key);
            // 同时清掉旧 key：否则「重置」后又被旧值复活
            gmDelete(legacyOffsetKey(code));
            return 0;
        }
        gmSet(key, rounded);
        return rounded;
    }

    function formatOffset(seconds) {
        if (!seconds) return '0s（无偏移）';
        return (seconds > 0 ? '+' : '') + seconds + 's（字幕' + (seconds > 0 ? '推后' : '提前') + '）';
    }

    /**
     * 尽力解析出一个可用于估算的片长。
     * 真实站点上 video.duration 常常暂时无效：元数据未加载时是 NaN，
     * HLS / MediaSource 流可能是 Infinity；此时 seekable 末尾往往有全片范围，可兜底。
     * 返回 { value, source }，value <= 0 表示暂时拿不到。
     */
    function resolveVideoDuration(video) {
        if (!video) return { value: 0, source: '' };
        const duration = Number(video.duration);
        if (Number.isFinite(duration) && duration > 0) {
            return { value: duration, source: 'duration' };
        }
        try {
            const seekable = video.seekable;
            if (seekable && seekable.length > 0) {
                const end = Number(seekable.end(seekable.length - 1));
                if (Number.isFinite(end) && end > 0) {
                    return { value: end, source: 'seekable' };
                }
            }
        } catch (err) { /* 未就绪时 end() 可能抛错 */ }
        return { value: 0, source: '' };
    }

    /**
     * 在页面所有 video 里找一个有有效片长的。
     * missav 这类页面可能同时有预览/广告 video，pickMainVideo 按面积选中的未必已加载元数据。
     */
    function findVideoWithDuration() {
        const candidates = [];
        if (state.lastVideo) candidates.push(state.lastVideo);
        for (const v of document.querySelectorAll('video')) {
            if (!candidates.includes(v)) candidates.push(v);
        }
        for (const v of candidates) {
            const r = resolveVideoDuration(v);
            if (r.value > 0) return { video: v, duration: r.value, source: r.source };
        }
        return null;
    }

    /**
     * 按片长给一个「估算」偏差，不静默应用。
     *
     * 思路：字幕末条通常结束在片尾/ED 前几秒。若当前视频比这个结束点长出一截，
     * 多出来的部分最可能是片头/预告（也可能是别的剪辑，所以只当建议）。
     * 片尾差接近常见片头长度时吸附到整数值，避免 62.3s 这种假精确。
     */
    function estimateOffsetFromDuration(cues, video, durationOverride) {
        const result = { ok: false, offset: 0, level: 'none', note: '', raw: 0 };
        const list = Array.isArray(cues) ? cues : [];
        if (!list.length) {
            result.note = '字幕还没解析出来';
            return result;
        }
        const target = video || state.lastVideo || pickMainVideo();
        if (!target) {
            result.note = '没找到视频';
            return result;
        }
        let resolved = Number.isFinite(durationOverride) && durationOverride > 0
            ? { value: durationOverride, source: 'resolved' }
            : resolveVideoDuration(target);
        if (resolved.value <= 0) {
            // 选中的 video 没就绪，试试页面上其他 video（预览/广告可能抢了主位）
            const alt = findVideoWithDuration();
            if (alt) resolved = { value: alt.duration, source: alt.source };
        }
        if (resolved.value <= 0) {
            result.note = '片长还没加载（请先播放视频，等进度条出现后再点估算）';
            result.waiting = true;
            return result;
        }
        const duration = resolved.value;
        result.durationSource = resolved.source;   // 'duration' 或 'seekable'，诊断用
        let lastEnd = -Infinity;
        for (const cue of list) {
            const end = Number(cue && cue.end);
            if (Number.isFinite(end) && end > lastEnd) lastEnd = end;
        }
        if (!Number.isFinite(lastEnd)) {
            result.note = '字幕时间解析失败';
            return result;
        }

        const raw = duration - lastEnd;             // = 偏差 + 常见片尾长度
        result.raw = raw;
        const guess = raw - OFFSET_TYPICAL_TAIL_SEC;

        let best = 0;
        let bestDiff = Infinity;
        const candidates = [0].concat(OFFSET_SNAP_CANDIDATES);
        for (const base of candidates) {
            const values = base === 0 ? [0] : [base, -base];
            for (const value of values) {
                const diff = Math.abs(guess - value);
                if (diff < bestDiff) { bestDiff = diff; best = value; }
            }
        }
        const snapped = bestDiff <= OFFSET_SNAP_TOLERANCE_SEC ? best : guess;
        let offset = clampOffset(snapped);

        if (raw > -3 && raw < 12) {
            offset = 0;
            result.level = 'high';
            result.note = '片尾差 ' + raw.toFixed(1) + 's，接近常见片尾长度，没发现明显片头差';
        } else if (bestDiff <= OFFSET_SNAP_TOLERANCE_SEC && Math.abs(offset) >= 10) {
            result.level = 'medium';
            result.note = '片尾差 ' + raw.toFixed(1) + 's，按常见片头长度估为 ' + formatOffset(offset);
        } else {
            result.level = 'low';
            result.note = '片尾差 ' + raw.toFixed(1) + 's，规律不明确，估算仅供参考';
        }
        // 用 seekable 兜底拿到的片长精度略低（可能是分段范围），调低一档置信度
        if (resolved.source === 'seekable') {
            if (result.level === 'high') result.level = 'medium';
            result.note += '（片长取自可拖动范围，精度略低）';
        }
        result.ok = true;
        result.offset = offset;
        return result;
    }

    /** 自动校准开关：默认开启，用户可关。读的是 GM 持久值。 */
    function readAutoEstimate() {
        return gmGet(AUTO_ESTIMATE_KEY, true) !== false;
    }

    function writeAutoEstimate(on) {
        gmSet(AUTO_ESTIMATE_KEY, Boolean(on));
    }

    /** 站点自带字幕跳过开关：默认开启，用户可关。 */
    function readSiteTrackSkip() {
        return gmGet(SITE_TRACK_SKIP_KEY, true) !== false;
    }

    function writeSiteTrackSkip(on) {
        gmSet(SITE_TRACK_SKIP_KEY, Boolean(on));
    }

    /** 网页主播放器 DOM 字幕覆盖层开关：默认开启，用户可关。 */
    function readInpageOverlay() {
        return gmGet(INPAGE_OVERLAY_KEY, true) !== false;
    }

    function writeInpageOverlay(on) {
        gmSet(INPAGE_OVERLAY_KEY, Boolean(on));
    }

    /**
     * 字幕挂载成功后调用：自动按片长估算偏差并应用，免去手动点两次。
     *
     * 四道保护，缺一不可：
     * 1) 开关关闭 → 直接不碰；
     * 2) 该片源已有偏移（手动调过或上次自动套用过）→ 尊重现状，不覆盖；
     * 3) 片长没就绪 → 后台轮询等（真实站点元数据延迟），不打扰、最多 30s；
     * 4) 只自动套用 high/medium 两档；low（仅供参考）只提示不套用，避免推错几十秒。
     *
     * 应用走 applyLiveOffset 的同一条路径：写回偏移、重挂轨、保留播放位置。
     */
    function autoEstimateAndApply(code, video, cues, initialOffset) {
        clearTimeout(state.autoEstimateTimer);
        if (!readAutoEstimate()) return;
        if (!code || !video || !cues || !cues.length) return;
        if (initialOffset) {
            log('自动校准跳过：该片源已有偏移 ' + initialOffset + 's');
            return;
        }

        let tries = 0;
        const attempt = () => {
            // 每一轮都重新确认开关与现状，期间用户若手动调了就立刻收手
            if (!readAutoEstimate()) { clearTimeout(state.autoEstimateTimer); return; }
            if (readOffset(code, video) !== 0) {
                log('自动校准收手：期间已有偏移');
                clearTimeout(state.autoEstimateTimer);
                return;
            }
            const resolved = findVideoWithDuration();
            const result = estimateOffsetFromDuration(cues, video,
                resolved ? resolved.duration : undefined);
            if (!result.ok && result.waiting) {
                // 片长还没就绪（真实站点常见），继续后台等
                tries++;
                if (tries <= AUTO_ESTIMATE_WAIT_TRIES) {
                    state.autoEstimateTimer = setTimeout(attempt, AUTO_ESTIMATE_WAIT_MS);
                } else {
                    log('自动校准放弃：等待片长超时');
                }
                return;
            }
            clearTimeout(state.autoEstimateTimer);
            if (!result.ok || !result.offset) return;   // 没发现偏差或无法估算
            if (result.level === 'low') {
                // 规律不明确：只提示，不静默套用
                log('自动校准未套用（仅供参考）：' + result.note);
                toast('片长估算 ' + formatOffset(result.offset) + ' 仅供参考，未自动套用；可在面板确认', 3600);
                return;
            }
            state.plannedOffset = result.offset;
            applyLiveOffset();
            const levelText = { high: '较可靠', medium: '中等把握' }[result.level] || '';
            toast('已按片长自动校准 ' + formatOffset(result.offset) + '（' + levelText + '）' +
                  '｜若正在小窗看，请重开一次悬浮窗', 4000);
            log('自动校准已应用', code, result.offset, result.level);
        };
        // 片长就绪就立即套用；没就绪则进入轮询（挂载初期通常是这种情况）
        attempt();
    }

    /* ===== 模块 8：主流程 ===== */

    async function attachChineseSubtitle(video, options = {}) {
        const { force = false } = options;
        if (!video) return false;
        if (state.busy) return false;

        const code = detectCode();
        if (!code) {
            if (force) toast('没识别到番号，无法自动查找字幕');
            log('未识别到番号，跳过');
            return false;
        }

        if (!force && readSiteTrackSkip() && hasSiteSubtitle(video)) {
            log('播放器/网页已有字幕，按约定不自动获取' +
                '（可在菜单关闭「站点字幕跳过」，或用「立刻搜索并挂载」手动开启）');
            if (isAutoHost() || readHostWhitelist().includes(location.hostname)) {
                toast('检测到站点已有字幕，已跳过自动获取；' +
                    '想强制挂中文字幕可用菜单「立刻搜索并挂载中文字幕」', 4200);
            }
            state.attached = true;
            return true;
        }

        state.busy = true;
        toast('正在查找 ' + code + ' 的中文字幕…', 9000);
        try {
            let srt = readCache(code);
            const fromCache = Boolean(srt);
            if (!srt) {
                const srtUrl = await resolveSrtUrl(code);
                if (!srtUrl) {
                    toast(code + ' 没找到中文字幕');
                    return false;
                }
                log('下载字幕', srtUrl);
                srt = decodeBytes(await requestBinary(srtUrl));
                if (!srt || srt.length < 16) {
                    toast('字幕内容为空');
                    return false;
                }
                writeCache(code, srt);
            }
            const cues = parseSrt(srt);
            state.lastCues = cues;
            if (!cues.length) {
                toast('字幕解析为空，格式可能不受支持');
                return false;
            }
            const offset = readOffset(code, video);
            const result = await injectSubtitle(video, srt, cues, offset);
            if (result.channel === 'none') {
                toast('字幕挂载失败（两种通道都没成功）', 4000);
                return false;
            }
            state.attached = true;
            state.lastChannel = result.channel;
            // 记住现场，供「调延迟」时原地重新注入，不必重新联网下载
            state.lastCode = code;
            state.lastSrt = srt;
            state.lastVideo = video;
            state.lastOffset = result.offset || 0;
            const suffix = result.channel === 'cue' ? '［降级通道：悬浮窗可能不显示］' : '';
            const effectiveOffset = result.offset || 0;
            const offsetNote = effectiveOffset ? '，延迟 ' + formatOffset(effectiveOffset) : '';
            // 网页主播放器叠加 DOM 字幕（cue 已平移到实际生效的偏移）
            const overlayCues = shiftCues(cues, effectiveOffset);
            startInpageOverlay(overlayCues);
            toast('已挂载中文字幕 ' + result.count + ' 条（' + code +
                  (fromCache ? '，来自缓存' : '') + offsetNote + '）' + suffix +
                  '，网页播放器与悬浮窗均可显示', 4600);
            log('挂载成功', code, result.channel, result.count, '条');
            // 获取字幕后自动估算并套用偏差：片长还没就绪时内部会后台轮询等待
            autoEstimateAndApply(code, video, cues, offset);
            return true;
        } catch (err) {
            state.lastError = err && err.message ? err.message : String(err);
            log('挂载失败', err);
            toast('字幕获取失败：' + state.lastError, 4000);
            return false;
        } finally {
            state.busy = false;
        }
    }

    /* ===== 模块 9：视频探测与替换监听 ===== */

    function bindVideo(video) {
        if (!video || video.dataset.pipZhSubBound === '1') return;
        video.dataset.pipZhSubBound = '1';
        // 站点切换清晰度/线路时常常重建 <video>，这里监听新节点后重挂
        attachChineseSubtitle(video);
    }

    function scanVideos() {
        const videos = [...document.querySelectorAll('video')];
        if (!videos.length) return false;
        for (const video of videos) bindVideo(video);
        return true;
    }

    function observeVideoReplacement() {
        const observer = new MutationObserver((mutations) => {
            for (const mutation of mutations) {
                for (const node of mutation.addedNodes) {
                    if (!(node instanceof Element)) continue;
                    if (node.tagName === 'VIDEO') {
                        bindVideo(node);
                        return;
                    }
                    const inner = node.querySelector && node.querySelector('video');
                    if (inner) { bindVideo(inner); return; }
                }
            }
        });
        try {
            observer.observe(document.documentElement, { childList: true, subtree: true });
        } catch (err) { log('监听视频替换失败', err); }
    }

    function waitForVideo() {
        if (scanVideos()) { observeVideoReplacement(); return; }
        let tries = 0;
        const timer = setInterval(() => {
            tries += 1;
            if (scanVideos()) {
                clearInterval(timer);
                observeVideoReplacement();
                return;
            }
            if (tries >= VIDEO_POLL_MAX_TRIES) {
                clearInterval(timer);
                log('等待视频超时，放弃本次');
            }
        }, VIDEO_POLL_INTERVAL_MS);
    }

    /* ===== 模块 10：菜单与启动判定 ===== */

    function isAutoHost() {
        const host = location.hostname.replace(/^www\./, '');
        return AUTO_HOSTS.some((item) => host === item || host.endsWith('.' + item));
    }

    function readHostWhitelist() {
        const list = gmGet(CACHE_KEY_HOSTS, []);
        return Array.isArray(list) ? list : [];
    }

    function toggleHostWhitelist() {
        const host = location.hostname;
        const list = readHostWhitelist();
        const index = list.indexOf(host);
        if (index >= 0) {
            list.splice(index, 1);
            gmSet(CACHE_KEY_HOSTS, list);
            toast('已移除本站的常驻启用：' + host);
        } else {
            list.push(host);
            gmSet(CACHE_KEY_HOSTS, list);
            toast('已在本站常驻启用：' + host + '（刷新后生效）');
        }
    }

    function registerMenus() {
        if (typeof GM_registerMenuCommand !== 'function') return;
        GM_registerMenuCommand('立刻搜索并挂载中文字幕', () => {
            const video = pickMainVideo();
            if (!video) { toast('当前页面没有找到视频'); return; }
            attachChineseSubtitle(video, { force: true });
        });
        GM_registerMenuCommand('清除本番号字幕缓存', () => {
            const code = detectCode();
            if (!code) { toast('没识别到番号'); return; }
            clearCache(code);
            toast('已清除 ' + code + ' 的缓存');
        });
        GM_registerMenuCommand('打开字幕延迟调节面板', openOffsetPanel);
        GM_registerMenuCommand('片长自动校准：' + (readAutoEstimate() ? '开（点此关闭）' : '关（点此开启）'), () => {
            const on = !readAutoEstimate();
            writeAutoEstimate(on);
            toast('片长自动校准已' + (on ? '开启：下次挂载字幕后会自动估算并套用偏差' :
                '关闭：以后只挂载字幕，不自动改偏差'), 3600);
        });
        GM_registerMenuCommand('站点已有字幕则跳过：' + (readSiteTrackSkip() ? '开（点此关闭）' : '关（点此开启）'), () => {
            const on = !readSiteTrackSkip();
            writeSiteTrackSkip(on);
            toast(on ? '已开启「站点字幕跳过」：网页已有字幕时不再自动获取（菜单仍可手动挂载）' :
                '已关闭：即使站点有字幕也会自动挂中文字幕（可能出现双重字幕）', 4000);
        });
        GM_registerMenuCommand('网页播放器字幕：' + (readInpageOverlay() ? '开（点此关闭）' : '关（点此开启）'), () => {
            const on = !readInpageOverlay();
            writeInpageOverlay(on);
            if (on) {
                startInpageOverlay(state.overlayCues);
            } else {
                stopInpageOverlay();
            }
            toast(on ? '网页主播放器字幕已开启：字幕会叠在视频画面上' :
                '网页主播放器字幕已关闭：只保留悬浮窗字幕', 3600);
        });
        GM_registerMenuCommand('在本站常驻启用 / 取消', toggleHostWhitelist);
        GM_registerMenuCommand('显示诊断信息', () => {
            const video = pickMainVideo();
            const code = detectCode();
            const lines = [
                '站点：' + location.hostname,
                '番号：' + (code || '（未识别）'),
                '自动站点：' + (isAutoHost() ? '是' : '否'),
                '白名单：' + (readHostWhitelist().includes(location.hostname) ? '是' : '否'),
                '视频：' + (video ? '找到' : '无'),
                '轨道数：' + (video && video.textTracks ? video.textTracks.length : 0),
                '已有中文轨：' + (video ? (hasChineseTrack(video) ? '是' : '否') : '-'),
                '站点已有字幕：' + (video ? (hasSiteSubtitle(video) ? '是' : '否') : '-'),
                '字幕跳过开关：' + (readSiteTrackSkip() ? '开' : '关'),
                '网页字幕开关：' + (readInpageOverlay() ? '开' : '关'),
                '已挂载：' + (state.attached ? '是' : '否'),
                '延迟：' + formatOffset(readOffset(code || '', video)),
                '通道：' + (state.lastChannel || '未注入'),
                '忙：' + (state.busy ? '是' : '否'),
                '最近错误：' + (state.lastError || '无'),
            ];
            log(lines.join('\n'));
            toast(lines.join('／'), 8000);
        });
    }

    /* ===== 模块 11：字幕延迟调节面板 ===== */

    // 面板取代了原先的菜单项：GM_registerMenuCommand 的菜单点一次必然关闭，
    // 一档一档点着调非常难用。面板常驻，支持拖动连续调、长按连发、改完立刻重挂。
    const PANEL_STYLE_ID = 'pip-zh-sub-panel-style';
    const PANEL_POS_KEY = CACHE_PREFIX + 'panelPos';   // 记住面板被拖到哪儿，下次抬起就在原位
    // v0.4.4 放宽到 ±10 分钟：不同片源的片头差可能到 90/120s，±30s 不够用。
    const OFFSET_MIN = -600;
    const OFFSET_MAX = 600;
    const OFFSET_FINE_STEP = 0.1;
    const LONG_PRESS_INTERVAL_MS = 130;   // 长按连发的间隔
    const LIVE_APPLY_DEBOUNCE_MS = 160;   // 拖动过程中合并重挂，避免每 0.1 秒重建一次轨

    function ensurePanelStyle() {
        if (document.getElementById(PANEL_STYLE_ID)) return;
        const style = document.createElement('style');
        style.id = PANEL_STYLE_ID;
        style.textContent = [
            // 注入到别人页面上，不能假设对方有全局 box-sizing，这里自己声明
            '.pzsub-panel,.pzsub-panel *{box-sizing:border-box}',
            '.pzsub-panel{position:fixed;right:12px;bottom:110px;z-index:2147483646;',
            'width:min(88vw,320px);max-width:calc(100vw - 24px);padding:12px 14px 10px;border-radius:14px;',
            'background:rgba(18,22,30,.96);color:#e8edf5;',
            'font:14px/1.5 -apple-system,"PingFang SC",sans-serif;',
            'box-shadow:0 10px 34px rgba(0,0,0,.5);border:1px solid rgba(120,140,170,.28);',
            // 这行不能带 }：.pzsub-panel 的规则在下面 touch-action 那一行才闭合。
            // 之前多写一个 } 导致后续每条规则全部错位、被解析器丢弃。
            'will-change:left,top;',
            '-webkit-user-select:none;user-select:none;touch-action:manipulation}',
            '.pzsub-head{display:flex;align-items:center;gap:8px;margin-bottom:8px;',
            // 把手：光标与触摸行为都表明「这里可以拖」
            'cursor:grab;touch-action:none;padding:2px 0 6px;margin-top:-2px}',
            '.pzsub-head:active{cursor:grabbing}',
            '.pzsub-head::before{content:"⋮⋮";color:#5c6b82;font-size:13px;letter-spacing:-2px;flex:none}',
            '.pzsub-title{font-size:13px;color:#9fb0c9;flex:1}',
            '.pzsub-val{font-size:19px;font-weight:700;color:#6fe3a8;',
            'font-variant-numeric:tabular-nums;min-width:74px;text-align:right}',
            '.pzsub-x{appearance:none;border:0;background:transparent;color:#8a99b0;',
            'font-size:20px;line-height:1;padding:0 2px;cursor:pointer}',
            '.pzsub-range{width:100%;margin:2px 0 10px;accent-color:#6fe3a8}',
            '.pzsub-btns{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}',
            '.pzsub-btns button{appearance:none;border:1px solid #33415a;border-radius:9px;',
            'background:#1a2230;color:#e8edf5;padding:9px 0;font-size:14px;font-weight:600;',
            'font-family:inherit;cursor:pointer;-webkit-user-select:none;user-select:none}',
            '.pzsub-btns button:active{background:#243044}',
            '.pzsub-btns button[data-reset]{grid-column:span 2;color:#ffd479;border-color:#4a3f18}',
            // 下面两条必须整行：缺了闭合大括号会让 CSS 解析器丢掉整条规则，
            // 按钮就退回成单列窄条、文字被折成三行（v0.4.1 的实际故障）
            '.pzsub-btns button[data-reload]{grid-column:1 / -1;font-size:12.5px;padding:8px 4px}',
            '.pzsub-btns button[data-reopen]{grid-column:1 / -1;font-size:12.5px;padding:8px 4px;',
            'color:#9fd6ff;border-color:#2f4a6b;background:#16202e}',
            '.pzsub-btns button[data-estimate]{grid-column:1 / -1;font-size:12.5px;padding:8px 4px;',
            'color:#ffe0a3;border-color:#5a4a1f;background:#241f14}',
            '.pzsub-hint{margin-top:8px;font-size:11.5px;color:#7d8ba1;min-height:16px}',
        ].join('');
        (document.head || document.documentElement).appendChild(style);
    }

    /**
     * 能否判断当前处于系统级小窗（PiP）。
     *
     * Alook 的悬浮窗若是系统 PiP，document.pictureInPictureElement 会指向我们的 video；
     * 若是它自绘的原生浮层则检测不到。检测不到时不能当成「没开小窗」，
     * 只能把提示写成两种可能都成立的说法——宁可含糊，也不要给错信息。
     */
    function isPipActive(video) {
        try {
            if (document.pictureInPictureElement) return document.pictureInPictureElement === video;
            if (document.pictureInPictureEnabled === false) return false;
            return Boolean(video && video.webkitPresentationMode === 'picture-in-picture');
        } catch (err) {
            return false;
        }
    }

    /**
     * 尝试关闭小窗，让用户点一次悬浮即可以新偏移重新弹出。
     *
     * iOS Alook 的悬浮窗是自绘浮层，document.pictureInPictureElement 为 null，
     * 页面无法感知也无法关闭它。所以这里只能「尽力而为」：是系统 PiP 就直接关，
     * 不是就明确告诉用户手动关——不要假装成功。
     */
    async function closePipForReload() {
        const video = state.lastVideo || pickMainVideo();
        if (!isPipActive(video)) {
            setPanelHint('本浏览器的小窗由 App 自己绘制，脚本关不掉：' +
                '请手动点悬浮按钮关闭，再重新点一次悬浮播放');
            toast('请手动关闭悬浮窗，再重新点一次悬浮播放', 4200);
            return;
        }
        try {
            if (document.exitPictureInPicture) {
                await document.exitPictureInPicture();
            } else if (video && video.webkitSetPresentationMode) {
                video.webkitSetPresentationMode('inline');
            }
            setPanelHint('已关闭小窗：现在重新点悬浮播放，字幕就是最新偏移');
        } catch (err) {
            log('关闭小窗失败', err);
            setPanelHint('无法自动关闭小窗，请手动重新点悬浮播放');
        }
        refreshPanel();
    }

    function clampOffset(value) {
        const num = Number(value);
        if (!Number.isFinite(num)) return 0;
        return Math.min(OFFSET_MAX, Math.max(OFFSET_MIN, Math.round(num * 10) / 10));
    }

    function refreshPanel() {
        const panel = state.panelEl;
        if (!panel) return;
        const value = clampOffset(state.plannedOffset);
        const valueEl = panel.querySelector('.pzsub-val');
        const rangeEl = panel.querySelector('.pzsub-range');
        if (valueEl) valueEl.textContent = (value > 0 ? '+' : '') + value.toFixed(1) + 's';
        if (rangeEl && document.activeElement !== rangeEl) rangeEl.value = String(value);
        // 按钮常驻：Alook 的自绘浮层检测不到（pictureInPictureElement 为 null），
        // 不能依赖检测来决定是否露出入口，否则用户永远看不到它。
    }

    function setPanelHint(text) {
        const hint = state.panelEl && state.panelEl.querySelector('.pzsub-hint');
        if (hint) hint.textContent = text;
    }

    function clearPendingEstimate() {
        stopDurationWait();
        if (!state.pendingEstimate) return;
        state.pendingEstimate = null;
        const button = state.panelEl && state.panelEl.querySelector('button[data-estimate]');
        if (button) button.textContent = '按片长估算偏差';
    }

    /** 停止等待片长的轮询，并复位按钮文字（不碰 pendingEstimate）。 */
    function stopDurationWait() {
        if (!state.durationWait) return;
        clearInterval(state.durationWait.timer);
        state.durationWait = null;
        const button = state.panelEl && state.panelEl.querySelector('button[data-estimate]');
        if (button && !state.pendingEstimate) button.textContent = '按片长估算偏差';
    }

    /**
     * 点击估算但片长还没加载时进入等待：每 500ms 复查一次，最多等 30 秒。
     * 一旦 duration / seekable 就绪，立即算出待确认结果，按钮变回「应用估算 +Xs」，
     * 用户再点一次才真正应用——仍然保持两次点击，防误触逻辑不变。
     */
    function waitForDurationThenEstimate(btns) {
        stopDurationWait();
        const button = btns && btns.querySelector('button[data-estimate]');
        if (button) button.textContent = '等待片长…';
        setPanelHint('片长还没加载：请先点播放视频，元数据出来后会自动给估算值');
        toast('片长还没准备好，先播放一下视频，我会自动重试', 3400);

        let attempts = 0;
        const timer = setInterval(() => {
            attempts++;
            const resolved = findVideoWithDuration();
            if (resolved) {
                stopDurationWait();
                // 片长已就绪：用刚拿到的值直接估算，并标记为「刚就绪」
                const cues = (state.lastCues && state.lastCues.length) ? state.lastCues : [];
                prepareEstimate(btns, estimateOffsetFromDuration(cues, resolved.video, resolved.duration), true);
                return;
            }
            if (attempts >= 60) {   // 60 × 500ms = 30s
                stopDurationWait();
                setPanelHint('等待片长超时：请确认视频已加载（点一下播放），再点估算');
                toast('片长始终没加载，估算已取消', 3000);
            }
        }, 500);
        state.durationWait = { timer };
        // 立刻试一次，覆盖「其实刚好就绪」的情况
        const immediate = findVideoWithDuration();
        if (immediate) {
            stopDurationWait();
            const cues = (state.lastCues && state.lastCues.length) ? state.lastCues : [];
            prepareEstimate(btns, estimateOffsetFromDuration(cues, immediate.video, immediate.duration), true);
        }
    }

    /** 把估算结果设为待确认并更新面板 UI（点击估算与等待就绪后共用）。 */
    function prepareEstimate(btns, result, justResolved) {
        if (!result || !result.ok) {
            const note = result ? result.note : '未知原因';
            setPanelHint('估算失败：' + note);
            toast('估算失败：' + note, 3200);
            return;
        }
        const levelText = { high: '较可靠', medium: '中等把握', low: '仅供参考' }[result.level] || '仅供参考';
        state.pendingEstimate = result;
        const button = btns && btns.querySelector('button[data-estimate]');
        if (button) button.textContent = '应用估算 ' + (result.offset > 0 ? '+' : '') + result.offset + 's';
        const tail = justResolved ? '（片长刚就绪）' : '';
        setPanelHint(result.note + '（' + levelText + '）' + tail + '｜再点一次按钮应用，之后仍可手动微调');
        toast('估算 ' + formatOffset(result.offset) + '（' + levelText + '）：' + result.note, 4200);
    }

    /**
     * 面板上改动后走这里：先更新显示，再防抖落盘到轨道。
     * 拖动条会连续触发 input，防抖把中间的几十次合并成一两次真正重挂。
     */
    function queueLiveOffset(seconds) {
        // 用户一旦手动改了值，之前「待确认」的估算就作废
        clearPendingEstimate();
        state.plannedOffset = clampOffset(seconds);
        refreshPanel();
        clearTimeout(state.liveTimer);
        state.liveTimer = setTimeout(() => { applyLiveOffset(); }, LIVE_APPLY_DEBOUNCE_MS);
    }

    /**
     * 把当前面板值应用到正在播放的视频上。
     *
     * 三个要点：
     * 1) 复用 state.lastCues，不重新解析、更不重新下载；
     * 2) 重挂轨道前后记录播放状态，若被暂停则恢复，避免「一调就停」；
     * 3) 越界由 injectSubtitle 统一回退，这里只把实际生效值持久化。
     */
    async function applyLiveOffset() {
        const code = state.lastCode || detectCode();
        const video = state.lastVideo || pickMainVideo();
        const wanted = clampOffset(state.plannedOffset);

        if (!code) {
            setPanelHint('未识别到番号：先让字幕挂载成功再调');
            return;
        }
        if (!state.lastSrt || !video) {
            state.lastOffset = writeOffset(code, wanted, video);
            setPanelHint('已记录 ' + formatOffset(wanted) + '，字幕挂载后自动生效');
            return;
        }

        const cues = (state.lastCues && state.lastCues.length) ? state.lastCues : parseSrt(state.lastSrt);
        const wasPaused = video.paused;
        const beforeTime = video.currentTime;

        setPanelHint('正在应用…');
        const result = await injectSubtitle(video, state.lastSrt, cues, wanted);
        state.lastOffset = writeOffset(code, result.offset || 0, video);

        // 重挂轨道理论上不动播放位置，这里只做兜底：被意外暂停就恢复
        if (!wasPaused && video.paused) {
            try { await video.play(); } catch (err) { log('恢复播放失败', err); }
        }
        if (Math.abs(video.currentTime - beforeTime) > 2 && !wasPaused) {
            try { video.currentTime = beforeTime; } catch (err) { /* 忽略 */ }
        }

        if (result.channel === 'none') {
            setPanelHint('重新挂载失败，已回退到 ' + formatOffset(state.lastOffset));
            return;
        }
        const clamped = wanted !== (result.offset || 0);
        state.plannedOffset = result.offset || 0;
        // 网页覆盖层换成新的偏移（无需重新下载/解析）
        startInpageOverlay(shiftCues(cues, result.offset || 0));
        refreshPanel();
        nudgeSeek(video);
        if (clamped) {
            setPanelHint('这个偏移会让字幕全部越出片长，已退回 ' + formatOffset(state.lastOffset));
        } else if (state.lastOffset) {
            setPanelHint('已生效 ' + formatOffset(state.lastOffset) + '（页面内 ' + result.count +
                ' 条）｜若正在小窗看，请重新点一次悬浮播放才会同步');
        } else {
            setPanelHint('已回到无偏移（' + result.count + ' 条）；小窗同样需重新弹出');
        }
    }

    /**
     * 极小幅度 seek 抖动。
     *
     * 目的：Alook 的悬浮窗只在弹出时解析一次字幕轨，之后不再回看 DOM。
     * 有些原生播放器在 seek 时会重新对齐字幕轨，这是页面侧唯一可能触发它
     * 重读的「外部刺激」。幅度取 20ms，肉眼看不出、不影响观感。
     */
    function nudgeSeek(video) {
        if (!video) return;
        const duration = video.duration;
        if (!Number.isFinite(duration) || duration <= 0) return;
        const before = video.currentTime;
        const forward = before + 0.02;
        const target = forward <= duration - 0.05 ? forward : Math.max(0, before - 0.02);
        try {
            video.currentTime = target;
        } catch (err) {
            log('seek 抖动失败', err);
        }
    }

    /**
     * 手动重载：彻底重建字幕轨再抖动一次。
     * 这是给「小窗开着但字幕没热更新」准备的手动出口——
     * 重建会让 page 侧拿到全新元素，配合 seek 抖动尽量逼原生层重新读取。
     */
    async function reloadSubtitleTrack() {
        const code = state.lastCode || detectCode();
        const video = state.lastVideo || pickMainVideo();
        if (!video || !state.lastSrt) {
            setPanelHint('字幕还没挂载，没有可重载的轨');
            return;
        }
        const wanted = clampOffset(state.plannedOffset);
        const cues = (state.lastCues && state.lastCues.length) ? state.lastCues : parseSrt(state.lastSrt);
        const wasPaused = video.paused;

        setPanelHint('正在重建字幕轨…');
        removeOwnTracks(video);
        const result = await injectSubtitle(video, state.lastSrt, cues, wanted);
        state.lastOffset = code ? writeOffset(code, result.offset || 0, video) : (result.offset || 0);
        if (result.channel !== 'none') startInpageOverlay(shiftCues(cues, result.offset || 0));
        nudgeSeek(video);
        if (!wasPaused && video.paused) {
            try { await video.play(); } catch (err) { log('恢复播放失败', err); }
        }
        setPanelHint(result.channel === 'none'
            ? '重建失败，已回退到 ' + formatOffset(state.lastOffset)
            : '已重建字幕轨；若小窗仍无字幕，需重开小窗');
    }

    function bindPanelButtonRepeat(panel) {
        let repeatTimer = 0;
        const stopRepeat = () => { clearInterval(repeatTimer); repeatTimer = 0; };
        panel.querySelectorAll('.pzsub-btns button[data-delta]').forEach((button) => {
            const delta = Number(button.getAttribute('data-delta'));
            const step = () => queueLiveOffset(state.plannedOffset + delta);
            button.addEventListener('pointerdown', (event) => {
                event.preventDefault();
                step();
                stopRepeat();
                // 长按连发：按住不放就持续调整，不必反复点
                repeatTimer = setInterval(step, LONG_PRESS_INTERVAL_MS);
            });
            ['pointerup', 'pointerleave', 'pointercancel'].forEach((name) => {
                button.addEventListener(name, stopRepeat);
            });
        });
    }

    /** 把面板钳制在视口内，避免拖到屏幕外找不回来 */
    function clampPanelToViewport(panel) {
        const rect = panel.getBoundingClientRect();
        const maxLeft = Math.max(0, window.innerWidth - rect.width - 4);
        const maxTop = Math.max(0, window.innerHeight - Math.min(rect.height, 120) - 4);
        let left = Math.min(Math.max(0, rect.left), maxLeft);
        let top = Math.min(Math.max(0, rect.top), maxTop);
        panel.style.left = left + 'px';
        panel.style.top = top + 'px';
        panel.style.right = 'auto';
        panel.style.bottom = 'auto';
        return { left, top };
    }

    function applySavedPanelPosition(panel) {
        const saved = gmGet(PANEL_POS_KEY, null);
        if (!saved || typeof saved !== 'object') return;
        const left = Number(saved.left);
        const top = Number(saved.top);
        if (!Number.isFinite(left) || !Number.isFinite(top)) return;
        panel.style.left = left + 'px';
        panel.style.top = top + 'px';
        panel.style.right = 'auto';
        panel.style.bottom = 'auto';
    }

    /**
     * 拖动面板：只认顶部标题条作为把手，避免和拖动条、按钮抢事件。
     * 用 pointer 事件统一处理鼠标与触摸；拖动期间 setPointerCapture，
     * 手指移出把手也不会断。
     */
    // 拖动状态放在模块级：document 上的监听器只绑一次，避免 SPA 反复重建面板时累积泄漏
    const dragState = { active: false, grabX: 0, grabY: 0 };
    let isDocDragBound = false;

    function beginPanelDrag(clientX, clientY) {
        const panel = state.panelEl;
        if (!panel) return;
        const rect = panel.getBoundingClientRect();
        dragState.active = true;
        dragState.grabX = clientX - rect.left;
        dragState.grabY = clientY - rect.top;
        // 首次拖动时把 right/bottom 定位换成 left/top，之后都用绝对坐标
        panel.style.right = 'auto';
        panel.style.bottom = 'auto';
        panel.style.left = rect.left + 'px';
        panel.style.top = rect.top + 'px';
    }

    function movePanelDrag(clientX, clientY) {
        const panel = state.panelEl;
        if (!dragState.active || !panel) return;
        const width = panel.getBoundingClientRect().width || 280;
        const maxLeft = Math.max(0, window.innerWidth - width - 4);
        const maxTop = Math.max(0, window.innerHeight - 48);
        panel.style.left = Math.min(Math.max(0, clientX - dragState.grabX), maxLeft) + 'px';
        panel.style.top = Math.min(Math.max(0, clientY - dragState.grabY), maxTop) + 'px';
    }

    function endPanelDrag() {
        if (!dragState.active) return;
        dragState.active = false;
        const panel = state.panelEl;
        if (!panel) return;
        const rect = panel.getBoundingClientRect();
        gmSet(PANEL_POS_KEY, { left: Math.round(rect.left), top: Math.round(rect.top) });
    }

    /**
     * 不用 pointer 事件 + setPointerCapture：iOS WKWebView 上 capture 可能失败，
     * 失败后 pointermove 不再派发给把手，表现为「拖一下就断」甚至完全拖不动
     * （真机上「关闭再打开后不能拖」即由此引起）。touch/mouse 双通道最稳。
     */
    function bindDocumentDragOnce() {
        if (isDocDragBound) return;
        isDocDragBound = true;

        // 必须挂在 document：手指移出把手后 touchmove 只会在 document 上继续派发
        document.addEventListener('touchmove', (event) => {
            if (!dragState.active) return;
            const touch = event.touches && event.touches[0];
            if (!touch) return;
            movePanelDrag(touch.clientX, touch.clientY);
            if (event.cancelable) event.preventDefault();   // 阻止页面跟着滚动
        }, { passive: false });
        document.addEventListener('touchend', endPanelDrag, { passive: true });
        document.addEventListener('touchcancel', endPanelDrag, { passive: true });
        document.addEventListener('mousemove', (event) => {
            if (dragState.active) movePanelDrag(event.clientX, event.clientY);
        });
        document.addEventListener('mouseup', endPanelDrag);
    }

    function initPanelDrag(panel) {
        const handle = panel.querySelector('.pzsub-head');
        if (!handle || handle.dataset.dragBound === '1') return;
        handle.dataset.dragBound = '1';
        bindDocumentDragOnce();

        const isOnButton = (node) => Boolean(node && node.closest && node.closest('button'));

        handle.addEventListener('touchstart', (event) => {
            if (isOnButton(event.target)) return;
            const touch = event.touches && event.touches[0];
            if (touch) beginPanelDrag(touch.clientX, touch.clientY);
        }, { passive: true });

        handle.addEventListener('mousedown', (event) => {
            if (isOnButton(event.target)) return;
            beginPanelDrag(event.clientX, event.clientY);
            event.preventDefault();
        });
    }

    function openOffsetPanel() {
        ensurePanelStyle();
        clearPendingEstimate();   // 换视频/重开面板时，旧的待确认估算不再有效
        if (state.panelEl && document.body.contains(state.panelEl)) {
            state.panelEl.style.display = 'block';
            // 屏幕尺寸可能变过（横竖屏切换），恢复后钳一次；
            // 只有已经用 left/top 定位过（拖过）才需要钳
            if (state.panelEl.style.left) clampPanelToViewport(state.panelEl);
            state.plannedOffset = readOffset(
                state.lastCode || detectCode() || '', state.lastVideo || pickMainVideo());
            refreshPanel();
            return state.panelEl;
        }

        const panel = document.createElement('div');
        panel.className = 'pzsub-panel';
        panel.setAttribute('data-pip-zh-sub', 'panel');

        const head = document.createElement('div');
        head.className = 'pzsub-head';
        head.innerHTML = '<span class="pzsub-title">字幕延迟</span>' +
            '<span class="pzsub-val">0.0s</span>' +
            '<button class="pzsub-x" title="关闭">×</button>';

        const range = document.createElement('input');
        range.type = 'range';
        range.className = 'pzsub-range';
        range.min = String(OFFSET_MIN);
        range.max = String(OFFSET_MAX);
        range.step = String(OFFSET_FINE_STEP);
        range.value = '0';

        const btns = document.createElement('div');
        btns.className = 'pzsub-btns';
        btns.innerHTML = [
            '<button data-delta="-1">-1</button>',
            '<button data-delta="-0.5">-0.5</button>',
            '<button data-delta="-0.1">-0.1</button>',
            '<button data-delta="0.1">+0.1</button>',
            '<button data-delta="0.5">+0.5</button>',
            '<button data-delta="1">+1</button>',
            '<button data-reset>重置</button>',
            '<button data-reload>页面内立即重载字幕轨</button>',
            '<button data-reopen>重开小窗以同步字幕</button>',
            '<button data-estimate>按片长估算偏差</button>',
        ].join('');

        const hint = document.createElement('div');
        hint.className = 'pzsub-hint';
        hint.textContent = '拖动/长按微调，或点「按片长估算」两次确认｜小窗只在弹出时读字幕';

        panel.appendChild(head);
        panel.appendChild(range);
        panel.appendChild(btns);
        panel.appendChild(hint);
        document.body.appendChild(panel);
        state.panelEl = panel;
        applySavedPanelPosition(panel);
        initPanelDrag(panel);

        // 打开时回填当前番号已保存的偏移，避免面板显示值和实际不一致
        state.plannedOffset = readOffset(
            state.lastCode || detectCode() || '', state.lastVideo || pickMainVideo());
        refreshPanel();

        range.addEventListener('input', () => {
            queueLiveOffset(Number(range.value));
        });
        btns.querySelector('button[data-reset]').addEventListener('click', () => {
            queueLiveOffset(0);
        });
        btns.querySelector('button[data-reopen]').addEventListener('click', () => {
            closePipForReload();
        });
        btns.querySelector('button[data-reload]').addEventListener('click', () => {
            reloadSubtitleTrack();
        });
        // 两次点击才应用：第一次给估算值，第二次确认。避免「估算」变成静默改轨。
        btns.querySelector('button[data-estimate]').addEventListener('click', () => {
            const pending = state.pendingEstimate;
            if (pending) {
                const value = pending.offset;
                clearPendingEstimate();
                queueLiveOffset(value);
                toast('已应用估算偏差 ' + formatOffset(value) + '｜可继续手动微调', 3600);
                return;
            }
            if (state.durationWait) {
                // 正在等片长时再点一次：立即复查，而不是重置等待
                const resolved = findVideoWithDuration();
                if (resolved) {
                    stopDurationWait();
                    const cues = (state.lastCues && state.lastCues.length) ? state.lastCues : [];
                    prepareEstimate(btns, estimateOffsetFromDuration(cues, resolved.video, resolved.duration), true);
                } else {
                    toast('片长还没加载，先播放一下视频', 2200);
                }
                return;
            }
            const code = state.lastCode || detectCode();
            const video = state.lastVideo || pickMainVideo();
            let srt = state.lastSrt;
            if (!srt && code) srt = readCache(code);
            const cues = (state.lastCues && state.lastCues.length)
                ? state.lastCues
                : (srt ? parseSrt(srt) : []);

            const result = estimateOffsetFromDuration(cues, video);
            if (result.waiting) {
                // 片长没就绪：进入等待轮询，不直接判失败
                waitForDurationThenEstimate(btns);
                return;
            }
            prepareEstimate(btns, result);
        });
        head.querySelector('.pzsub-x').addEventListener('click', () => {
            const rect = panel.getBoundingClientRect();
            gmSet(PANEL_POS_KEY, { left: Math.round(rect.left), top: Math.round(rect.top) });
            panel.style.display = 'none';
        });
        bindPanelButtonRepeat(panel);

        return panel;
    }

    function shouldActivate() {
        if (isAutoHost()) return true;
        if (readHostWhitelist().includes(location.hostname)) return true;
        // 非名单站点：只有 URL 里能明确看出番号才尝试，避免全站误伤
        return Boolean(extractCodeFromText(decodeURIComponent(location.pathname)));
    }

    function boot() {
        registerMenus();
        if (!shouldActivate()) {
            log('本页不满足启用条件，静默退出');
            return;
        }
        waitForVideo();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot, { once: true });
    } else {
        boot();
    }
})();
