import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Volume2,
  VolumeX,
  RotateCcw,
  ListOrdered,
  HelpCircle,
  Moon,
  Sun,
  Trophy,
  X,
  Play,
  ChevronRight,
} from 'lucide-react';
import { GameState, RotatingPin, FlyingPin } from '../types';
import { sounds } from '../utils/sound';
import {
  getLevelConfig,
  createInitialRotatingPins,
  createQueuePins,
  getAngleDiff,
} from '../utils/gameLogic';

export const AAGame: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Persistent user records
  const [currentLevel, setCurrentLevel] = useState<number>(() => {
    const saved = localStorage.getItem('aa_current_level');
    return saved ? Math.max(1, parseInt(saved, 10)) : 1;
  });
  const [highestLevel, setHighestLevel] = useState<number>(() => {
    const saved = localStorage.getItem('aa_highest_level');
    return saved ? Math.max(1, parseInt(saved, 10)) : 1;
  });

  const [gameState, setGameState] = useState<GameState>('PLAYING');
  const [isMuted, setIsMuted] = useState<boolean>(sounds.isMuted);
  const [isDark, setIsDark] = useState<boolean>(() => {
    return localStorage.getItem('aa_dark_mode') === 'true';
  });
  const [showHelp, setShowHelp] = useState<boolean>(false);
  const [showLevelSelect, setShowLevelSelect] = useState<boolean>(false);
  const [remainingPins, setRemainingPins] = useState<number>(0);

  // Mutable game state in refs for 60fps rendering without react lag
  const gameStateRef = useRef<GameState>('PLAYING');
  const currentLevelRef = useRef<number>(currentLevel);
  const rotationAngleRef = useRef<number>(0);
  const rotationSpeedRef = useRef<number>(0.02);
  const rotatingPinsRef = useRef<RotatingPin[]>([]);
  const queuePinsRef = useRef<{ label: string }[]>([]);
  const flyingPinRef = useRef<FlyingPin | null>(null);
  const shakeTimeRef = useRef<number>(0);
  const flashColorRef = useRef<string | null>(null);
  const isDarkRef = useRef<boolean>(isDark);

  // Sync refs when state changes
  useEffect(() => {
    currentLevelRef.current = currentLevel;
  }, [currentLevel]);

  useEffect(() => {
    isDarkRef.current = isDark;
    localStorage.setItem('aa_dark_mode', String(isDark));
  }, [isDark]);

  // Dimensions & parameters
  const dimensionsRef = useRef({
    width: 360,
    height: 640,
    dpr: 1,
    centerCircle: { x: 180, y: 220 },
    centerRadius: 46,
    pinStemLength: 120,
    pinRadius: 9.5,
    bottomPinY: 480,
    shootSpeed: 24,
  });

  // Level Initialization
  const setupLevel = useCallback((level: number) => {
    const config = getLevelConfig(level);
    rotationSpeedRef.current = config.speed;
    rotationAngleRef.current = 0;
    rotatingPinsRef.current = createInitialRotatingPins(config.initialPins);
    queuePinsRef.current = createQueuePins(config.queuePins);
    flyingPinRef.current = null;
    gameStateRef.current = 'PLAYING';
    flashColorRef.current = null;
    shakeTimeRef.current = 0;

    setGameState('PLAYING');
    setRemainingPins(config.queuePins);
  }, []);

  // Set up current level
  useEffect(() => {
    setupLevel(currentLevel);
    localStorage.setItem('aa_current_level', String(currentLevel));
    if (currentLevel > highestLevel) {
      setHighestLevel(currentLevel);
      localStorage.setItem('aa_highest_level', String(currentLevel));
    }
  }, [currentLevel, highestLevel, setupLevel]);

  // Main action trigger: Shoot needle / Restart / Next level
  const handleAction = useCallback(() => {
    sounds.init();

    if (gameStateRef.current === 'FAIL') {
      // Retry same level
      setupLevel(currentLevelRef.current);
      return;
    }

    if (gameStateRef.current === 'SUCCESS') {
      // Advance to next level
      const nextLvl = currentLevelRef.current + 1;
      setCurrentLevel(nextLvl);
      return;
    }

    if (gameStateRef.current === 'PLAYING') {
      if (queuePinsRef.current.length > 0 && !flyingPinRef.current) {
        const pin = queuePinsRef.current.pop()!;
        flyingPinRef.current = {
          y: dimensionsRef.current.bottomPinY,
          label: pin.label,
        };
        setRemainingPins(queuePinsRef.current.length);
        sounds.playShoot();
        sounds.triggerHaptic('shoot');
      }
    }
  }, [setupLevel]);

  // Keyboard shortcut (Space / Up Arrow)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'Enter') {
        e.preventDefault();
        handleAction();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleAction]);

  // Canvas resize and render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;

    const handleResize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = rect.width;
      const height = rect.height;

      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.resetTransform?.();
      ctx.scale(dpr, dpr);

      const centerRadius = Math.max(38, Math.min(width * 0.12, 48));
      const pinStemLength = Math.max(95, Math.min(height * 0.18, 130));
      const pinRadius = Math.max(8.5, Math.min(width * 0.024, 10.5));
      const centerY = height * 0.33;
      const bottomPinY = height * 0.74;

      dimensionsRef.current = {
        width,
        height,
        dpr,
        centerCircle: { x: width / 2, y: centerY },
        centerRadius,
        pinStemLength,
        pinRadius,
        bottomPinY,
        shootSpeed: Math.max(20, height * 0.034),
      };
    };

    handleResize();

    const resizeObserver = new ResizeObserver(() => {
      handleResize();
    });
    resizeObserver.observe(container);

    // Game Update & Draw Loop
    const render = () => {
      const {
        width,
        height,
        centerCircle,
        centerRadius,
        pinStemLength,
        pinRadius,
        bottomPinY,
        shootSpeed,
      } = dimensionsRef.current;

      // Update Phase
      if (gameStateRef.current === 'FAIL') {
        if (shakeTimeRef.current > 0) {
          shakeTimeRef.current -= 1;
        }
      } else {
        // Rotate the wheel
        rotationAngleRef.current += rotationSpeedRef.current;
        if (rotationAngleRef.current >= Math.PI * 2) {
          rotationAngleRef.current -= Math.PI * 2;
        }
        if (rotationAngleRef.current < 0) {
          rotationAngleRef.current += Math.PI * 2;
        }

        // Flying pin logic
        if (flyingPinRef.current) {
          flyingPinRef.current.y -= shootSpeed;
          const targetY = centerCircle.y + pinStemLength;

          if (flyingPinRef.current.y <= targetY) {
            // Reached target circle
            let relativeAngle =
              (Math.PI / 2 - rotationAngleRef.current) % (Math.PI * 2);
            if (relativeAngle < 0) relativeAngle += Math.PI * 2;

            // Safe angle distance calculation
            const safeDistanceAngle = (pinRadius * 2.22) / pinStemLength;

            let collided = false;
            for (const pin of rotatingPinsRef.current) {
              if (getAngleDiff(relativeAngle, pin.angle) < safeDistanceAngle) {
                collided = true;
                break;
              }
            }

            if (collided) {
              gameStateRef.current = 'FAIL';
              setGameState('FAIL');
              flashColorRef.current = '#ef4444'; // Red alert
              shakeTimeRef.current = 18;
              sounds.playFail();
              sounds.triggerHaptic('fail');
            } else {
              // Successfully inserted!
              rotatingPinsRef.current.push({
                angle: relativeAngle,
                label: flyingPinRef.current.label,
                isNew: true,
              });
              flyingPinRef.current = null;

              // Check if completed
              if (queuePinsRef.current.length === 0) {
                gameStateRef.current = 'SUCCESS';
                setGameState('SUCCESS');
                flashColorRef.current = '#10b981'; // Emerald win
                sounds.playSuccess();
                sounds.triggerHaptic('success');
                // Update local storage highest level
                const nextHighest = Math.max(
                  currentLevelRef.current + 1,
                  parseInt(localStorage.getItem('aa_highest_level') || '1', 10)
                );
                localStorage.setItem('aa_highest_level', String(nextHighest));
                setHighestLevel(nextHighest);
              }
            }
          }
        }
      }

      // Draw Phase
      ctx.save();

      // Screen shake on collision
      if (shakeTimeRef.current > 0) {
        const shakeMagnitude = (shakeTimeRef.current / 18) * 8;
        const offsetX = (Math.random() - 0.5) * shakeMagnitude;
        const offsetY = (Math.random() - 0.5) * shakeMagnitude;
        ctx.translate(offsetX, offsetY);
      }

      // Background color
      const isDarkMode = isDarkRef.current;
      let bgStyle = isDarkMode ? '#121214' : '#f7f7f7';
      if (flashColorRef.current) {
        bgStyle = flashColorRef.current;
      }

      ctx.fillStyle = bgStyle;
      ctx.fillRect(0, 0, width, height);

      const hasFlash = Boolean(flashColorRef.current);
      const mainColor = hasFlash
        ? '#ffffff'
        : isDarkMode
        ? '#f3f4f6'
        : '#111827';
      const textColor = hasFlash
        ? flashColorRef.current === '#ef4444'
          ? '#ef4444'
          : '#10b981'
        : isDarkMode
        ? '#121214'
        : '#ffffff';

      // 1. Center main wheel
      ctx.beginPath();
      ctx.arc(centerCircle.x, centerCircle.y, centerRadius, 0, Math.PI * 2);
      ctx.fillStyle = mainColor;
      ctx.fill();

      // Level number in center
      ctx.fillStyle = textColor;
      ctx.font = `bold ${Math.round(centerRadius * 0.85)}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(currentLevelRef.current), centerCircle.x, centerCircle.y + 1);

      // 2. Rotating pins
      for (const pin of rotatingPinsRef.current) {
        const pinAngle = rotationAngleRef.current + pin.angle;
        const endX = centerCircle.x + Math.cos(pinAngle) * pinStemLength;
        const endY = centerCircle.y + Math.sin(pinAngle) * pinStemLength;

        // Pin needle stem
        ctx.beginPath();
        ctx.moveTo(centerCircle.x, centerCircle.y);
        ctx.lineTo(endX, endY);
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = mainColor;
        ctx.stroke();

        // Needle tip sphere
        ctx.beginPath();
        ctx.arc(endX, endY, pinRadius, 0, Math.PI * 2);
        ctx.fillStyle = mainColor;
        ctx.fill();

        // Needle number (if present)
        if (pin.label) {
          ctx.fillStyle = textColor;
          ctx.font = `bold ${Math.round(pinRadius * 1.15)}px system-ui, -apple-system, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(pin.label, endX, endY + 0.5);
        }
      }

      // 3. In-flight needle
      if (flyingPinRef.current) {
        const topY = flyingPinRef.current.y - (pinStemLength - centerRadius);

        ctx.beginPath();
        ctx.moveTo(centerCircle.x, flyingPinRef.current.y);
        ctx.lineTo(centerCircle.x, topY);
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = mainColor;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(centerCircle.x, flyingPinRef.current.y, pinRadius, 0, Math.PI * 2);
        ctx.fillStyle = mainColor;
        ctx.fill();

        ctx.fillStyle = textColor;
        ctx.font = `bold ${Math.round(pinRadius * 1.15)}px system-ui, -apple-system, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(flyingPinRef.current.label, centerCircle.x, flyingPinRef.current.y + 0.5);
      }

      // 4. Bottom queue needles
      const queueSpacing = pinRadius * 2.8;
      const maxShowQueue = 6;
      const queue = queuePinsRef.current;
      const showCount = Math.min(queue.length, maxShowQueue);

      for (let i = 0; i < showCount; i++) {
        const pin = queue[queue.length - 1 - i];
        const y = bottomPinY + i * queueSpacing;

        ctx.beginPath();
        ctx.arc(centerCircle.x, y, pinRadius, 0, Math.PI * 2);
        ctx.fillStyle = mainColor;
        ctx.fill();

        ctx.fillStyle = textColor;
        ctx.font = `bold ${Math.round(pinRadius * 1.15)}px system-ui, -apple-system, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pin.label, centerCircle.x, y + 0.5);
      }

      // 5. Hint text or end state banner
      if (gameStateRef.current === 'FAIL') {
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('挑戰失敗，點擊重新開始', centerCircle.x, height - 38);
      } else if (gameStateRef.current === 'SUCCESS') {
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('恭喜過關！點擊進入下一關', centerCircle.x, height - 38);
      }

      ctx.restore();

      animationFrameId = requestAnimationFrame(render);
    };

    animationFrameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animationFrameId);
      resizeObserver.disconnect();
    };
  }, []);

  const handleToggleSound = (e: React.MouseEvent) => {
    e.stopPropagation();
    const muted = sounds.toggleMute();
    setIsMuted(muted);
  };

  const handleToggleDark = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsDark((prev) => !prev);
  };

  const handleRestart = (e: React.MouseEvent) => {
    e.stopPropagation();
    setupLevel(currentLevel);
  };

  const handleSelectLevel = (lvl: number) => {
    setCurrentLevel(lvl);
    setShowLevelSelect(false);
  };

  return (
    <div
      className={`min-h-screen w-full flex flex-col items-center justify-center select-none transition-colors duration-200 ${
        isDark ? 'bg-neutral-950 text-neutral-100' : 'bg-neutral-100 text-neutral-900'
      }`}
    >
      {/* Game Card Container */}
      <div
        id="game-viewport"
        ref={containerRef}
        onClick={handleAction}
        className={`relative w-full max-w-[440px] h-[94vh] max-h-[820px] rounded-2xl shadow-xl overflow-hidden cursor-pointer touch-none flex flex-col border transition-colors ${
          isDark
            ? 'bg-[#121214] border-neutral-800 shadow-neutral-950/50'
            : 'bg-[#f7f7f7] border-neutral-200/80 shadow-neutral-300/40'
        }`}
      >
        {/* Top Header Bar */}
        <header
          id="game-header"
          className="absolute top-0 left-0 right-0 z-10 px-4 py-3 flex items-center justify-between pointer-events-none"
        >
          {/* Level Info & Trophy */}
          <div className="flex items-center gap-2 pointer-events-auto">
            <button
              id="btn-level-list"
              onClick={(e) => {
                e.stopPropagation();
                setShowLevelSelect(true);
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold tracking-wide border transition-all ${
                isDark
                  ? 'bg-neutral-900/90 text-neutral-200 border-neutral-700/60 hover:bg-neutral-800'
                  : 'bg-white/90 text-neutral-800 border-neutral-300/70 hover:bg-neutral-50 shadow-xs'
              }`}
              title="關卡列表"
            >
              <ListOrdered className="w-3.5 h-3.5" />
              <span>第 {currentLevel} 關</span>
            </button>

            <div
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-medium border ${
                isDark
                  ? 'bg-neutral-900/60 text-amber-400 border-neutral-800'
                  : 'bg-white/70 text-amber-600 border-neutral-200 shadow-xs'
              }`}
              title="最高過關記錄"
            >
              <Trophy className="w-3 h-3" />
              <span>最高: {highestLevel}</span>
            </div>
          </div>

          {/* Controls: Restart, Audio, Dark mode, Help */}
          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              id="btn-restart"
              onClick={handleRestart}
              className={`p-2 rounded-full border transition-all ${
                isDark
                  ? 'bg-neutral-900/90 text-neutral-300 border-neutral-700/60 hover:bg-neutral-800 hover:text-white'
                  : 'bg-white/90 text-neutral-700 border-neutral-300/70 hover:bg-neutral-50 hover:text-black shadow-xs'
              }`}
              title="重來本關"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            <button
              id="btn-sound"
              onClick={handleToggleSound}
              className={`p-2 rounded-full border transition-all ${
                isDark
                  ? 'bg-neutral-900/90 text-neutral-300 border-neutral-700/60 hover:bg-neutral-800 hover:text-white'
                  : 'bg-white/90 text-neutral-700 border-neutral-300/70 hover:bg-neutral-50 hover:text-black shadow-xs'
              }`}
              title={isMuted ? '開啟音效' : '靜音'}
            >
              {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>

            <button
              id="btn-theme"
              onClick={handleToggleDark}
              className={`p-2 rounded-full border transition-all ${
                isDark
                  ? 'bg-neutral-900/90 text-neutral-300 border-neutral-700/60 hover:bg-neutral-800 hover:text-white'
                  : 'bg-white/90 text-neutral-700 border-neutral-300/70 hover:bg-neutral-50 hover:text-black shadow-xs'
              }`}
              title="切換深淺模式"
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>

            <button
              id="btn-help"
              onClick={(e) => {
                e.stopPropagation();
                setShowHelp(true);
              }}
              className={`p-2 rounded-full border transition-all ${
                isDark
                  ? 'bg-neutral-900/90 text-neutral-300 border-neutral-700/60 hover:bg-neutral-800 hover:text-white'
                  : 'bg-white/90 text-neutral-700 border-neutral-300/70 hover:bg-neutral-50 hover:text-black shadow-xs'
              }`}
              title="玩法說明"
            >
              <HelpCircle className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* HTML5 Canvas for the game */}
        <canvas id="gameCanvas" ref={canvasRef} className="w-full h-full block" />

        {/* Bottom Needle Status Indicator */}
        <div className="absolute bottom-3 left-4 right-4 z-10 flex items-center justify-between text-xs pointer-events-none opacity-60">
          <span className="font-mono">剩餘: {remainingPins} 針</span>
          <span className="hidden sm:inline">點擊 / 空白鍵發射</span>
        </div>

        {/* Level Selection Modal */}
        {showLevelSelect && (
          <div
            id="modal-level-select"
            className="absolute inset-0 z-30 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={(e) => {
              e.stopPropagation();
              setShowLevelSelect(false);
            }}
          >
            <div
              className={`w-full max-w-[340px] max-h-[80%] rounded-xl p-5 shadow-2xl flex flex-col border ${
                isDark ? 'bg-neutral-900 border-neutral-800 text-white' : 'bg-white border-neutral-200 text-neutral-900'
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <ListOrdered className="w-5 h-5 text-indigo-500" />
                  <h2 className="font-bold text-base">選擇關卡</h2>
                </div>
                <button
                  onClick={() => setShowLevelSelect(false)}
                  className="p-1 rounded-full hover:bg-neutral-200/50 dark:hover:bg-neutral-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-3">
                你已解鎖至第 {highestLevel} 關，點擊可重遊任何已過關卡：
              </p>

              <div className="grid grid-cols-5 gap-2 overflow-y-auto max-h-60 p-1">
                {Array.from({ length: Math.max(highestLevel, 15) }, (_, i) => i + 1).map((lvl) => {
                  const isUnlocked = lvl <= highestLevel;
                  const isCurrent = lvl === currentLevel;

                  return (
                    <button
                      key={lvl}
                      disabled={!isUnlocked}
                      onClick={() => handleSelectLevel(lvl)}
                      className={`h-10 rounded-lg font-semibold text-sm flex items-center justify-center transition-all ${
                        isCurrent
                          ? 'bg-indigo-600 text-white shadow-md ring-2 ring-indigo-400'
                          : isUnlocked
                          ? isDark
                            ? 'bg-neutral-800 text-neutral-100 hover:bg-neutral-700'
                            : 'bg-neutral-100 text-neutral-800 hover:bg-neutral-200'
                          : isDark
                          ? 'bg-neutral-950 text-neutral-600 cursor-not-allowed opacity-40'
                          : 'bg-neutral-100 text-neutral-400 cursor-not-allowed opacity-40'
                      }`}
                    >
                      {lvl}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 pt-3 border-t border-neutral-200 dark:border-neutral-800 flex justify-between items-center text-xs text-neutral-500">
                <span>最高通關: Lv.{highestLevel}</span>
                <button
                  onClick={() => {
                    if (confirm('確定要清除存檔並從第 1 關重新開始嗎？')) {
                      localStorage.removeItem('aa_current_level');
                      localStorage.removeItem('aa_highest_level');
                      setCurrentLevel(1);
                      setHighestLevel(1);
                      setShowLevelSelect(false);
                    }
                  }}
                  className="text-red-500 hover:underline"
                >
                  重置存檔
                </button>
              </div>
            </div>
          </div>
        )}

        {/* How to Play Modal */}
        {showHelp && (
          <div
            id="modal-help"
            className="absolute inset-0 z-30 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={(e) => {
              e.stopPropagation();
              setShowHelp(false);
            }}
          >
            <div
              className={`w-full max-w-[340px] rounded-xl p-5 shadow-2xl flex flex-col border ${
                isDark ? 'bg-neutral-900 border-neutral-800 text-white' : 'bg-white border-neutral-200 text-neutral-900'
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Play className="w-5 h-5 text-indigo-500" />
                  <h2 className="font-bold text-base">《aa》見縫插針 遊戲規則</h2>
                </div>
                <button
                  onClick={() => setShowHelp(false)}
                  className="p-1 rounded-full hover:bg-neutral-200/50 dark:hover:bg-neutral-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3 text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                <div className="flex items-start gap-2">
                  <ChevronRight className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                  <p>
                    <strong>點擊螢幕</strong> 或按 <strong>空白鍵</strong>，將下方的數字小球直直射向旋轉的中央圓盤。
                  </p>
                </div>
                <div className="flex items-start gap-2">
                  <ChevronRight className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                  <p>
                    <strong>切勿撞針</strong>：射出的針頭不能與圓盤上已有的任何針頭碰撞，否則遊戲失敗！
                  </p>
                </div>
                <div className="flex items-start gap-2">
                  <ChevronRight className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                  <p>
                    <strong>清空即過關</strong>：將下方排隊的所有針成功插滿圓盤即可通關並挑戰更難的下一關。
                  </p>
                </div>
                <div className="flex items-start gap-2">
                  <ChevronRight className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                  <p>
                    <strong>手感提示</strong>：隨關卡提升，自轉方向與速度會變換，抓準時機節奏是致勝關鍵。
                  </p>
                </div>
              </div>

              <button
                onClick={() => setShowHelp(false)}
                className="mt-5 w-full py-2 rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 font-semibold text-xs tracking-wider transition-opacity hover:opacity-90"
              >
                我知道了，開始遊玩
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Subtle bottom footer tips */}
      <footer className="mt-3 text-xs text-neutral-500 flex items-center gap-4">
        <span>鍵盤空白鍵 / 點擊任意處射針</span>
        <span>•</span>
        <span>經典極簡黑白手感</span>
      </footer>
    </div>
  );
};
