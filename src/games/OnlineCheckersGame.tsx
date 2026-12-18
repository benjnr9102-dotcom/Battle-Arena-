import React, { useState, useEffect, useCallback, useRef } from 'react';
import { doc, getDoc, setDoc, updateDoc, onSnapshot, serverTimestamp, deleteField } from 'firebase/firestore';
import { db } from '../firebase';
import { ChallengeInvite } from '../types';
import { AlertOctagon, LogOut, Loader2, Check, Flag, Clock, Volume2, VolumeX, Trophy } from 'lucide-react';
import { ResignConfirmModal } from '../components/ResignConfirmModal';
import {
  getCheckersStartingBoard,
  getLegalMoves,
  executeMove,
  CheckersMove,
  CheckersColor,
} from '../services/checkersEngine';

interface OnlineCheckersGameProps {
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

export const OnlineCheckersGame: React.FC<OnlineCheckersGameProps> = ({
  invite,
  currentUserId,
  currentUserPseudo,
  theme = 'wood',
  onChangeTheme,
  onQuitToLobby,
}) => {
  const [variant, setVariant] = useState<8 | 10>(() => (Number(invite.variant) === 10 ? 10 : 8));
  const [activeTheme, setActiveTheme] = useState<'wood' | 'minimal'>(() => {
    return invite.theme === 'minimal' ? 'minimal' : theme === 'minimal' ? 'minimal' : 'wood';
  });
  const [board, setBoard] = useState<string>(() => getCheckersStartingBoard(variant));
  const [isReady, setIsReady] = useState<boolean>(false);
  const [loadingText, setLoadingText] = useState<string>('Préparation de la partie...');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isWritingMove, setIsWritingMove] = useState<boolean>(false);

  const [selectedSquare, setSelectedSquare] = useState<number | null>(null);
  const [legalMoves, setLegalMoves] = useState<CheckersMove[]>([]);

  const [gameStatus, setGameStatus] = useState<string>('active');
  const [gameResult, setGameResult] = useState<string | null>(null);
  const [endReason, setEndReason] = useState<string | null>(null);
  const [turn, setTurn] = useState<CheckersColor>('w');
  const [moveCount, setMoveCount] = useState<number>(0);
  const [lastMove, setLastMove] = useState<{ from: number; to: number } | null>(null);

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
    (invite.fromPseudo || 'Joueur Blanc').substring(0, 20)
  );
  const [blackPseudo, setBlackPseudo] = useState<string>(
    (invite.toPseudo || 'Joueur Noir').substring(0, 20)
  );

  const isWhite = currentUserId === invite.fromUid;
  const playerColor: CheckersColor = isWhite ? 'w' : 'b';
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

  const playSound = useCallback((type: 'move' | 'capture' | 'gameover') => {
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
  }, [soundEnabled]);

  const applyMatchData = useCallback(
    (data: any) => {
      if (data.whitePseudo) setWhitePseudo(data.whitePseudo);
      if (data.blackPseudo) setBlackPseudo(data.blackPseudo);

      let currentVariant = variant;
      if (Number(data.variant) === 10 || Number(data.variant) === 8) {
        currentVariant = Number(data.variant) === 10 ? 10 : 8;
        setVariant(currentVariant);
      }

      if (data.theme === 'minimal' || data.theme === 'wood') {
        setActiveTheme(data.theme);
        if (onChangeTheme && data.theme !== theme) {
          onChangeTheme(data.theme);
        }
      }

      const expectedLen = currentVariant * currentVariant;
      const nextBoard =
        typeof data.board === 'string' && data.board.length === expectedLen
          ? data.board
          : getCheckersStartingBoard(currentVariant);
      setBoard(nextBoard);

      if (data.turn === 'w' || data.turn === 'b') {
        setTurn(data.turn);
      }
      if (typeof data.moveCount === 'number') {
        setMoveCount(data.moveCount);
      }

      if (data.lastMove) {
        const parts = String(data.lastMove).split(/[-x]/);
        if (parts.length >= 2) {
          const fromIdx = Number(parts[0]) - 1;
          const toIdx = Number(parts[parts.length - 1]) - 1;
          if (!Number.isNaN(fromIdx) && !Number.isNaN(toIdx)) {
            setLastMove({ from: fromIdx, to: toIdx });
          }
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
        setShowResignConfirm(false);
        clearActiveMatch();
      } else if (data.status === 'active') {
        markActiveMatch();
      }
    },
    [clearActiveMatch, markActiveMatch, onChangeTheme, playSound, theme, variant]
  );

  // Initialization & Snapshot
  useEffect(() => {
    let isMounted = true;
    let createTimer: ReturnType<typeof setTimeout> | null = null;
    const matchRef = doc(db, 'matches', invite.id);

    const buildInitialData = () => ({
      challengeId: invite.id,
      game: 'checkers',
      variant: variant,
      theme: invite.theme || 'wood',
      whiteUid: invite.fromUid,
      blackUid: invite.toUid,
      whitePseudo: (invite.fromPseudo || 'Joueur Blanc').substring(0, 20),
      blackPseudo: (invite.toPseudo || 'Joueur Noir').substring(0, 20),
      stake: Number(invite.stake) || 1000,
      board: getCheckersStartingBoard(variant),
      turn: 'w',
      moveCount: 0,
      status: 'active',
      createdAt: serverTimestamp(),
      lastMoveAt: serverTimestamp(),
    });

    const isInviter = currentUserId === invite.fromUid;

    const initMatch = async () => {
      try {
        if (isInviter) {
          setLoadingText('Création de la partie...');
          try {
            await setDoc(matchRef, buildInitialData());
          } catch (err) {
            const snap = await getDoc(matchRef);
            if (!snap.exists()) {
              throw err;
            }
          }
        } else {
          setLoadingText('Préparation de la partie...');
          await new Promise<void>((resolve) => {
            const startTime = Date.now();
            const checkInterval = setInterval(async () => {
              const snap = await getDoc(matchRef);
              if (snap.exists() || Date.now() - startTime > 5000) {
                clearInterval(checkInterval);
                resolve();
              }
            }, 500);
          });

          const snap = await getDoc(matchRef);
          if (!snap.exists()) {
            try {
              await setDoc(matchRef, buildInitialData());
            } catch (err) {
              // Ignore if already created by other player
            }
          }
        }

        if (!isMounted) return;

        // Write activeMatchId on users/{currentUserId}
        await updateDoc(doc(db, 'users', currentUserId), {
          activeMatchId: invite.id,
        }).catch(() => {});

        const finalSnap = await getDoc(matchRef);
        if (!isMounted) return;
        if (finalSnap.exists()) {
          applyMatchData(finalSnap.data());
          setIsReady(true);
        } else {
          setErrorMessage("La partie n'a pas pu démarrer, réessaie");
          setIsReady(true);
        }
      } catch (err) {
        console.error('Erreur initialisation match checkers:', err);
        if (!isMounted) return;
        setErrorMessage("La partie n'a pas pu démarrer, réessaie");
        setIsReady(true);
      }
    };

    initMatch();

    const unsubscribe = onSnapshot(
      matchRef,
      (docSnap) => {
        if (!isMounted) return;
        if (docSnap.exists()) {
          if (createTimer) clearTimeout(createTimer);
          applyMatchData(docSnap.data());
          setIsReady(true);
          markActiveMatch();
        }
      },
      (err) => {
        console.error('Erreur snapshot match checkers:', err);
      }
    );

    return () => {
      isMounted = false;
      unsubscribe();
      if (createTimer) clearTimeout(createTimer);
    };
  }, [invite, variant, currentUserId, applyMatchData, markActiveMatch]);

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

  // Check if player or opponent has no moves left
  useEffect(() => {
    if (gameStatus !== 'active') return;
    const currentMoves = getLegalMoves(board, variant, turn);
    if (currentMoves.length === 0) {
      // If it's player's turn and no moves, player loses. If opponent's turn, opponent loses.
      const winnerColor = turn === 'w' ? 'black' : 'white';
      const matchRef = doc(db, 'matches', invite.id);
      updateDoc(matchRef, {
        status: 'finished',
        endReason: 'block',
        result: winnerColor,
        lastMoveAt: serverTimestamp(),
      }).catch(() => {});
    }
  }, [board, turn, variant, gameStatus, invite.id]);

  const handleSquareClick = async (index: number) => {
    if (gameStatus !== 'active' || isWritingMove || turn !== playerColor) return;

    const currentLegalMoves = getLegalMoves(board, variant, turn);
    const piece = board.charAt(index);

    if ((playerColor === 'w' && (piece === '1' || piece === '3')) || (playerColor === 'b' && (piece === '2' || piece === '4'))) {
      setSelectedSquare(index);
      setLegalMoves(currentLegalMoves.filter((m) => m.from === index));
      return;
    }

    if (selectedSquare !== null) {
      const matchingMove = legalMoves.find((m) => m.to === index);
      if (matchingMove) {
        const { nextBoard, notation } = executeMove(board, variant, matchingMove);
        const nextTurn = turn === 'w' ? 'b' : 'w';
        const nextMovesCount = moveCount + 1;

        setIsWritingMove(true);
        setErrorMessage('');

        try {
          const matchRef = doc(db, 'matches', invite.id);
          await updateDoc(matchRef, {
            board: nextBoard,
            turn: nextTurn,
            moveCount: nextMovesCount,
            lastMove: notation,
            lastMoveAt: serverTimestamp(),
          });
          playSound(matchingMove.isJump ? 'capture' : 'move');
          setSelectedSquare(null);
          setLegalMoves([]);
        } catch (err: any) {
          console.error('Erreur écriture coup checkers:', err);
          setErrorMessage('Coup non enregistré, réessaie');
        } finally {
          setIsWritingMove(false);
        }
      } else {
        setSelectedSquare(null);
        setLegalMoves([]);
      }
    }
  };

  const handleConfirmResign = async () => {
    if (isResigning || gameStatus !== 'active') return;
    const winnerColor = playerColor === 'w' ? 'black' : 'white';
    setIsResigning(true);
    setErrorMessage('');
    try {
      const matchRef = doc(db, 'matches', invite.id);
      await updateDoc(matchRef, {
        status: 'finished',
        endReason: 'resign',
        result: winnerColor,
        lastMoveAt: serverTimestamp(),
      });
      setShowResignConfirm(false);
    } catch (err: any) {
      console.error('Erreur abandon checkers:', err);
      setErrorMessage("Impossible d'envoyer l'abandon.");
    } finally {
      setIsResigning(false);
    }
  };

  const handleClaimTimeout = async () => {
    if (isClaimingTimeout || turn === playerColor || gameStatus !== 'active') return;
    setIsClaimingTimeout(true);
    try {
      const matchRef = doc(db, 'matches', invite.id);
      await updateDoc(matchRef, {
        status: 'finished',
        endReason: 'timeout',
        result: playerColor === 'w' ? 'white' : 'black',
        lastMoveAt: serverTimestamp(),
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

  if (!isReady || errorMessage) {
    return (
      <div className="min-h-screen bg-[#090d16] flex flex-col items-center justify-center p-4 text-slate-100">
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center shadow-lg shadow-cyan-500/30 mb-3 animate-pulse">
          {errorMessage ? <AlertOctagon className="w-7 h-7 text-red-400" /> : <Loader2 className="w-7 h-7 text-white animate-spin" />}
        </div>
        <p className={`font-display font-bold text-sm ${errorMessage ? 'text-red-300' : 'text-cyan-400'} mb-4 text-center`}>
          {errorMessage || loadingText}
        </p>
        {errorMessage && (
          <button
            type="button"
            onClick={onQuitToLobby}
            className="py-2.5 px-6 rounded-xl font-display font-bold text-xs uppercase tracking-wider bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 transition"
          >
            Retour au lobby
          </button>
        )}
      </div>
    );
  }

  const winnerPseudo =
    gameResult === 'white'
      ? whitePseudo
      : gameResult === 'black'
      ? blackPseudo
      : null;

  const rows = Array.from({ length: variant }, (_, i) => i);
  const cols = Array.from({ length: variant }, (_, i) => i);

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
              <span className="font-display font-bold text-base text-white">{opponentPseudo}</span>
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

      {errorMessage && (
        <div className="mb-2.5 p-2.5 rounded-xl bg-red-950/70 border border-red-500/50 text-xs text-red-300 text-center font-medium">
          {errorMessage}
        </div>
      )}

      {/* Turn indicator banner */}
      <div className="mb-2.5 flex items-center justify-between px-1 text-xs">
        <span className="text-slate-400">
          Dames ({variant}×{variant}) · Duel en ligne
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

      {/* Checkers Board */}
      <div
        className={`w-full aspect-square rounded-2xl p-2.5 shadow-2xl mb-3 relative select-none border-2 ${
          activeTheme === 'minimal'
            ? 'bg-[#0b0f19] border-slate-600'
            : 'bg-[#3d2314] border-[#5c351f]'
        } ${isWritingMove ? 'opacity-80 pointer-events-none' : ''}`}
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
                squareBg = activeTheme === 'minimal' ? 'bg-[#f8fafc]' : 'bg-[#f0d9b5]';
              } else {
                squareBg = activeTheme === 'minimal' ? 'bg-[#1e293b]' : 'bg-[#8b5a2b]';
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
                          ? activeTheme === 'minimal'
                            ? 'bg-white border-2 border-black text-black font-bold text-xs'
                            : 'bg-gradient-to-br from-white via-slate-100 to-slate-300 border-2 border-cyan-200 text-slate-800'
                          : piece === '2'
                          ? activeTheme === 'minimal'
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
          {soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-cyan-400" /> : <VolumeX className="w-3.5 h-3.5 text-slate-500" />}
          <span>{soundEnabled ? 'Sons On' : 'Muet'}</span>
        </button>

        {onChangeTheme && (
          <button
            type="button"
            onClick={() => {
              const next = activeTheme === 'minimal' ? 'wood' : 'minimal';
              setActiveTheme(next);
              if (onChangeTheme) onChangeTheme(next);
            }}
            className="py-2 px-3 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800/80 hover:bg-slate-700 border border-slate-700 flex items-center justify-center gap-1.5 transition"
          >
            <span>🎨</span>
            <span>{activeTheme === 'minimal' ? 'Minimal' : 'Bois'}</span>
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
        message="Êtes-vous sûr d'abandonner cette partie de Dames ? Votre mise sera perdue."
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
