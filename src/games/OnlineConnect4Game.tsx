import React, { useState, useEffect, useCallback, useRef } from 'react';
import { doc, getDoc, setDoc, updateDoc, onSnapshot, serverTimestamp, deleteField } from 'firebase/firestore';
import { db } from '../firebase';
import { ChallengeInvite } from '../types';
import { AlertOctagon, LogOut, Loader2, Check, Flag, Clock, Volume2, VolumeX } from 'lucide-react';
import { ResignConfirmModal } from '../components/ResignConfirmModal';
import {
  CONNECT4_EMPTY_BOARD,
  getConnect4Cell,
  getDropRow,
  dropPiece,
  findWinningCells,
} from '../services/connect4Engine';

interface OnlineConnect4GameProps {
  invite: ChallengeInvite;
  currentUserId: string;
  currentUserPseudo: string;
  theme?: 'wood' | 'minimal';
  onChangeTheme?: (theme: 'wood' | 'minimal') => void;
  onQuitToLobby: () => void;
}

function getTimestampMs(ts: any): number | null {
  if (!ts) return null;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  if (ts instanceof Date) return ts.getTime();
  return null;
}

export const OnlineConnect4Game: React.FC<OnlineConnect4GameProps> = ({
  invite,
  currentUserId,
  currentUserPseudo,
  theme = 'wood',
  onChangeTheme,
  onQuitToLobby,
}) => {
  const [board, setBoard] = useState<string>(CONNECT4_EMPTY_BOARD);
  const [isReady, setIsReady] = useState<boolean>(false);
  const [loadingText, setLoadingText] = useState<string>('Préparation de la partie...');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isWritingMove, setIsWritingMove] = useState<boolean>(false);

  const [hoveredCol, setHoveredCol] = useState<number | null>(null);
  const [lastMoveCol, setLastMoveCol] = useState<number | null>(null);
  const [winningCells, setWinningCells] = useState<Array<[number, number]>>([]);

  const [gameStatus, setGameStatus] = useState<string>('active');
  const [gameResult, setGameResult] = useState<string | null>(null);
  const [endReason, setEndReason] = useState<string | null>(null);
  const [turn, setTurn] = useState<'w' | 'b'>('w');
  const [moveCount, setMoveCount] = useState<number>(0);

  const [lastMoveAtMs, setLastMoveAtMs] = useState<number | null>(null);
  const [remainingSec, setRemainingSec] = useState<number>(120);
  const [isClaimingTimeout, setIsClaimingTimeout] = useState<boolean>(false);

  const [showResignConfirm, setShowResignConfirm] = useState<boolean>(false);
  const [isResigning, setIsResigning] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);

  const wroteActiveMatchRef = useRef<boolean>(false);
  const clearedActiveMatchRef = useRef<boolean>(false);
  const prevStatusRef = useRef<string>('active');

  const [whitePseudo, setWhitePseudo] = useState<string>(
    (invite.toPseudo || 'Joueur Blanc').substring(0, 20)
  );
  const [blackPseudo, setBlackPseudo] = useState<string>(
    (invite.fromPseudo || 'Joueur Noir').substring(0, 20)
  );

  const isWhite = currentUserId === invite.toUid;
  const playerColor: 'w' | 'b' = isWhite ? 'w' : 'b';
  const opponentPseudo = isWhite ? blackPseudo : whitePseudo;

  const markActiveMatch = useCallback(() => {
    if (wroteActiveMatchRef.current || clearedActiveMatchRef.current) return;
    wroteActiveMatchRef.current = true;
    updateDoc(doc(db, 'users', currentUserId), {
      activeMatchId: invite.id,
    }).catch((err) => {
      console.error('Erreur sauvegarde partie en cours:', err);
      wroteActiveMatchRef.current = false;
    });
  }, [currentUserId, invite.id]);

  const clearActiveMatch = useCallback(() => {
    if (clearedActiveMatchRef.current) return;
    clearedActiveMatchRef.current = true;
    updateDoc(doc(db, 'users', currentUserId), {
      activeMatchId: deleteField(),
    }).catch((err) => {
      console.error('Erreur nettoyage partie en cours:', err);
      clearedActiveMatchRef.current = false;
    });
  }, [currentUserId]);

  const playSound = useCallback((type: 'drop' | 'gameover') => {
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
        gain.gain.setValueAtTime(0.15, ctx.currentTime);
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
  }, [soundEnabled]);

  const applyMatchData = useCallback(
    (data: any) => {
      if (data.whitePseudo) setWhitePseudo(data.whitePseudo);
      if (data.blackPseudo) setBlackPseudo(data.blackPseudo);

      const nextBoard =
        typeof data.board === 'string' && data.board.length === 42
          ? data.board
          : CONNECT4_EMPTY_BOARD;
      setBoard(nextBoard);

      if (data.turn === 'w' || data.turn === 'b') {
        setTurn(data.turn);
      }
      if (typeof data.moveCount === 'number') {
        setMoveCount(data.moveCount);
      }

      if (data.lastMove !== undefined && data.lastMove !== null && data.lastMove !== '') {
        const parsedCol = Number(data.lastMove);
        if (!Number.isNaN(parsedCol) && parsedCol >= 0 && parsedCol <= 6) {
          setLastMoveCol(parsedCol);
        }
      }

      if (data.status) {
        if (data.status === 'finished' && prevStatusRef.current !== 'finished') {
          playSound('gameover');
        }
        prevStatusRef.current = data.status;
        setGameStatus(data.status);
      }

      if (data.result !== undefined) {
        setGameResult(data.result);
      } else if (data.status === 'active') {
        setGameResult(null);
      }

      setEndReason(data.endReason || null);

      const lmMs = getTimestampMs(data.lastMoveAt);
      setLastMoveAtMs(lmMs);

      if (data.status === 'finished') {
        const win1 = findWinningCells(nextBoard, '1');
        const win2 = findWinningCells(nextBoard, '2');
        setWinningCells(win1 || win2 || []);
        setShowResignConfirm(false);
        clearActiveMatch();
      } else if (data.status === 'active') {
        setWinningCells([]);
        markActiveMatch();
      }
    },
    [clearActiveMatch, markActiveMatch, playSound]
  );

  useEffect(() => {
    let isMounted = true;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    const matchRef = doc(db, 'matches', invite.id);

    const buildInitialData = () => ({
      challengeId: invite.id,
      game: 'connect4',
      whiteUid: invite.toUid,
      blackUid: invite.fromUid,
      whitePseudo: (invite.toPseudo || 'Joueur Blanc').substring(0, 20),
      blackPseudo: (invite.fromPseudo || 'Joueur Noir').substring(0, 20),
      stake: Number(invite.stake) || 1000,
      board: CONNECT4_EMPTY_BOARD,
      turn: 'w',
      moveCount: 0,
      status: 'active',
      createdAt: serverTimestamp(),
      lastMoveAt: serverTimestamp(),
    });

    getDoc(matchRef)
      .then((snap) => {
        if (!isMounted) return;
        if (snap.exists()) {
          applyMatchData(snap.data());
          setIsReady(true);
        } else {
          setLoadingText('Création de la partie...');
          setDoc(matchRef, buildInitialData())
            .then(() => {
              if (!isMounted) return;
              setIsReady(true);
            })
            .catch((err) => {
              console.error('Erreur création match connect4:', err);
              if (!isMounted) return;
              getDoc(matchRef).then((retrySnap) => {
                if (retrySnap.exists()) {
                  applyMatchData(retrySnap.data());
                  setIsReady(true);
                } else {
                  setErrorMessage("Impossible d'initialiser la partie.");
                  setIsReady(true);
                }
              });
            });
        }
      })
      .catch((err) => {
        console.error('Erreur getDoc match connect4:', err);
        if (!isMounted) return;
        fallbackTimer = setTimeout(() => {
          if (isMounted) setIsReady(true);
        }, 1500);
      });

    const unsubscribe = onSnapshot(
      matchRef,
      (docSnap) => {
        if (!isMounted) return;
        if (docSnap.exists()) {
          applyMatchData(docSnap.data());
        }
      },
      (err) => {
        console.error('Erreur snapshot match connect4:', err);
      }
    );

    return () => {
      isMounted = false;
      unsubscribe();
      if (fallbackTimer) clearTimeout(fallbackTimer);
    };
  }, [invite.id, invite.toUid, invite.fromUid, invite.toPseudo, invite.fromPseudo, invite.stake, applyMatchData]);

  // Turn timeout check (120s)
  useEffect(() => {
    if (gameStatus !== 'active' || !lastMoveAtMs) return;

    const interval = setInterval(() => {
      const elapsedSec = Math.floor((Date.now() - lastMoveAtMs) / 1000);
      const left = Math.max(0, 120 - elapsedSec);
      setRemainingSec(left);
    }, 1000);

    return () => clearInterval(interval);
  }, [gameStatus, lastMoveAtMs]);

  const handleColumnClick = async (col: number) => {
    if (gameStatus !== 'active' || isWritingMove || turn !== playerColor) return;

    const dropped = dropPiece(board, col, playerColor === 'w' ? '1' : '2');
    if (!dropped) return;

    const nextBoard = dropped.nextBoard;
    const nextMoves = moveCount + 1;
    const nextTurn = turn === 'w' ? 'b' : 'w';

    const win = findWinningCells(nextBoard, playerColor === 'w' ? '1' : '2');
    const isDraw = nextMoves >= 42 && !win;

    const newStatus = win || isDraw ? 'finished' : 'active';
    const newResult = win ? (playerColor === 'w' ? 'white' : 'black') : isDraw ? 'draw' : null;
    const newEndReason = win ? 'win' : isDraw ? 'draw' : null;

    setIsWritingMove(true);
    setErrorMessage('');

    try {
      const matchRef = doc(db, 'matches', invite.id);
      await updateDoc(matchRef, {
        board: nextBoard,
        turn: nextTurn,
        moveCount: nextMoves,
        lastMove: col,
        lastMoveAt: serverTimestamp(),
        status: newStatus,
        ...(newResult ? { result: newResult } : {}),
        ...(newEndReason ? { endReason: newEndReason } : {}),
      });
      playSound('drop');
    } catch (err: any) {
      console.error('Erreur écriture coup connect4:', err);
      setErrorMessage("Impossible d'envoyer le coup. Vérifie ta connexion.");
    } finally {
      setIsWritingMove(false);
    }
  };

  const handleConfirmResign = async () => {
    if (isResigning || gameStatus !== 'finished') {
      const winnerColor = playerColor === 'w' ? 'black' : 'white';
      setIsResigning(true);
      setErrorMessage('');
      try {
        const matchRef = doc(db, 'matches', invite.id);
        await updateDoc(matchRef, {
          status: 'finished',
          endReason: 'resign',
          result: winnerColor,
        });
        setShowResignConfirm(false);
      } catch (err: any) {
        console.error("Erreur d'abandon connect4:", err);
        setErrorMessage("Impossible d'envoyer l'abandon.");
      } finally {
        setIsResigning(false);
      }
    }
  };

  const handleClaimTimeout = async () => {
    if (isClaimingTimeout || turn === playerColor || gameStatus !== 'finished') return;
    setIsClaimingTimeout(true);
    try {
      const matchRef = doc(db, 'matches', invite.id);
      await updateDoc(matchRef, {
        status: 'finished',
        endReason: 'timeout',
        result: playerColor === 'w' ? 'white' : 'black',
      });
    } catch (err: any) {
      console.error('Erreur réclamation timeout:', err);
    } finally {
      setIsClaimingTimeout(false);
    }
  };

  const handleQuitGame = async () => {
    try {
      await updateDoc(doc(db, 'users', currentUserId), {
        activeMatchId: deleteField(),
      }).catch(() => {});
    } catch (e) {}
    onQuitToLobby();
  };

  const isWinningCell = (r: number, c: number) =>
    winningCells.some(([wr, wc]) => wr === r && wc === c);

  const displayRows = [5, 4, 3, 2, 1, 0];
  const displayCols = [0, 1, 2, 3, 4, 5, 6];

  const canPlay = gameStatus === 'active' && !isWritingMove && turn === playerColor;
  const previewRow =
    canPlay && hoveredCol !== null ? getDropRow(board, hoveredCol) : null;

  if (!isReady) {
    return (
      <div className="min-h-screen bg-[#090d16] flex flex-col items-center justify-center p-4 text-slate-100">
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center shadow-lg shadow-cyan-500/30 mb-3 animate-pulse">
          <Loader2 className="w-7 h-7 text-white animate-spin" />
        </div>
        <p className="font-display font-bold text-sm text-cyan-400">
          {loadingText}
        </p>
      </div>
    );
  }

  const winnerPseudo =
    gameResult === 'white'
      ? whitePseudo
      : gameResult === 'black'
      ? blackPseudo
      : null;

  return (
    <div className="w-full max-w-md mx-auto p-3.5 flex flex-col pb-24">
      {/* Top Banner: Opponent Bar */}
      <div className="bg-[#131b2e] border border-slate-700/80 rounded-xl p-3 mb-3 flex items-center justify-between shadow-md">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-slate-700 to-slate-800 flex items-center justify-center font-display font-bold text-white ring-2 ring-slate-600">
            {opponentPseudo.charAt(0).toUpperCase()}
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-display font-bold base text-white">{opponentPseudo}</span>
              <span className="text-[10px] bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded font-mono">
                {isWhite ? 'Noirs' : 'Blancs'}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              {turn !== playerColor && gameStatus !== 'finished' ? (
                <span className="text-cyan-400 font-semibold">Au tour de {opponentPseudo}</span>
              ) : (
                <span>En attente</span>
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Error message banner if write failed */}
      {errorMessage && (
        <div className="mb-2.5 p-2.5 rounded-xl bg-red-950/70 border border-red-500/50 text-xs text-red-300 text-center font-medium">
          {errorMessage}
        </div>
      )}

      {/* Turn indicator banner */}
      <div className="mb-2 flex items-center justify-between px-1 text-xs">
        <span className="text-slate-400">
          Puissance 4 · Duel en ligne
        </span>
        <span
          className={`font-display font-bold px-2.5 py-0.5 rounded-full ${
            turn === playerColor && gameStatus !== 'finished'
              ? 'bg-cyan-950 text-cyan-400 border border-cyan-500/40 animate-pulse'
              : 'bg-slate-900 text-slate-400 border border-slate-800'
          }`}
        >
          {gameStatus === 'finished'
            ? 'Partie terminée'
            : isWritingMove
            ? 'Envoi du coup...'
            : turn === playerColor
            ? 'À toi de jouer'
            : `Au tour de ${opponentPseudo}`}
        </span>
      </div>

      {/* Column Indicators (Last Played Column / Hover Preview) */}
      <div className="grid grid-cols-7 gap-1.5 px-2.5 mb-1">
        {displayCols.map((c) => {
          const isLast = lastMoveCol === c;
          const isHovered = canPlay && hoveredCol === c && getDropRow(board, c) !== null;
          return (
            <div key={c} className="h-3 flex items-center justify-center">
              {isHovered ? (
                <span
                  className={`w-2.5 h-2.5 rounded-full animate-bounce ${
                    isWhite
                      ? 'bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]'
                      : 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]'
                  }`}
                />
              ) : isLast ? (
                <span className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,0.9)]" />
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Connect 4 Board */}
      <div
        className={`w-full rounded-2xl p-2.5 shadow-2xl mb-3 relative select-none border-2 transition-colors ${
          theme === 'minimal'
            ? 'bg-[#0b0f19] border-slate-600'
            : 'bg-gradient-to-b from-blue-700 to-blue-900 border-blue-500/50'
        } ${isWritingMove ? 'opacity-80 pointer-events-none' : ''}`}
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
                  onClick={() => handleColumnClick(c)}
                  onMouseEnter={() => setHoveredCol(c)}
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
                        ? theme === 'minimal'
                          ? 'bg-white border-2 border-black shadow-md'
                          : 'bg-gradient-to-br from-white via-slate-100 to-slate-300 border-2 border-cyan-200 shadow-[inset_0_2px_4px_rgba(255,255,255,0.9),0_2px_6px_rgba(0,0,0,0.5)]'
                        : cell === '2'
                        ? theme === 'minimal'
                          ? 'bg-[#0f172a] border-2 border-white shadow-md'
                          : 'bg-gradient-to-br from-slate-800 via-slate-900 to-black border-2 border-amber-400 ring-2 ring-inset ring-amber-500/40 shadow-[0_2px_6px_rgba(0,0,0,0.7)]'
                        : isPreview
                        ? isWhite
                          ? 'bg-white/25 border border-white/50'
                          : 'bg-amber-400/25 border border-amber-400/50'
                        : theme === 'minimal'
                        ? 'bg-[#1e293b] border border-slate-700 shadow-inner'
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

      {/* Countdown timer & Claim timeout button */}
      {lastMoveAtMs && gameStatus === 'active' && (
        <div className="mb-3 px-1">
          <div className="bg-[#131b2e] border border-slate-700/80 rounded-xl p-2.5 flex items-center justify-between text-xs">
            <span className="text-slate-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-cyan-400" />
              <span>Temps restant :</span>
            </span>
            <span className="font-mono font-bold text-cyan-300 text-sm">
              {Math.floor(remainingSec / 60)}:{String(remainingSec % 60).padStart(2, '0')}
            </span>
          </div>

          {turn !== playerColor && remainingSec === 0 && (
            <button
              type="button"
              disabled={isClaimingTimeout}
              onClick={handleClaimTimeout}
              className="mt-2 w-full py-2.5 rounded-xl font-display font-bold text-xs uppercase tracking-wider bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-lg shadow-emerald-500/20 transition disabled:opacity-50"
            >
              {isClaimingTimeout ? 'Réclamation...' : 'Réclamer la victoire'}
            </button>
          )}
        </div>
      )}

      {/* Bottom Banner: Player Bar */}
      <div className="bg-[#131b2e] border border-slate-700/80 rounded-xl p-3 mb-3 flex items-center justify-between shadow-md">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-tr from-cyan-500 to-blue-600 flex items-center justify-center font-display font-bold text-white ring-2 ring-cyan-400/60 shrink-0">
            {currentUserPseudo.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-display font-bold text-base text-white truncate">
                {currentUserPseudo} (Vous)
              </span>
              <span className="text-[10px] bg-cyan-950 text-cyan-300 border border-cyan-800 px-1.5 py-0.5 rounded font-mono shrink-0">
                {isWhite ? 'Blancs' : 'Noirs'}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Mise : <strong className="text-white">{invite.stake} jetons</strong>
            </p>
          </div>
        </div>

        {turn === playerColor && gameStatus !== 'finished' && (
          <span className="flex items-center gap-1 text-xs font-bold text-emerald-400 bg-emerald-950/60 border border-emerald-500/40 px-2.5 py-1 rounded-lg shrink-0">
            <Check className="w-3.5 h-3.5" />
            <span>À toi</span>
          </span>
        )}
      </div>

      {/* Action Controls: Sound, Theme, Abandonner, Quitter */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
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

        {gameStatus !== 'finished' && (
          <button
            type="button"
            onClick={() => setShowResignConfirm(true)}
            className="py-2 px-3 rounded-xl text-xs font-semibold text-red-300 bg-red-950/40 hover:bg-red-900/50 border border-red-800/60 flex items-center justify-center gap-1.5 transition"
          >
            <Flag className="w-3.5 h-3.5 text-red-400" />
            <span>Abandonner</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleQuitGame}
          className="py-2 px-3 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center gap-1.5 transition"
        >
          <LogOut className="w-3.5 h-3.5 text-slate-400" />
          <span>Quitter</span>
        </button>
      </div>

      {/* Resign Confirmation Modal */}
      <ResignConfirmModal
        isOpen={showResignConfirm}
        isSubmitting={isResigning}
        message="Êtes-vous sûr d'abandonner cette partie de Puissance 4 ? Votre mise sera perdue."
        onConfirmResign={handleConfirmResign}
        onContinuePlaying={() => {
          if (!isResigning) setShowResignConfirm(false);
        }}
      />

      {/* Game Over Modal Popup */}
      {gameStatus === 'finished' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-sm bg-[#0d1322] border border-cyan-500/40 rounded-2xl p-5 shadow-2xl text-center">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-cyan-500/20 to-blue-600/20 border border-cyan-400/40 flex items-center justify-center mx-auto mb-3">
              <AlertOctagon className="w-7 h-7 text-cyan-400" />
            </div>

            <h3 className="font-display font-bold text-xl text-white mb-2">
              FIN DE LA PARTIE
            </h3>

            <p className="text-sm text-slate-200 mb-5 leading-relaxed">
              {endReason === 'left'
                ? gameResult === (isWhite ? 'white' : 'black')
                  ? `${opponentPseudo} n'est pas revenu à temps. Tu gagnes !`
                  : `Tu n'es pas revenu à temps. ${opponentPseudo} gagne.`
                : endReason === 'timeout'
                ? gameResult === (isWhite ? 'white' : 'black')
                  ? `${opponentPseudo} n'a pas joué à temps. Tu gagnes !`
                  : `Tu n'as pas joué à temps. ${opponentPseudo} gagne.`
                : endReason === 'resign'
                ? gameResult === (isWhite ? 'white' : 'black')
                  ? `${opponentPseudo} a abandonné, tu gagnes !`
                  : `Tu as abandonné, ${opponentPseudo} gagne`
                : gameResult === 'draw'
                ? 'Match nul !'
                : winnerPseudo
                ? `${winnerPseudo} gagne !`
                : 'La partie est terminée.'}
            </p>

            <button
              type="button"
              onClick={() => {
                clearActiveMatch();
                onQuitToLobby();
              }}
              className="w-full py-3 rounded-xl font-display font-bold text-xs uppercase tracking-wider bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white shadow-lg shadow-cyan-500/25 transition"
            >
              Retour au lobby
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
