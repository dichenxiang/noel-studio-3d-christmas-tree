/**
 * Noel Studio 主入口：场景启动、导演开场、主渲染循环、自动演示模式与手势状态联动
 */
import { CONFIG, STATE, applyQuality, parseInitialParams, getTheme, getEffectiveEffects } from './config.js';
import { initScene, composer, controls, mainGroup, clock, updateScene } from './scene.js';
import { createTreeSystem, updateTreeSystem } from './tree.js';
import { createSnowAndStars, updateSnowAndStars } from './snow.js';
import { initPhotos, updatePhotos, setPhotoCountCallback } from './photos.js';
import { restoreSavedMusic, unlockAudioOnFirstGesture } from './audio.js';
import {
    setDirectorCallbacks,
    startDirectorIntro,
    finishDirectorImmediately,
    updateDirector,
} from './director.js';
import { setGestureCallbacks } from './gestures.js';
import {
    initUI,
    syncThemeUI,
    syncModeUI,
    renderLiveCode,
    setGestureStatus,
    setGestureDebug,
    setCameraVisualState,
    switchTheme,
    applyAllVisualEffects,
} from './ui.js';

let demoMode = false;
let demoTimer = 0;
let demoStep = 0;
let lastUiSync = 0;

function damp(k, dt) {
    return 1 - Math.exp(-k * dt);
}

function boot() {
    const tier = applyQuality();
    const opts = parseInitialParams();
    demoMode = opts.demo;

    const theme = getTheme();
    STATE.showCode = theme.defaultShowCode;
    STATE.showLetter = theme.defaultShowLetter;

    console.info(
        `[NoelStudio] 画质档位: ${tier} | 松针粒子: ${CONFIG.particles.treeParticles} | 主题: ${theme.id}`
    );

    initScene();
    createTreeSystem();
    createSnowAndStars();
    initUI();
    unlockAudioOnFirstGesture();
    setPhotoCountCallback(() => syncModeUI());

    // 异步恢复 IndexedDB 照片与自定义 MP3，不阻塞首屏 WebGL 启动
    initPhotos();
    restoreSavedMusic();

    setDirectorCallbacks({
        onCodeUpdate: (lines, activeIdx) => renderLiveCode(lines, activeIdx),
        onStageChange: () => syncModeUI(),
        onIntroComplete: () => syncModeUI(),
    });

    setGestureCallbacks({
        onStatus: setGestureStatus,
        onDebug: setGestureDebug,
        onCameraState: setCameraVisualState,
        onGestureChange: () => syncModeUI(),
    });

    if (demoMode) {
        document.body.classList.add('ui-hidden');
    }

    if (opts.autoIntro) {
        startDirectorIntro(getEffectiveEffects().introStyle);
    } else {
        finishDirectorImmediately();
    }

    // 开放全局编程接口，支持开发者在浏览器控制台或二次开发中直接驱动全部视觉效果
    window.NOEL_STUDIO = {
        state: STATE,
        getConfig: () => getEffectiveEffects(),
        setTheme: (id, replay = true) => switchTheme(id, replay),
        patchEffects: (patch) => {
            Object.assign(STATE.customEffects, patch || {});
            applyAllVisualEffects(true);
        },
        setExpansion: (v) => {
            if (STATE.introRunning) finishDirectorImmediately();
            STATE.targetExpansion = Math.max(0, Math.min(1, Number(v)));
            STATE.mode = STATE.targetExpansion > 0.15 ? 'GALAXY' : 'TREE';
            syncModeUI();
        },
        setMode: (mode) => {
            if (STATE.introRunning) finishDirectorImmediately();
            STATE.mode = mode;
            if (mode === 'GALAXY' || mode === 'MEMORY') STATE.targetExpansion = 1;
            if (mode === 'TREE') STATE.targetExpansion = 0;
            syncModeUI();
        },
        replayIntro: (style) => {
            startDirectorIntro(style || getEffectiveEffects().introStyle);
            syncModeUI();
        },
    };

    syncThemeUI();
    syncModeUI();
    animate();
}

function updateRotation(dt) {
    const fx = getEffectiveEffects();
    if (STATE.mode === 'GALAXY' && STATE.hand.detected && !STATE.turboSpin) {
        const targetY = STATE.hand.x * Math.PI * 1.1;
        const targetX = STATE.hand.y * Math.PI * 0.22;
        STATE.rotation.y += (targetY - STATE.rotation.y) * damp(3.2, dt);
        STATE.rotation.x += (targetX - STATE.rotation.x) * damp(3.2, dt);
    } else if (!STATE.userControllingCamera) {
        const baseSpin = STATE.turboSpin
            ? 2.15
            : STATE.mode === 'MEMORY'
              ? 0.06
              : STATE.introRunning
                ? 0.42
                : STATE.expansion > 0.4
                  ? 0.16
                  : 0.28;
        STATE.rotation.y += baseSpin * fx.spinSpeedScale * dt;
        STATE.rotation.x += (0 - STATE.rotation.x) * damp(2.2, dt);
    }

    mainGroup.rotation.y = STATE.rotation.y;
    mainGroup.rotation.x = STATE.rotation.x;
}

function updateDemoSequence(dt) {
    if (!demoMode || STATE.introRunning) return;
    demoTimer += dt;
    if (demoTimer < 4.5) return;
    demoTimer = 0;

    const steps = [
        () => {
            STATE.targetExpansion = 1;
            STATE.mode = 'GALAXY';
        },
        () => {
            STATE.mode = 'MEMORY';
        },
        () => {
            switchTheme('crystal', true);
        },
        () => {
            switchTheme('sakura', true);
        },
        () => {
            switchTheme('emerald', true);
        },
    ];
    steps[demoStep % steps.length]();
    demoStep++;
    syncModeUI();
}

function animate() {
    requestAnimationFrame(animate);

    const dt = Math.min(clock.getDelta(), 0.08);
    const elapsed = clock.elapsedTime;

    updateDirector(dt);
    updateDemoSequence(dt);

    // 平滑插值星环展开百分比
    const prevExp = STATE.expansion;
    STATE.expansion += (STATE.targetExpansion - STATE.expansion) * damp(4.2, dt);
    if (Math.abs(STATE.expansion - STATE.targetExpansion) < 0.001) {
        STATE.expansion = STATE.targetExpansion;
    }

    updateRotation(dt);
    mainGroup.updateMatrixWorld(true);

    updateScene(elapsed);
    updateTreeSystem(dt, elapsed);
    updatePhotos(dt, elapsed);
    updateSnowAndStars(dt, elapsed);

    controls.update();
    composer.render();

    // 节流同步展开百分比与阶段文案（每 100ms 更新一次 DOM）
    if (elapsed - lastUiSync > 0.1 && (Math.abs(STATE.expansion - prevExp) > 0.002 || STATE.introRunning)) {
        lastUiSync = elapsed;
        syncModeUI();
    }
}

boot();
