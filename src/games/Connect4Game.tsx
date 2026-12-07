import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Flag, Volume2, VolumeX, Trophy } from 'lucide-react';
import {
  CONNECT4_EMPTY_BOARD,
  getConnect4Cell,
  getDropRow,
  dropPiece,
  findWinningCells,
  chooseConnect4AiColumn,
} from '../services/connect4Engine';
import { ResignConfirmModal } from '../components/ResignConfirmModal';

interface Connect4GameProps {
  theme?: 'wood' | 'minimal';
  onChangeTheme?: (theme: 'wood' | 'minimal') => void;
  onFinishGame: (result: 'victory' | 'defeat' | 'draw', scoreDetail?: string, notes?: string) => void;
  onQuit: () => void;
}

export const Connect4Game: React.FC<Connect4GameProps> = ({
  theme = 'wood',
  onChangeTheme,
  onFinishGame,
  onQuit,
}) => {
  const [board, setBoard] = useState<string>(CONNECT4_EMPTY_BOARD);
  const [turn, setTurn] = useState<'w' | 'b'>('w'); // 'w' = joueur (blanc), 'b' = ordinateur (noir)
  const [moveCount, setMoveCount] = useState<number>(0);
  const [lastMoveCol, setLastMoveCol] = useState<number | null>(null);
  const [hoveredCol, setHoveredCol] = useState<number | null>(null);
  const [winningCells, setWinningCells] = useState<Array<[number, number]>>([]);
  const [isAiThinking, setIsAiThinking] = useState<boolean>(false);
  const [isGameOver, setIsGameOver] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [showResignModal, setShowResignModal] = useState<boolean>(false);

  const aiTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (aiTimeoutRef.current) clearTimeout(aiTimeoutRef.current);
      if (finishTimeoutRef.current) clearTimeout(finishTimeoutRef.current);
    };
  }, []);

  const playSound = useCallback(
    (type: 'drop' | 'gameover') => {
      if (!soundEnabled) return;
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);

        if (type === 'drop') {
          osc.frequency.setValueAtTime(340, ctx.currentTime);
          osc.frequency.exponentialRampToValueAtTime(210, ctx.currentTime + 0.09);
          gain.gain.setValueAtTime(0.16, ctx.currentTime);
          gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.09);
          osc.start();
          osc.stop(ctx.currentTime + 0.09);
        } else {
          osc.frequency.setValueAtTime(440, ctx.currentTime);
          osc.frequency.linearRampToValueAtTime(660, ctx.currentTime + 0.25);
          gain.gain.setValueAtTime(0.22, ctx.currentTime);
          gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.25);
          osc.start();
          osc.stop(ctx.currentTime + 0.25);
        }
      } catch (e) {}
    },
    [soundEnabled]
  );

  const triggerAiMove = useCallback(
    (currentBoard: string, currentMoveCount: number) => {
      setIsAiThinking(true);
      aiTimeoutRef.current = setTimeout(() => {
        const aiCol = chooseConnect4AiColumn(currentBoard);
        if (aiCol === null) {
          setIsAiThinking(false);
          setIsGameOver(true);
          onFinishGame('draw', 'Match nul', "Entraînement contre l'ordinateur");
          return;
        }

        const dropped = dropPiece(currentBoard, aiCol, '2');
        if (!dropped) {
          setIsAiThinking(false);
          return;
        }

        const nextBoard = dropped.nextBoard;
        const nextMoves = currentMoveCount + 1;
        setBoard(nextBoard);
        setMoveCount(nextMoves);
        setLastMoveCol(aiCol);
        playSound('drop');

        const win = findWinningCells(nextBoard, '2');
        if (win) {
          setWinningCells(win);
          setIsAiThinking(false);
          setIsGameOver(true);
          playSound('gameover');
          finishTimeoutRef.current = setTimeout(() => {
            onFinishGame('defeat', '4 pions alignés', "L'ordinateur a aligné 4 pions.");
          }, 750);
          return;
        }

        if (nextMoves >= 42) {
          setIsAiThinking(false);
          setIsGameOver(true);
          playSound('gameover');
          finishTimeoutRef.current = setTimeout(() => {
            onFinishGame('draw', 'Grille pleine', "Match nul contre l'ordinateur.");
          }, 750);
          return;
        }

        setTurn('w');
        setIsAiThinking(false);
      }, 550);
    },
    [onFinishGame, playSound]
  );

  const handleColumnClick = (col: number) => {
    if (isGameOver || isAiThinking || turn !== 'w') return;

    const dropped = dropPiece(board, col, '1');
    if (!dropped) return;

    const nextBoard = dropped.nextBoard;
    const nextMoves = moveCount + 1;
    setBoard(nextBoard);
    setMoveCount(nextMoves);
    setLastMoveCol(col);
    setHoveredCol(null);
    playSound('drop');

    const win = findWinningCells(nextBoard, '1');
    if (win) {
      setWinningCells(win);
      setIsGameOver(true);
      playSound('gameover');
      finishTimeoutRef.current = setTimeout(() => {
        onFinishGame('victory', '4 pions alignés', "Tu as aligné 4 pions contre l'ordinateur !");
      }, 750);
      return;
    }

    if (nextMoves >= 42) {
      setIsGameOver(true);
      playSound('gameover');
      finishTimeoutRef.current = setTimeout(() => {
        onFinishGame('draw', 'Grille pleine', "Match nul contre l'ordinateur.");
      }, 750);
      return;
    }

    setTurn('b');
    triggerAiMove(nextBoard, nextMoves);
  };

  const isWinningCell = (r: number, c: number) =>
    winningCells.some(([wr, wc]) => wr === r && wc === c);

  // Rangées affichées du haut (r = 5) vers le bas (r = 0)
  const displayRows = [5, 4, 3, 2, 1, 0];
  const displayCols = [0, 1, 2, 3, 4, 5, 6];

  const canPlay = !isGameOver && !isAiThinking && turn === 'w';
  const previewRow =
    canPlay && hoveredCol !== null ? getDropRow(board, hoveredCol) : null;

  return (
    <div className="w-full max-w-md mx-auto p-3 flex flex-col pb-20">
      {/* Top Banner: Opponent Bar */}
      <div className="bg-[#131b2e] border border-slate-700/80 rounded-xl p-2.5 mb-2.5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="relative">
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-cyan-600 to-blue-700 flex items-center justify-center text-white text-lg ring-2 ring-slate-600">
              🤖
            </div>
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 absolute bottom-0 right-0 ring-2 ring-[#131b2e]"></span>
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-display font-bold text-sm text-white">Ordinateur</span>
              <span className="text-[10px] bg-slate-800 text-amber-300 border border-amber-500/40 px-1.5 py-0.2 rounded font-mono">
                Noirs
              </span>
            </div>
            <div className="flex items-center gap-1 text-[11px] text-slate-400">
              <span>Mode Entraînement · 0 jeton</span>
              {isAiThinking && (
                <span className="text-cyan-400 animate-pulse font-medium">· Réfléchit...</span>
              )}
            </div>
          </div>
        </div>

        <span
          className={`text-[11px] font-display font-bold px-2.5 py-1 rounded-full border ${
            isGameOver
              ? 'bg-slate-900 text-slate-400 border-slate-800'
              : canPlay
              ? 'bg-cyan-950/70 text-cyan-300 border-cyan-500/40 animate-pulse'
              : 'bg-slate-900 text-amber-300 border-slate-700'
          }`}
        >
          {isGameOver ? 'Terminé' : canPlay ? 'À toi de jouer' : 'Au tour de Ordinateur'}
        </span>
      </div>

      {/* Column Indicators (Last Move / Hover) */}
      <div className="grid grid-cols-7 gap-1.5 px-2.5 mb-1">
        {displayCols.map((c) => {
          const isLast = lastMoveCol === c;
          const isHovered = canPlay && hoveredCol === c && getDropRow(board, c) !== null;
          return (
            <div key={c} className="h-3 flex items-center justify-center">
              {isHovered ? (
                <span className="w-2.5 h-2.5 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)] animate-bounce" />
              ) : isLast ? (
                <span className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,0.9)]" />
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Connect 4 Board */}
      <div
        className="w-full bg-gradient-to-b from-blue-700 to-blue-900 border-2 border-blue-500/50 rounded-2xl p-2.5 shadow-2xl mb-3 select-none"
        onMouseLeave={() => setHoveredCol(null)}
      >
        <div className="grid grid-cols-7 gap-1.5">
          {displayRows.map((r) =>
            displayCols.map((c) => {
              const cell = getConnect4Cell(board, r, c);
              const isColHovered = canPlay && hoveredCol === c;
              const isLastCol = lastMoveCol === c;
              const isPreview = previewRow === r && hoveredCol === c && cell === '0';
              const isWinner = isWinningCell(r, c);
              const colPlayable = canPlay && getDropRow(board, c) !== null;

              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  disabled={!colPlayable}
                  onMouseEnter={() => setHoveredCol(c)}
                  onFocus={() => setHoveredCol(c)}
                  onClick={() => handleColumnClick(c)}
                  aria-label={`Colonne ${c + 1}`}
                  className={`aspect-square rounded-full p-0.5 flex items-center justify-center transition-all ${
                    isColHovered
                      ? 'bg-blue-500/40 ring-2 ring-cyan-300/60'
                      : isLastCol
                      ? 'bg-cyan-400/15'
                      : ''
                  } ${colPlayable ? 'cursor-pointer active:scale-95' : 'cursor-default'}`}
                >
                  <div
                    className={`w-full h-full rounded-full transition-all duration-150 ${
                      cell === '1'
                        ? 'bg-gradient-to-br from-white via-slate-100 to-slate-300 border-2 border-cyan-200 shadow-[inset_0_2px_4px_rgba(255,255,255,0.9),0_2px_6px_rgba(0,0,0,0.5)]'
                        : cell === '2'
                        ? 'bg-gradient-to-br from-slate-800 via-slate-900 to-black border-2 border-amber-400 ring-2 ring-inset ring-amber-500/40 shadow-[0_2px_6px_rgba(0,0,0,0.7)]'
                        : isPreview
                        ? 'bg-white/25 border border-white/50'
                        : 'bg-[#070b14] border border-blue-950/90 shadow-inner'
                    } ${
                      isWinner
                        ? 'ring-4 ring-emerald-400 scale-105 animate-pulse shadow-[0_0_16px_rgba(52,211,153,0.9)]'
                        : ''
                    }`}
                  />
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Bottom Banner: Player Bar */}
      <div className="bg-[#131b2e] border border-slate-700/80 rounded-xl p-2.5 mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-cyan-500 to-blue-600 flex items-center justify-center font-display font-bold text-white ring-2 ring-cyan-400/60">
            VOUS
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-display font-bold text-sm text-white">Puissance 4</span>
              <span className="text-[10px] bg-cyan-950 text-cyan-300 border border-cyan-800 px-1.5 py-0.2 rounded font-mono">
                Blancs
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Mode Entraînement · 0 jeton
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-xs text-slate-300 font-mono bg-slate-900/80 px-2.5 py-1 rounded-lg border border-slate-800">
          <Trophy className="w-3.5 h-3.5 text-cyan-400" />
          <span>{moveCount}/42</span>
        </div>
      </div>

      {/* Action Controls: Sound, Theme, Resign */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => setSoundEnabled((v) => !v)}
          className="py-2 px-3 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800/80 hover:bg-slate-700 border border-slate-700 flex items-center justify-center gap-1.5 transition"
        >
          {soundEnabled ? (
            <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
          ) : (
            <VolumeX className="w-3.5 h-3.5 text-slate-500" />
          )}
          <span>{soundEnabled ? 'Sons On' : 'Muet'}</span>
        </button>

        {onChangeTheme && (
          <button
            type="button"
            onClick={() => onChangeTheme(theme === 'minimal' ? 'wood' : 'minimal')}
            className="py-2 px-3 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800/80 hover:bg-slate-700 border border-slate-700 flex items-center justify-center gap-1.5 transition"
          >
            <span>🎨</span>
            <span>{theme === 'minimal' ? 'Minimal' : 'Bois'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setShowResignModal(true)}
          className="py-2 px-3 rounded-xl text-xs font-semibold text-red-300 bg-red-950/40 hover:bg-red-900/50 border border-red-800/60 flex items-center justify-center gap-1.5 transition"
        >
          <Flag className="w-3.5 h-3.5 text-red-400" />
          <span>Abandonner</span>
        </button>
      </div>

      <ResignConfirmModal
        isOpen={showResignModal}
        message="Êtes-vous sûr d'abandonner cette partie de Puissance 4 ? Votre mise sera perdue."
        onContinuePlaying={() => setShowResignModal(false)}
        onConfirmResign={() => {
          setShowResignModal(false);
          onQuit();
        }}
      />
    </div>
  );
};
