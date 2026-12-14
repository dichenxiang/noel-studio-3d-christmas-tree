/**
 * 电影级开场导演状态机 + Live Code 终端实时同步驱动器
 *
 * 三套主题专属开场剧本：
 *   - sakura  : 樱花粉诗 `noel.js` 逐行代码同步驱动（礼盒开启→螺旋升空→银河散开→光柱聚合→逐层编织松树→丝带缠绕→爱心点亮→手写祝福信）
 *   - crystal : 冰晶雪花召唤演出（发光雪花弧线俯冲→水波星环圆盘→螺旋攀升→冰晶爆发定型→花体 Merry Christmas）
 *   - emerald : 翡翠星环速启演出（金芒螺旋点亮翡翠树→红金双丝带缠绕→星芒金星绽放→进入 6 手势星环交互）
 */
import * as THREE from 'three';
import { CONFIG, STATE, getTheme, getEffectiveEffects } from './config.js';
import { resetIntroTrail } from './tree.js';
import { triggerSnowBurst } from './snow.js';
import { playChime } from './audio.js';

const CODE_SCRIPTS = {
    sakura: [
        { t: 0.0, line: '// 平安夜 · 代码点亮圣诞树' },
        { t: 0.3, line: 'const tree = new Pine();' },
        { t: 0.65, line: 'const light = gift.open();' },
        { t: 1.55, line: 'await light.spiral();' },
        { t: 3.1, line: 'const dust = light.scatter();' },
        { t: 4.65, line: 'await dust.gather();' },
        { t: 5.75, line: '' },
        { t: 5.8, line: 'tree.formFrom(dust);' },
        { t: 8.1, line: '' },
        { t: 8.15, line: 'await dust.trace(ribbon);' },
        { t: 9.4, line: 'tree.tip = heart(dust);' },
        { t: 10.25, line: 'write("Merry Christmas");' },
    ],
    crystal: [
        { t: 0.0, line: '// 冰晶雪树 · 召唤开场' },
        { t: 0.45, line: 'const flake = snow.summon();' },
        { t: 1.35, line: 'await flake.ripple(iceRing);' },
        { t: 2.3, line: 'await flake.spiralUp();' },
        { t: 4.15, line: 'tree.crystallize(24000);' },
        { t: 5.2, line: 'await helix.ignite();' },
        { t: 6.0, line: 'write("Merry Christmas");' },
    ],
    emerald: [
        { t: 0.0, line: '// 奇幻圣诞 · 星环启幕' },
        { t: 0.4, line: 'const tree = new EmeraldPine();' },
        { t: 1.1, line: 'await tree.illuminate();' },
        { t: 2.3, line: 'await ribbons.wrap(["金辉", "绯红"]);' },
        { t: 3.3, line: 'tree.tip = star.ignite();' },
        { t: 3.9, line: 'gestures.enable(6); // 手势就绪' },
    ],
};

let activeStyle = 'emerald';
let elapsed = 0;
let triggeredEvents = new Set();
let onStageChangeCb = null;
let onCodeUpdateCb = null;
let onIntroCompleteCb = null;

export function setDirectorCallbacks({ onStageChange, onCodeUpdate, onIntroComplete } = {}) {
    onStageChangeCb = onStageChange || null;
    onCodeUpdateCb = onCodeUpdate || null;
    onIntroCompleteCb = onIntroComplete || null;
}

export function startDirectorIntro(styleOverride = null) {
    const fx = getEffectiveEffects();
    activeStyle = styleOverride || fx.introStyle || 'emerald';
    elapsed = 0;
    triggeredEvents.clear();
    resetIntroTrail();

    STATE.introRunning = true;
    STATE.mode = 'TREE';
    STATE.targetExpansion = 0;
    STATE.expansion = 0;
    STATE.turboSpin = false;

    const d = STATE.director;
    d.stage = 'START';
    d.buildProgress = 0;
    d.scatterMix = 0;
    d.gatherMix = 0;
    d.ribbonProgress = 0;
    d.topperScale = 0;
    d.treeOpacity = 0;
    d.rippleProgress = 0;
    d.giftCenterScale = 0;
    d.giftLidOpen = 0;
    d.flareIntensity = 0;
    d.orbVisible = false;
    d.orbPos = { x: 0, y: 0, z: 0 };
    d.letterVisible = false;

    if (onCodeUpdateCb) onCodeUpdateCb([], 0);
    if (onStageChangeCb) onStageChangeCb('INTRO_START', activeStyle);
}

/** 跳过开场直接进入完整定型态（比如 ?intro=0 或用户点击跳过） */
export function finishDirectorImmediately() {
    activeStyle = getEffectiveEffects().introStyle || 'emerald';
    STATE.introRunning = false;
    const d = STATE.director;
    d.stage = 'DONE';
    d.buildProgress = 1;
    d.scatterMix = 0;
    d.gatherMix = 0;
    d.ribbonProgress = 1;
    d.topperScale = 1;
    d.treeOpacity = 1;
    d.rippleProgress = 0;
    d.giftCenterScale = 0;
    d.giftLidOpen = 0;
    d.flareIntensity = 0;
    d.orbVisible = false;
    d.letterVisible = getTheme().defaultShowLetter;

    const script = CODE_SCRIPTS[activeStyle] || CODE_SCRIPTS.sakura;
    if (onCodeUpdateCb) {
        onCodeUpdateCb(
            script.map((s) => s.line),
            script.length - 1
        );
    }
    if (onIntroCompleteCb) onIntroCompleteCb(activeStyle);
}

function fireOnce(key, fn) {
    if (triggeredEvents.has(key)) return;
    triggeredEvents.add(key);
    fn();
}

function clamp01(v) {
    return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t) {
    return 1 - Math.pow(1 - clamp01(t), 3);
}

function easeInOutCubic(t) {
    const x = clamp01(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function updateDirector(dt) {
    if (!STATE.introRunning) return;

    elapsed += dt;
    updateCodeDisplay();

    if (activeStyle === 'sakura') {
        updateSakuraIntro(elapsed);
    } else if (activeStyle === 'crystal') {
        updateCrystalIntro(elapsed);
    } else {
        updateEmeraldIntro(elapsed);
    }
}

function updateCodeDisplay() {
    if (!onCodeUpdateCb) return;
    const script = CODE_SCRIPTS[activeStyle] || CODE_SCRIPTS.sakura;
    const lines = [];
    let activeIdx = -1;

    for (let i = 0; i < script.length; i++) {
        const entry = script[i];
        if (elapsed >= entry.t) {
            const nextT = i + 1 < script.length ? script[i + 1].t : entry.t + 0.9;
            const span = Math.max(0.28, Math.min(0.85, nextT - entry.t));
            const prog = clamp01((elapsed - entry.t) / span);
            const chars = Math.ceil(entry.line.length * prog);
            lines.push(entry.line.slice(0, chars));
            activeIdx = i;
        }
    }
    onCodeUpdateCb(lines, activeIdx);
}

/* ============================================================================
 * 剧本 1：樱花粉诗代码同步演出 (11.2s)
 * ========================================================================== */

function updateSakuraIntro(t) {
    const d = STATE.director;
    const H = CONFIG.tree.height;
    const R = CONFIG.tree.radius;

    // Stage 1 (0.0 - 1.5s): 粉色礼盒浮现 + 开盖 + 横向光晕
    if (t < 1.55) {
        d.stage = 'GIFT_OPEN';
        d.giftCenterScale = easeOutCubic(t / 0.65);
        d.giftLidOpen = t > 0.75 ? easeOutCubic((t - 0.75) / 0.65) : 0;
        d.flareIntensity = Math.sin(clamp01(t / 1.55) * Math.PI) * 0.92;
        d.orbPos = { x: 0, y: -1.0, z: 0 };
        d.treeOpacity = 0;
        fireOnce('gift', () => playChime('sparkle'));
        return;
    }

    // Stage 2 (1.55 - 3.1s): 礼盒化作光球，拖尾螺旋攀升
    if (t < 3.1) {
        d.stage = 'SPIRAL';
        const p = clamp01((t - 1.55) / 1.55);
        d.giftCenterScale = Math.max(0, 1 - p * 4.5);
        d.orbVisible = true;
        const turns = 2.6;
        const angle = p * turns * Math.PI * 2;
        const rad = THREE.MathUtils.lerp(R * 1.15, 0.5, easeInOutCubic(p));
        const y = THREE.MathUtils.lerp(-H * 0.45, H * 0.52, easeInOutCubic(p));
        d.orbPos = { x: Math.cos(angle) * rad, y, z: Math.sin(angle) * rad };
        d.flareIntensity = 0.65;
        d.treeOpacity = 0;
        fireOnce('spiral', () => playChime('expand'));
        return;
    }

    // Stage 3 (3.1 - 4.65s): 炸裂成水平旋转粉色星尘银河盘
    if (t < 4.65) {
        d.stage = 'SCATTER';
        const p = clamp01((t - 3.1) / 1.55);
        d.orbVisible = p < 0.25;
        d.flareIntensity = Math.max(0, 1 - p * 2.4) * 0.85;
        d.treeOpacity = easeOutCubic(p / 0.35);
        d.scatterMix = 1.0;
        d.gatherMix = 0.0;
        d.buildProgress = 0.0;
        d.rippleProgress = p;
        fireOnce('scatter', () => playChime('bloom'));
        return;
    }

    // Stage 4 (4.65 - 5.8s): 星尘向中心收束成高能粉雾光柱
    if (t < 5.8) {
        d.stage = 'GATHER';
        const p = easeInOutCubic((t - 4.65) / 1.15);
        d.orbVisible = false;
        d.treeOpacity = 1.0;
        d.scatterMix = 1.0 - p;
        d.gatherMix = p;
        d.rippleProgress = 0;
        d.flareIntensity = p * 0.55;
        d.orbPos = { x: 0, y: 0, z: 0 };
        fireOnce('gather', () => playChime('compact'));
        return;
    }

    // Stage 5 (5.8 - 8.15s): 自底向上逐层编织蓬松粉白松树
    if (t < 8.15) {
        d.stage = 'FORM_TREE';
        const p = clamp01((t - 5.8) / 2.35);
        d.treeOpacity = 1.0;
        d.scatterMix = 0.0;
        d.gatherMix = Math.max(0, 1 - p * 3.2);
        d.buildProgress = easeOutCubic(p);
        d.flareIntensity = Math.max(0, 0.55 * (1 - p * 2));
        return;
    }

    // Stage 6 (8.15 - 9.4s): 粉色螺旋光带自底向上缠绕整棵树
    if (t < 9.4) {
        d.stage = 'TRACE_RIBBON';
        const p = easeInOutCubic((t - 8.15) / 1.25);
        d.treeOpacity = 1.0;
        d.buildProgress = 1.0;
        d.gatherMix = 0.0;
        d.ribbonProgress = p;
        fireOnce('ribbon', () => playChime('sparkle'));
        return;
    }

    // Stage 7 (9.4 - 10.3s): 树顶粒子 3D 爱心点亮绽放
    if (t < 10.3) {
        d.stage = 'TOPPER';
        const p = easeOutCubic((t - 9.4) / 0.9);
        d.ribbonProgress = 1.0;
        d.topperScale = p;
        d.flareIntensity = Math.sin(p * Math.PI) * 0.9;
        d.orbPos = { x: 0, y: H * 0.5 + 1.35, z: 0 };
        fireOnce('topper', () => {
            playChime('bloom');
            triggerSnowBurst();
        });
        return;
    }

    // Stage 8 (10.3 - 11.4s): 书写 Merry Christmas 与定制祝福信
    d.stage = 'WRITE';
    d.topperScale = 1.0;
    d.flareIntensity = 0;
    d.letterVisible = true;
    fireOnce('letter', () => {
        if (onStageChangeCb) onStageChangeCb('SHOW_LETTER', activeStyle);
    });

    if (t >= 11.4) {
        STATE.introRunning = false;
        d.stage = 'DONE';
        if (onIntroCompleteCb) onIntroCompleteCb(activeStyle);
    }
}

/* ============================================================================
 * 剧本 2：冰晶雪花召唤演出 (7.4s)
 * ========================================================================== */

function updateCrystalIntro(t) {
    const d = STATE.director;
    const H = CONFIG.tree.height;
    const R = CONFIG.tree.radius;

    // Stage 1 (0.0 - 2.3s): 发光雪花划出优雅弧线，掠过地面激起冰面星环涟漪
    if (t < 2.3) {
        d.stage = 'SNOW_SWOOP';
        const p = clamp01(t / 2.3);
        d.orbVisible = true;
        d.treeOpacity = 0;

        // 从右侧高空俯冲划弧至底部中心
        const angle = THREE.MathUtils.lerp(-0.4, Math.PI * 1.45, easeInOutCubic(p));
        const rad = THREE.MathUtils.lerp(18.0, R * 0.98, p);
        const arcY = Math.sin(p * Math.PI) * 6.5 - H * 0.42 * p + 2.5 * (1 - p);
        d.orbPos = { x: Math.cos(angle) * rad, y: arcY, z: Math.sin(angle) * rad * 0.65 };

        if (p > 0.35) {
            d.rippleProgress = clamp01((p - 0.35) / 0.65);
            fireOnce('ripple', () => playChime('sparkle'));
        }
        return;
    }

    // Stage 2 (2.3 - 4.2s): 雪花沿圣诞树螺旋线急速攀升
    if (t < 4.2) {
        d.stage = 'CRYSTAL_SPIRAL';
        const p = easeInOutCubic((t - 2.3) / 1.9);
        d.orbVisible = true;
        const turns = 3.2;
        const angle = p * turns * Math.PI * 2 + Math.PI * 1.45;
        const rad = THREE.MathUtils.lerp(R * 0.98, 0.25, p);
        const y = THREE.MathUtils.lerp(-H * 0.46, H * 0.5 + 1.35, p);
        d.orbPos = { x: Math.cos(angle) * rad, y, z: Math.sin(angle) * rad };
        d.rippleProgress = Math.max(0, 1 - p * 1.8);
        d.treeOpacity = p > 0.55 ? (p - 0.55) / 0.45 * 0.4 : 0;
        d.buildProgress = p * 0.28;
        fireOnce('cspiral', () => playChime('expand'));
        return;
    }

    // Stage 3 (4.2 - 6.0s): 顶端绽放！24,000 冰晶星尘瀑布聚合成树 + 螺旋冰线点亮
    if (t < 6.0) {
        d.stage = 'CRYSTAL_BLOOM';
        const p = clamp01((t - 4.2) / 1.8);
        d.orbVisible = false;
        d.treeOpacity = 1.0;
        d.buildProgress = easeOutCubic(p);
        d.ribbonProgress = easeInOutCubic(clamp01((p - 0.12) / 0.88));
        d.topperScale = easeOutCubic(clamp01(p * 1.6));
        d.flareIntensity = Math.sin(clamp01(p * 1.35) * Math.PI) * 1.0;
        d.orbPos = { x: 0, y: H * 0.5 + 1.35, z: 0 };
        d.rippleProgress = easeOutCubic(p);
        fireOnce('cbloom', () => {
            playChime('bloom');
            triggerSnowBurst();
        });
        return;
    }

    // Stage 4 (6.0 - 7.4s): 定型收尾 + 底部花体字浮现
    d.stage = 'CRYSTAL_TITLE';
    const p = clamp01((t - 6.0) / 1.4);
    d.treeOpacity = 1.0;
    d.buildProgress = 1.0;
    d.ribbonProgress = 1.0;
    d.topperScale = 1.0;
    d.flareIntensity = 0;
    d.rippleProgress = Math.max(0, 1 - p);

    fireOnce('ctitle', () => {
        if (onStageChangeCb) onStageChangeCb('SHOW_CRYSTAL_TITLE', activeStyle);
    });

    if (t >= 7.4) {
        STATE.introRunning = false;
        d.stage = 'DONE';
        if (onIntroCompleteCb) onIntroCompleteCb(activeStyle);
    }
}

/* ============================================================================
 * 剧本 3：翡翠星环极速华丽开场 (4.4s)
 * ========================================================================== */

function updateEmeraldIntro(t) {
    const d = STATE.director;
    const H = CONFIG.tree.height;
    const R = CONFIG.tree.radius;

    if (t < 2.6) {
        d.stage = 'EMERALD_RISE';
        const p = easeOutCubic(t / 2.6);
        d.orbVisible = true;
        const angle = p * 3.0 * Math.PI * 2;
        const rad = THREE.MathUtils.lerp(R + 1.2, 0.3, p);
        const y = THREE.MathUtils.lerp(-H * 0.48, H * 0.5 + 1.35, p);
        d.orbPos = { x: Math.cos(angle) * rad, y, z: Math.sin(angle) * rad };

        d.treeOpacity = 1.0;
        d.buildProgress = p;
        d.ribbonProgress = easeInOutCubic(clamp01((p - 0.15) / 0.85));
        d.rippleProgress = p * 0.7;
        fireOnce('erise', () => playChime('expand'));
        return;
    }

    if (t < 4.2) {
        d.stage = 'EMERALD_CROWN';
        const p = clamp01((t - 2.6) / 1.6);
        d.orbVisible = false;
        d.treeOpacity = 1.0;
        d.buildProgress = 1.0;
        d.ribbonProgress = 1.0;
        d.topperScale = easeOutCubic(p);
        d.flareIntensity = Math.sin(p * Math.PI) * 0.85;
        d.orbPos = { x: 0, y: H * 0.5 + 1.35, z: 0 };
        d.rippleProgress = Math.max(0, 0.7 * (1 - p));
        fireOnce('ecrown', () => playChime('bloom'));
        return;
    }

    d.stage = 'DONE';
    d.topperScale = 1.0;
    d.flareIntensity = 0;
    d.rippleProgress = 0;
    STATE.introRunning = false;
    if (onIntroCompleteCb) onIntroCompleteCb(activeStyle);
}
