import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Flag, Volume2, VolumeX, Trophy, AlertOctagon } from 'lucide-react';
import {
  getCheckersStartingBoard,
  getLegalMoves,
  executeMove,
  chooseCheckersAiMove,
  CheckersMove,
  CheckersColor,
} from '../services/checkersEngine';
import { ResignConfirmModal } from '../components/ResignConfirmModal';

interface CheckersGameProps {
  variant?: 8 | 10;
  theme?: 'wood' | 'minimal';
  onChangeTheme?: (theme: 'wood' | 'minimal') => void;
  onFinishGame: (result: 'victory' | 'defeat' | 'draw', scoreDetail?: string, notes?: string) => void;
  onQuit: () => void;
}

export const CheckersGame: React.FC<CheckersGameProps> = ({
  variant = 8,
  theme = 'wood',
  onChangeTheme,
  onFinishGame,
  onQuit,
}) => {
  const [board, setBoard] = useState<string>(() => getCheckersStartingBoard(variant));
  const [turn, setTurn] = useState<CheckersColor>('w'); // 'w' = player (white), 'b' = AI (black)
  const [selectedSquare, setSelectedSquare] = useState<number | null>(null);
  const [legalMoves, setLegalMoves] = useState<CheckersMove[]>([]);
  const [moveCount, setMoveCount] = useState<number>(0);
  const [lastMove, setLastMove] = useState<{ from: number; to: number } | null>(null);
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
    (type: 'move' | 'capture' | 'gameover') => {
      if (!soundEnabled) return;
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);

        if (type === 'move') {
          osc.frequency.setValueAtTime(320, ctx.currentTime);
          osc.frequency.exponentialRampToValueAtTime(420, ctx.currentTime + 0.08);
          gain.gain.setValueAtTime(0.15, ctx.currentTime);
          gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.08);
          osc.start();
          osc.stop(ctx.currentTime + 0.08);
        } else if (type === 'capture') {
          osc.frequency.setValueAtTime(220, ctx.currentTime);
          osc.frequency.exponentialRampToValueAtTime(120, ctx.currentTime + 0.12);
          gain.gain.setValueAtTime(0.22, ctx.currentTime);
          gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.12);
          osc.start();
          osc.stop(ctx.currentTime + 0.12);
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

  const currentLegalMoves = getLegalMoves(board, variant, turn);

  // Check game over conditions
  useEffect(() => {
    if (isGameOver) return;
    const moves = getLegalMoves(board, variant, turn);
    if (moves.length === 0) {
      setIsGameOver(true);
      playSound('gameover');
      const winner = turn === 'w' ? 'Ordinateur (Noir)' : 'Vous (Blanc)';
      const resultType = turn === 'w' ? 'defeat' : 'victory';
      finishTimeoutRef.current = setTimeout(() => {
        onFinishGame(resultType, 'Fin de partie', `${winner} gagne par blocage !`);
      }, 750);
    }
  }, [board, turn, variant, isGameOver, playSound, onFinishGame]);

  // AI Turn
  useEffect(() => {
    if (turn === 'b' && !isGameOver) {
      setIsAiThinking(true);
      aiTimeoutRef.current = setTimeout(() => {
        const aiMove = chooseCheckersAiMove(board, variant, 'b');
        setIsAiThinking(false);
        if (!aiMove) {
          setIsGameOver(true);
          playSound('gameover');
          finishTimeoutRef.current = setTimeout(() => {
            onFinishGame('victory', 'Victoire', "Vous gagnez ! L'ordinateur n'a plus de coups possibles.");
          }, 750);
          return;
        }

        const { nextBoard } = executeMove(board, variant, aiMove);
        setBoard(nextBoard);
        setLastMove({ from: aiMove.from, to: aiMove.to });
        setMoveCount((m) => m + 1);
        setTurn('w');
        playSound(aiMove.isJump ? 'capture' : 'move');
      }, 600);
    }
  }, [board, turn, variant, isGameOver, playSound, onFinishGame]);

  const handleSquareClick = (index: number) => {
    if (isGameOver || isAiThinking || turn !== 'w') return;

    const piece = board.charAt(index);
    // If clicking own piece (1 or 3)
    if (piece === '1' || piece === '3') {
      setSelectedSquare(index);
      const pieceMoves = currentLegalMoves.filter((m) => m.from === index);
      setLegalMoves(pieceMoves);
      return;
    }

    // If a square is selected and clicking a destination
    if (selectedSquare !== null) {
      const matchingMove = legalMoves.find((m) => m.to === index);
      if (matchingMove) {
        const { nextBoard } = executeMove(board, variant, matchingMove);
        setBoard(nextBoard);
        setLastMove({ from: matchingMove.from, to: matchingMove.to });
        setMoveCount((m) => m + 1);
        setTurn('b');
        setSelectedSquare(null);
        setLegalMoves([]);
        playSound(matchingMove.isJump ? 'capture' : 'move');
      } else {
        setSelectedSquare(null);
        setLegalMoves([]);
      }
    }
  };

  const rows = Array.from({ length: variant }, (_, i) => i);
  const cols = Array.from({ length: variant }, (_, i) => i);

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
                Noirs ({variant}×{variant})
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
              : turn === 'w'
              ? 'bg-cyan-950/70 text-cyan-300 border-cyan-500/40 animate-pulse'
              : 'bg-slate-900 text-amber-300 border-slate-700'
          }`}
        >
          {isGameOver ? 'Terminé' : turn === 'w' ? 'À toi de jouer' : "Au tour de l'ordinateur"}
        </span>
      </div>

      {/* Checkers Board */}
      <div
        className={`w-full aspect-square rounded-2xl p-2 shadow-2xl mb-3 relative select-none border-2 ${
          theme === 'minimal'
            ? 'bg-[#0b0f19] border-slate-600'
            : 'bg-[#3d2314] border-[#5c351f]'
        }`}
      >
        <div
          className="grid w-full h-full rounded-xl overflow-hidden border border-slate-800"
          style={{
            gridTemplateColumns: `repeat(${variant}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${variant}, minmax(0, 1fr))`,
          }}
        >
          {rows.map((r) =>
            cols.map((c) => {
              const idx = r * variant + c;
              const isDark = (r + c) % 2 === 1;
              const piece = board.charAt(idx);
              const isSelected = selectedSquare === idx;
              const isDestination = legalMoves.some((m) => m.to === idx);
              const isLast = lastMove?.from === idx || lastMove?.to === idx;

              let squareBg = '';
              if (!isDark) {
                squareBg = theme === 'minimal' ? 'bg-[#f8fafc]' : 'bg-[#f0d9b5]';
              } else {
                squareBg = theme === 'minimal' ? 'bg-[#1e293b]' : 'bg-[#8b5a2b]';
              }

              return (
                <div
                  key={idx}
                  onClick={() => handleSquareClick(idx)}
                  className={`relative flex items-center justify-center cursor-pointer transition-colors ${squareBg} ${
                    isLast ? 'ring-2 ring-inset ring-cyan-400/60' : ''
                  } ${isSelected ? 'bg-cyan-600/70 ring-2 ring-cyan-300' : ''}`}
                >
                  {isDestination && (
                    <div className="absolute z-10 w-3 h-3 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)] animate-pulse pointer-events-none" />
                  )}

                  {piece !== '0' && (
                    <div
                      className={`w-[80%] h-[80%] rounded-full flex items-center justify-center shadow-lg transition-transform hover:scale-105 ${
                        piece === '1'
                          ? theme === 'minimal'
                            ? 'bg-white border-2 border-black text-black font-bold text-xs'
                            : 'bg-gradient-to-br from-white via-slate-100 to-slate-300 border-2 border-cyan-200 text-slate-800'
                          : piece === '2'
                          ? theme === 'minimal'
                            ? 'bg-[#0f172a] border-2 border-white text-white font-bold text-xs'
                            : 'bg-gradient-to-br from-slate-800 via-slate-900 to-black border-2 border-amber-400 text-amber-300'
                          : piece === '3'
                          ? 'bg-white border-4 border-amber-500 text-amber-600 font-black text-xs shadow-[0_0_10px_rgba(245,158,11,0.8)]'
                          : 'bg-[#0f172a] border-4 border-amber-400 text-amber-300 font-black text-xs shadow-[0_0_10px_rgba(245,158,11,0.8)]'
                      }`}
                    >
                      {(piece === '3' || piece === '4') && '👑'}
                    </div>
                  )}
                </div>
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
              <span className="font-display font-bold text-sm text-white">Dames ({variant}×{variant})</span>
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
          <span>{moveCount} coups</span>
        </div>
      </div>

      {/* Action Controls: Sound, Theme, Abandonner */}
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
        message="Êtes-vous sûr d'abandonner cette partie de Dames ? Votre mise sera perdue."
        onContinuePlaying={() => setShowResignModal(false)}
        onConfirmResign={() => {
          setShowResignModal(false);
          onFinishGame('defeat', 'Abandon', 'Partie concédée par le joueur.');
        }}
      />
    </div>
  );
};
