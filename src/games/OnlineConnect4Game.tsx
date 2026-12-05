import React, { useState, useEffect, useCallback, useRef } from 'react';
import { doc, getDoc, setDoc, updateDoc, onSnapshot, serverTimestamp, deleteField } from 'firebase/firestore';
import { db } from '../firebase';
import { ChallengeInvite } from '../types';
import { AlertOctagon, LogOut, Loader2, Check, Flag, Clock } from 'lucide-react';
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

  const wroteActiveMatchRef = useRef<boolean>(false);
  const clearedActiveMatchRef = useRef<boolean>(false);
  const prevStatusRef = useRef<string>('active');

  // Pour Puissance 4 : l'invité (toUid) est blanc et commence, celui qui défie (fromUid) est noir.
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
  }, []);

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

  // 1. Creation / Initialization + single-document onSnapshot listener on matches/{id}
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
      lastMoveAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    });

    const unsubscribe = onSnapshot(
      matchRef,
      (docSnap) => {
        if (!isMounted) return;
        if (docSnap.exists()) {
          if (fallbackTimer) {
            clearTimeout(fallbackTimer);
            fallbackTimer = null;
          }
          applyMatchData(docSnap.data());
          setIsReady(true);
        }
      },
      (error) => {
        console.error('Erreur écoute partie en ligne:', error);
      }
    );

    async function initMatch() {
      try {
        await updateDoc(matchRef, {
          leftAt: deleteField(),
          leftBy: deleteField(),
        }).catch(() => {});

        const docSnap = await getDoc(matchRef);
        if (!isMounted) return;

        if (docSnap.exists()) {
          applyMatchData(docSnap.data());
          setIsReady(true);
          return;
        }

        if (isWhite) {
          // L'invité (blanc) crée immédiatement la partie
          await setDoc(matchRef, buildInitialData());
          markActiveMatch();
          if (isMounted) setIsReady(true);
        } else {
          // L'autre joueur attend au max 5 secondes que l'invité crée le document, sinon crée en secours
          setLoadingText('Préparation de la partie...');
          fallbackTimer = setTimeout(async () => {
            if (!isMounted) return;
            try {
              const checkSnap = await getDoc(matchRef);
              if (!checkSnap.exists()) {
                await setDoc(matchRef, buildInitialData());
                markActiveMatch();
              } else {
                applyMatchData(checkSnap.data());
              }
              if (isMounted) setIsReady(true);
            } catch (err) {
              if (isMounted) setIsReady(true);
            }
          }, 5000);
        }
      } catch (err) {
        console.error('Erreur initialisation partie en ligne:', err);
        if (isMounted) setIsReady(true);
      }
    }

    initMatch();

    return () => {
      isMounted = false;
      unsubscribe();
      if (fallbackTimer) clearTimeout(fallbackTimer);
    };
  }, [
    invite.id,
    invite.fromUid,
    invite.toUid,
    invite.fromPseudo,
    invite.toPseudo,
    invite.stake,
    isWhite,
    applyMatchData,
    markActiveMatch,
  ]);

  // Countdown timer effect
  useEffect(() => {
    if (gameStatus !== 'active' || !lastMoveAtMs) return;

    const updateRemaining = () => {
      const elapsedMs = Date.now() - lastMoveAtMs;
      const leftSec = Math.max(0, 120 - Math.floor(elapsedMs / 1000));
      setRemainingSec(leftSec);
    };

    updateRemaining();
    const interval = setInterval(updateRemaining, 1000);
    return () => clearInterval(interval);
  }, [gameStatus, lastMoveAtMs]);

  // Claim victory on timeout
  const handleClaimTimeout = async () => {
    if (gameStatus === 'finished' || isClaimingTimeout) return;
    setIsClaimingTimeout(true);
    setErrorMessage('');

    try {
      await updateDoc(doc(db, 'matches', invite.id), {
        status: 'finished',
        endReason: 'timeout',
        result: playerColor === 'w' ? 'white' : 'black',
      });
      clearActiveMatch();
    } catch (err) {
      console.error('Erreur réclamation temps:', err);
      try {
        const snap = await getDoc(doc(db, 'matches', invite.id));
        if (snap.exists()) {
          applyMatchData(snap.data());
        }
      } catch (e) {}
      setErrorMessage('La partie continue');
    } finally {
      setIsClaimingTimeout(false);
    }
  };

  // 2. Abandon (écrit UNIQUEMENT status, endReason, result)
  const handleConfirmResign = async () => {
    if (isResigning || gameStatus === 'finished') return;

    setIsResigning(true);
    setErrorMessage('');

    const winnerColor = isWhite ? 'black' : 'white';

    try {
      await updateDoc(doc(db, 'matches', invite.id), {
        status: 'finished',
        endReason: 'resign',
        result: winnerColor,
      });
      setShowResignConfirm(false);
      clearActiveMatch();
    } catch (resignErr) {
      console.error('Erreur écriture abandon:', resignErr);
      setShowResignConfirm(false);
      try {
        const snap = await getDoc(doc(db, 'matches', invite.id));
        if (snap.exists()) {
          applyMatchData(snap.data());
        }
      } catch (e) {}
      setErrorMessage("Impossible d'abandonner : la partie est déjà terminée.");
    } finally {
      setIsResigning(false);
    }
  };

  const handleQuitGame = async () => {
    try {
      await updateDoc(doc(db, 'matches', invite.id), {
        leftAt: serverTimestamp(),
        leftBy: currentUserId,
      });
    } catch (err) {
      console.error('Erreur écriture départ:', err);
    }
    onQuitToLobby();
  };

  // 3. Coup d'un joueur (tap sur une colonne 0..6)
  const handleColumnClick = async (col: number) => {
    if (isWritingMove || gameStatus === 'finished') return;
    if (turn !== playerColor) return;

    const myPiece: '1' | '2' = playerColor === 'w' ? '1' : '2';
    const dropped = dropPiece(board, col, myPiece);
    if (!dropped) return;

    const nextBoard = dropped.nextBoard;
    const nextTurn: 'w' | 'b' = playerColor === 'w' ? 'b' : 'w';
    const nextMoveCount = moveCount + 1;
    const lastMoveStr = String(col);

    const win = findWinningCells(nextBoard, myPiece);
    let nextStatus: 'active' | 'finished' = 'active';
    let nextResult: 'white' | 'black' | 'draw' | null = null;

    if (win) {
      nextStatus = 'finished';
      nextResult = playerColor === 'w' ? 'white' : 'black';
    } else if (nextMoveCount >= 42) {
      nextStatus = 'finished';
      nextResult = 'draw';
    }

    setIsWritingMove(true);
    setErrorMessage('');
    setHoveredCol(null);

    try {
      const matchRef = doc(db, 'matches', invite.id);
      const updatePayload: any = {
        board: nextBoard,
        turn: nextTurn,
        moveCount: nextMoveCount,
        lastMove: lastMoveStr,
        status: nextStatus,
        lastMoveAt: serverTimestamp(),
      };
      if (nextResult !== null) {
        updatePayload.result = nextResult;
      }

      await updateDoc(matchRef, updatePayload);
      playSound('drop');
      if (nextStatus === 'finished') {
        playSound('gameover');
      }
    } catch (writeErr) {
      console.error('Erreur écriture coup Puissance 4:', writeErr);
      try {
        const snap = await getDoc(doc(db, 'matches', invite.id));
        if (snap.exists()) {
          applyMatchData(snap.data());
        }
      } catch (e) {}
      setErrorMessage('Coup non enregistré, réessaie');
    } finally {
      setIsWritingMove(false);
    }
  };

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

  const displayRows = [5, 4, 3, 2, 1, 0];
  const displayCols = [0, 1, 2, 3, 4, 5, 6];
  const canPlay = !isWritingMove && gameStatus !== 'finished' && turn === playerColor;
  const previewRow =
    canPlay && hoveredCol !== null ? getDropRow(board, hoveredCol) : null;

  const isWinningCell = (r: number, c: number) =>
    winningCells.some(([wr, wc]) => wr === r && wc === c);

  const winnerPseudo =
    gameResult === 'white' ? whitePseudo : gameResult === 'black' ? blackPseudo : '';

  return (
    <div className="w-full max-w-md mx-auto p-3.5 flex flex-col pb-24">
      {/* Top Banner: Opponent Bar */}
      <div className="bg-[#131b2e] border border-slate-700/80 rounded-xl p-3 mb-3 flex items-center justify-between shadow-md">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-slate-700 to-slate-800 flex items-center justify-center font-display font-bold text-white ring-2 ring-slate-600 shrink-0">
            {opponentPseudo.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-display font-bold text-base text-white truncate">
                {opponentPseudo}
              </span>
              <span className="text-[10px] bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded font-mono shrink-0">
                {isWhite ? 'Noirs' : 'Blancs'}
              </span>
            </div>
            <p className="text-xs text-slate-400 truncate">
              {turn !== playerColor && gameStatus !== 'finished' ? (
                <span className="text-cyan-400 font-semibold">Au tour de {opponentPseudo}</span>
              ) : (
                <span>En attente</span>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {gameStatus !== 'finished' && (
            <button
              type="button"
              onClick={() => setShowResignConfirm(true)}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-red-200 bg-red-950/60 hover:bg-red-900/70 border border-red-800/60 flex items-center gap-1 transition"
            >
              <Flag className="w-3.5 h-3.5 text-red-400" />
              <span>Abandonner</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleQuitGame}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center gap-1 transition"
          >
            <LogOut className="w-3.5 h-3.5 text-slate-400" />
            <span>Quitter</span>
          </button>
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
        className={`w-full bg-gradient-to-b from-blue-700 to-blue-900 border-2 border-blue-500/50 rounded-2xl p-2.5 shadow-2xl mb-3 relative select-none ${
          isWritingMove ? 'opacity-80 pointer-events-none' : ''
        }`}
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
                        ? isWhite
                          ? 'bg-white/25 border border-white/50'
                          : 'bg-amber-400/25 border border-amber-400/50'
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
      <div className="bg-[#131b2e] border border-slate-700/80 rounded-xl p-3 flex items-center justify-between shadow-md">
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
              Duel amical · {moveCount}/42 coups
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

      {/* Resign Confirmation Modal */}
      <ResignConfirmModal
        isOpen={showResignConfirm}
        isSubmitting={isResigning}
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
                  ? `${opponentPseudo} a abandonné, ${currentUserPseudo} gagne !`
                  : `Tu as abandonné, ${opponentPseudo} gagne !`
                : gameResult === 'draw'
                ? 'Match nul'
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
