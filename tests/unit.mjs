// 单元测试：番号归一化/提取、SRT 解析、编码探测。
//
// 这里不重写一份逻辑来测，而是从真实脚本生成「带测试出口的副本」再导入，
// 保证测的就是要发布的那份代码。副本生成是运行时的，不需要人工同步。
//
// 用法：node tests/unit.mjs

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const SCRIPT_PATH = new URL('../pip-zh-subtitle.user.js', import.meta.url);
const EXPORT_MARK = 'globalThis.__pipZhSubTest = {';

// 脚本是以 IIFE 形式写的，内部函数不会暴露到全局。
// 在结尾的 `})();` 之前插入一个出口，把要测的函数挂到 globalThis。
function buildTestCopy() {
    const source = fs.readFileSync(SCRIPT_PATH, 'utf8');
    if (!source.trimEnd().endsWith('})();')) {
        throw new Error('脚本结尾不是预期的 `})();`，测试副本无法注入');
    }
    const inject = `
    /* ===== 测试出口（运行时注入，脚本本体不含） ===== */
    globalThis.__pipZhSubTest = {
        normalizeCode, extractCodeFromText, parseSrt, decodeBytes,
        pickBestEntry, pickSimplifiedSrt, hasChineseTrack, hasSiteSubtitle, hasVisibleDomSubtitle,
        toSiteAbsolute, cueTextAtTime,
        srtToVtt, applyOffsetToVtt, shiftCues, formatVttTimestamp,
        readOffset, writeOffset, formatOffset, offsetScopeKey, estimateOffsetFromDuration,
        resolveVideoDuration, findVideoWithDuration, readAutoEstimate, writeAutoEstimate,
        readSiteTrackSkip, writeSiteTrackSkip, readInpageOverlay, writeInpageOverlay,
        srtToVtt,
    };
`;
    const index = source.lastIndexOf('})();');
    const patched = source.slice(0, index) + inject + source.slice(index);
    const target = path.join(os.tmpdir(), 'pip-zh-sub-test-copy.mjs');
    fs.writeFileSync(target, patched, 'utf8');
    return pathToFileURL(target).href;
}

// 脚本在模块顶部就引用了 document / location，导入前先给最小桩，
// 保证 boot 走「不满足启用条件 → 静默退出」这条分支即可。
globalThis.document = {
    readyState: 'complete',
    addEventListener() {},
    querySelectorAll: () => [],
    querySelector: () => null,
    title: '',
};
globalThis.location = { hostname: 'example.com', pathname: '/', search: '', href: '' };
globalThis.window = globalThis;

// GM 存储桩：让 readOffset/writeOffset 走真实的读写路径而不是永远返回默认值
const __store = new Map();
globalThis.GM_getValue = (key, fallback) => (__store.has(key) ? __store.get(key) : fallback);
globalThis.GM_setValue = (key, value) => { __store.set(key, value); };
globalThis.GM_deleteValue = (key) => { __store.delete(key); };

await import(buildTestCopy());
const T = globalThis.__pipZhSubTest;
if (!T) throw new Error('测试出口未生效，检查注入位置');

let pass = 0;
let fail = 0;

function eq(name, actual, expected) {
    const ok = JSON.stringify(actual) === JSON.stringify(expected);
    if (ok) {
        pass += 1;
        console.log('  PASS  ' + name);
    } else {
        fail += 1;
        console.log('  FAIL  ' + name +
            '\n        expect=' + JSON.stringify(expected) +
            '\n        actual=' + JSON.stringify(actual));
    }
}

console.log('\n== 番号归一化 ==');
eq('jur/958', T.normalizeCode('jur', '958'), 'JUR-958');
eq('JUR/00958 去前导零', T.normalizeCode('JUR', '00958'), 'JUR-958');
eq('HTTP 被黑名单挡掉', T.normalizeCode('HTTP', '404'), '');
eq('MP4 被黑名单挡掉', T.normalizeCode('mp4', '1080'), '');
eq('SSIS/001', T.normalizeCode('ssis', '001'), 'SSIS-001');

console.log('\n== 番号提取 ==');
eq('getav 路径', T.extractCodeFromText('https://getav.net/zh/videos/jur-958'), 'JUR-958');
eq('标题带中字', T.extractCodeFromText('JUR-958 中文字幕 4K'), 'JUR-958');
eq('无番号', T.extractCodeFromText('hello world 2026'), '');
eq('小写单词+空格+数字 不误判', T.extractCodeFromText('watch video 2026 online'), '');
eq('全大写前缀允许空格分隔', T.extractCodeFromText('SSIS 001 中文字幕'), 'SSIS-001');
eq('技术名不误判', T.extractCodeFromText('video codec vp9 h264 avc1'), '');
eq('协议版本号不误判', T.extractCodeFromText('HTTP/2 200 OK'), '');

console.log('\n== SRT 解析 ==');
const srt = [
    '\uFEFF1', '00:00:00,500 --> 00:00:03,500', '第 01 句 · 中文测试字幕', '',
    '2', '00:00:04,000 --> 00:00:07,500', '{\\an8}第二句<b>加粗</b>', '',
    '3', '00:00:08,000 --> 00:00:11,500', '第一行', '第二行', '',
].join('\r\n');
const cues = T.parseSrt(srt);
eq('条数', cues.length, 3);
eq('首条起点', cues[0].start, 0.5);
eq('首条终点', cues[0].end, 3.5);
eq('首条文本', cues[0].text, '第 01 句 · 中文测试字幕');
eq('剥离 ASS 标记与 HTML 标签', cues[1].text, '第二句加粗');
eq('多行文本保留换行', cues[2].text, '第一行\n第二行');
eq('毫秒补零 25 -> 0.25', T.parseSrt('1\n00:00:00,25 --> 00:00:01,00\nx').at(0).start, 0.25);
eq('空文本被丢弃', T.parseSrt('1\n00:00:00,000 --> 00:00:01,000\n\n').length, 0);

console.log('\n== SRT → VTT 转换 ==');
const vtt = T.srtToVtt(srt);
eq('带 WEBVTT 头', vtt.startsWith('WEBVTT\n\n'), true);
eq('时间戳逗号换成点', /00:00:00\.500 --> 00:00:03\.500/.test(vtt), true);
eq('不再残留逗号时间戳', /\d,\d{3}\s*-->/.test(vtt), false);
eq('剥离 ASS 标记', vtt.includes('{\\an8}'), false);
eq('剥离 HTML 标签', vtt.includes('<b>'), false);
eq('正文保留', vtt.includes('第 01 句 · 中文测试字幕'), true);
eq('多行文本保留', vtt.includes('第一行\n第二行'), true);
eq('重复头被去掉（只留一个 WEBVTT）',
   (T.srtToVtt('WEBVTT\n\n' + srt).match(/WEBVTT/g) || []).length, 1);
eq('已是 VTT 时可直接转换',
   T.srtToVtt('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n你好').includes('你好'), true);

console.log('\n== 编码探测 ==');
const utf8 = new TextEncoder().encode('中文字幕');
eq('UTF-8', T.decodeBytes(utf8.buffer), '中文字幕');
// "中文" 的 GBK 字节：D6 D0 CE C4 —— 硬按 UTF-8 解会是乱码，必须能自动退回 GBK
eq('GBK', T.decodeBytes(new Uint8Array([0xD6, 0xD0, 0xCE, 0xC4]).buffer), '中文');

console.log('\n== 时间轴偏移 ==');
eq('时间戳 0', T.formatVttTimestamp(0), '00:00:00.000');
eq('时间戳 65.5', T.formatVttTimestamp(65.5), '00:01:05.500');
eq('时间戳 3661.25', T.formatVttTimestamp(3661.25), '01:01:01.250');
eq('负值被夹到 0', T.formatVttTimestamp(-3), '00:00:00.000');

const vttBase = T.srtToVtt('1\n00:00:01,000 --> 00:00:03,000\n第一句\n\n2\n00:00:05,000 --> 00:00:07,000\n第二句\n');
eq('srtToVtt 有 WEBVTT 头', vttBase.startsWith('WEBVTT'), true);
eq('srtToVtt 逗号换点', vttBase.includes('00:00:01.000 --> 00:00:03.000'), true);
eq('偏移 0 原样返回', T.applyOffsetToVtt(vttBase, 0) === vttBase, true);

const plus = T.applyOffsetToVtt(vttBase, 1.5);
eq('正偏移推后首条起点', plus.includes('00:00:02.500 --> 00:00:04.500'), true);
eq('正偏移推后第二条', plus.includes('00:00:06.500 --> 00:00:08.500'), true);
eq('正偏移保留 WEBVTT 头', plus.startsWith('WEBVTT'), true);
eq('正偏移不丢字幕文本', plus.includes('第一句') && plus.includes('第二句'), true);

const minus = T.applyOffsetToVtt(vttBase, -2);
eq('负偏移首条被夹到 0', minus.includes('00:00:00.000 --> 00:00:01.000'), true);
eq('负偏移第二条正常', minus.includes('00:00:03.000 --> 00:00:05.000'), true);

const gone = T.applyOffsetToVtt(vttBase, -100);
eq('全部越界后只剩头', gone.trim(), 'WEBVTT');
eq('越界块被整块丢弃（不留孤立文本）', gone.includes('第一句'), false);

const noteVtt = 'WEBVTT\n\nNOTE 这是一条注释\n\n1\n00:00:01.000 --> 00:00:02.000\n正文\n';
eq('NOTE 段原样保留', T.applyOffsetToVtt(noteVtt, 1).includes('NOTE 这是一条注释'), true);

const cueList = [{ start: 1, end: 3, text: 'a' }, { start: 5, end: 7, text: 'b' }];
const shifted = T.shiftCues(cueList, -2);
// 第一条 1→3 平移后 start 夹到 0、end 变 1；第二条 5→7 平移后 3→5，仍然有效
eq('cue 平移后两条都保留', shifted.length, 2);
eq('cue 平移后首条起点夹到 0', shifted[0].start, 0);
eq('cue 平移后首条终点', shifted[0].end, 1);
eq('cue 平移后第二条起点', shifted[1].start, 3);
const droppedCues = T.shiftCues(cueList, -6);
// 第一条 end=3-6=-3 越界丢弃；第二条 end=7-6=1 仍在
eq('完全越界的 cue 被丢弃', droppedCues.length, 1);
eq('未越界的 cue 保留', droppedCues[0].start, 0);
eq('cue 偏移 0 返回原引用', T.shiftCues(cueList, 0) === cueList, true);

eq('偏移默认值', T.readOffset('TEST-001'), 0);
eq('偏移写入', T.writeOffset('TEST-001', 1.5), 1.5);
eq('偏移读回', T.readOffset('TEST-001'), 1.5);
eq('偏移按 0.1 秒取整', T.writeOffset('TEST-001', 1.24), 1.2);
eq('偏移归零即删除', T.writeOffset('TEST-001', 0), 0);
eq('归零后读回为 0', T.readOffset('TEST-001'), 0);
eq('不污染其他番号', T.readOffset('TEST-002'), 0);
eq('格式化：无偏移', T.formatOffset(0), '0s（无偏移）');
eq('格式化：推后', T.formatOffset(1.5), '+1.5s（字幕推后）');
eq('格式化：提前', T.formatOffset(-2), '-2s（字幕提前）');

console.log('\n== 分片源偏移 ==');
const videoA = { duration: 1200, videoWidth: 1920, videoHeight: 1080 };
const videoB = { duration: 1260, videoWidth: 1280, videoHeight: 720 };
eq('不同片源 key 不同',
    T.offsetScopeKey('TEST-001', videoA) !== T.offsetScopeKey('TEST-001', videoB), true);
eq('同片源 key 稳定（片长 4s 舍入误差内）',
    T.offsetScopeKey('TEST-001', videoA) ===
    T.offsetScopeKey('TEST-001', { duration: 1204, videoWidth: 1920, videoHeight: 1080 }), true);
T.writeOffset('TEST-SCOPE', 2.5, videoA);
eq('片源 A 写入', T.readOffset('TEST-SCOPE', videoA), 2.5);
eq('片源 B 不串值', T.readOffset('TEST-SCOPE', videoB), 0);
T.writeOffset('TEST-SCOPE', -1.5, videoB);
eq('片源 B 独立写入', T.readOffset('TEST-SCOPE', videoB), -1.5);
eq('片源 A 不受影响', T.readOffset('TEST-SCOPE', videoA), 2.5);
GM_setValue('pip-zh-sub/v1/offset/TEST-LEGACY', 3.5);
eq('旧 key 仍可兜底读取', T.readOffset('TEST-LEGACY', videoA), 3.5);
T.writeOffset('TEST-LEGACY', 0, videoA);
eq('重置会清掉旧 key，不会被旧值复活', T.readOffset('TEST-LEGACY', videoA), 0);

console.log('\n== 片长估算 ==');
const estCues = [{ start: 0, end: 600, text: '测试' }];
const r1 = T.estimateOffsetFromDuration(estCues, { duration: 604 });
eq('片尾差接近典型值 → 不偏移', r1.offset, 0);
eq('判定为高置信', r1.level, 'high');
const r2 = T.estimateOffsetFromDuration(estCues, { duration: 664 });
eq('片尾差 64s → 吸附到 +60s', r2.offset, 60);
eq('判定为中等置信', r2.level, 'medium');
const r3 = T.estimateOffsetFromDuration(estCues, { duration: 1000 });
eq('无规律时低置信', r3.level, 'low');
eq('片长未就绪不可估算', T.estimateOffsetFromDuration(estCues, { duration: NaN }).ok, false);
eq('没有字幕不可估算', T.estimateOffsetFromDuration([], { duration: 600 }).ok, false);

console.log('\n== 片长解析（真实站点场景）==');
eq('duration 正常 → 直接取', T.resolveVideoDuration({ duration: 664 }).value, 664);
eq('duration NaN 时从 seekable 末尾兜底',
    T.resolveVideoDuration({ duration: NaN, seekable: { length: 1, end: () => 664 } }).value, 664);
eq('duration 为 Infinity（HLS）时从 seekable 兜底',
    T.resolveVideoDuration({ duration: Infinity, seekable: { length: 1, end: () => 664 } }).value, 664);
eq('seekable 来源被标注',
    T.resolveVideoDuration({ duration: NaN, seekable: { length: 1, end: () => 664 } }).source, 'seekable');
eq('完全拿不到片长 → 0',
    T.resolveVideoDuration({ duration: NaN, seekable: { length: 0 } }).value, 0);
eq('seekable.end 抛错不崩',
    T.resolveVideoDuration({ duration: NaN, seekable: { length: 1, end: () => { throw new Error('x'); } } }).value, 0);
eq('null video → 0', T.resolveVideoDuration(null).value, 0);

console.log('\n== 片长未就绪：等待标志与覆盖值 ==');
const waiting = T.estimateOffsetFromDuration(estCues, { duration: NaN, seekable: { length: 0 } });
eq('片长未就绪时 ok=false', waiting.ok, false);
eq('片长未就绪时标记 waiting=true', waiting.waiting, true);
eq('没有字幕时不算等待', T.estimateOffsetFromDuration([], { duration: NaN }).waiting, undefined);
// 等待轮询拿到片长后用覆盖值估算，效果与 duration 直接可用时一致
const viaOverride = T.estimateOffsetFromDuration(estCues, { duration: NaN }, 664);
eq('覆盖片长后能估算', viaOverride.ok, true);
eq('覆盖片长后偏移与正常一致', viaOverride.offset, 60);

console.log('\n== 自动校准开关 ==');
eq('默认开启', T.readAutoEstimate(), true);
T.writeAutoEstimate(false);
eq('可关闭', T.readAutoEstimate(), false);
T.writeAutoEstimate(true);
eq('可重新开启', T.readAutoEstimate(), true);

console.log('\n== 站点字幕跳过 / 网页字幕开关 ==');
eq('站点字幕跳过默认开', T.readSiteTrackSkip(), true);
T.writeSiteTrackSkip(false);
eq('站点字幕跳过可关', T.readSiteTrackSkip(), false);
T.writeSiteTrackSkip(true);
eq('网页字幕覆盖层默认开', T.readInpageOverlay(), true);
T.writeInpageOverlay(false);
eq('网页字幕覆盖层可关', T.readInpageOverlay(), false);
T.writeInpageOverlay(true);

console.log('\n== 任意字幕轨检测（不限中文、不限 mode）==');
const trackVideo = (tracks) => ({ textTracks: tracks, querySelectorAll: () => [] });
eq('英文字幕轨也算站点字幕',
    T.hasSiteSubtitle(trackVideo([{ kind: 'subtitles', language: 'en', mode: 'showing' }])), true);
eq('captions 轨也算',
    T.hasSiteSubtitle(trackVideo([{ kind: 'captions', mode: 'hidden' }])), true);
eq('disabled 的轨不算看得见',
    T.hasSiteSubtitle(trackVideo([{ kind: 'subtitles', mode: 'disabled' }])), false);
eq('非字幕轨不算（metadata）',
    T.hasSiteSubtitle(trackVideo([{ kind: 'metadata', mode: 'showing' }])), false);
eq('没有轨且没有 DOM 字幕 → false', T.hasSiteSubtitle(trackVideo([])), false);
eq('中文轨判定仍保留',
    T.hasChineseTrack(trackVideo([{ kind: 'subtitles', language: 'zh-CN', mode: 'showing' }])), true);
eq('英文轨不被旧的中文字幕判定命中',
    T.hasChineseTrack(trackVideo([{ kind: 'subtitles', language: 'en', mode: 'showing' }])), false);

console.log('\n== 可见 DOM 字幕检测 ==');
// 临时替换 querySelectorAll：测可见文本、空文本、零尺寸、自有覆盖层四类
const realQueryAll = globalThis.document.querySelectorAll;
const domEl = (opts) => ({
    textContent: opts.text || '',
    offsetWidth: opts.w === undefined ? 100 : opts.w,
    offsetHeight: opts.h === undefined ? 20 : opts.h,
    getBoundingClientRect: () => ({ width: opts.w === undefined ? 100 : opts.w, height: opts.h === undefined ? 20 : opts.h }),
    hasAttribute: () => Boolean(opts.own),
});
globalThis.document.querySelectorAll = () => [domEl({ text: '站点自绘字幕' })];
eq('可见的字幕 div 被识别', T.hasSiteSubtitle(null), true);
globalThis.document.querySelectorAll = () => [domEl({ text: '' })];
eq('空文本不算字幕', T.hasSiteSubtitle(null), false);
globalThis.document.querySelectorAll = () => [domEl({ text: '字幕', w: 0, h: 0 })];
eq('零尺寸（隐藏）不算字幕', T.hasSiteSubtitle(null), false);
globalThis.document.querySelectorAll = () => [domEl({ text: '我方字幕', own: true })];
eq('脚本自己的覆盖层不算站点字幕', T.hasSiteSubtitle(null), false);
globalThis.document.querySelectorAll = realQueryAll;

console.log('\n== 网页覆盖层字幕匹配 ==');
const overlayCues = [{ start: 1, end: 3, text: '第一句' }, { start: 3, end: 5, text: '第二句' }];
eq('命中区间返回文本', T.cueTextAtTime(overlayCues, 2), '第一句');
eq('第二区间返回第二句', T.cueTextAtTime(overlayCues, 4), '第二句');
eq('区间外返回空', T.cueTextAtTime(overlayCues, 6), '');
eq('NaN 时间返回空', T.cueTextAtTime(overlayCues, NaN), '');

console.log('\n== 结果 ==');
console.log('  pass=' + pass + '  fail=' + fail);
process.exit(fail ? 1 : 0);
