/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  onAuthStateChanged,
  signOut,
  sendEmailVerification,
  sendPasswordResetEmail,
  User,
} from 'firebase/auth';
import {
  doc,
  onSnapshot,
  collection,
  updateDoc,
  increment,
  addDoc,
  getDoc,
  getDocs,
  query,
  where,
  serverTimestamp,
  deleteField,
  arrayUnion,
} from 'firebase/firestore';
import { auth, db } from './firebase';

function getTimestampMs(ts: any): number | null {
  if (!ts) return null;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  if (ts instanceof Date) return ts.getTime();
  return null;
}

import { Header } from './components/Header';
import { BottomNav, NavTab } from './components/BottomNav';
import { PWAInstallModal } from './components/PWAInstallModal';
import { ChallengeModal } from './components/ChallengeModal';
import { OutgoingInviteModal } from './components/OutgoingInviteModal';
import { IncomingInviteModal } from './components/IncomingInviteModal';
import { ResignConfirmModal } from './components/ResignConfirmModal';
import { MatchResultModal } from './components/MatchResultModal';

import { AuthView } from './views/AuthView';
import { ResetPasswordView } from './views/ResetPasswordView';
import { ArenaView } from './views/ArenaView';
import { LobbyView } from './views/LobbyView';
import { HistoryView } from './views/HistoryView';
import { ProfileView } from './views/ProfileView';

import { ChessGame } from './games/ChessGame';
import { TapRaceGame } from './games/TapRaceGame';
import { Connect4Game } from './games/Connect4Game';
import { CheckersGame } from './games/CheckersGame';
import { OnlineChessGame } from './games/OnlineChessGame';
import { OnlineConnect4Game } from './games/OnlineConnect4Game';
import { OnlineCheckersGame } from './games/OnlineCheckersGame';

import { StorageService } from './services/storage';
import {
  UserProfile,
  Opponent,
  MatchRecord,
  GameType,
  ChallengeInvite,
  ChallengeStake,
  ChallengeStatus,
} from './types';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { Swords, Loader2, Mail, RefreshCw, Send, CheckCircle2 } from 'lucide-react';

const VALID_STAKES = [200, 500, 1000, 2000] as const;

function normalizeGameType(game: any): GameType {
  if (game === 'taprace') return 'taprace';
  if (game === 'connect4') return 'connect4';
  if (game === 'checkers') return 'checkers';
  return 'chess';
}

function getCreatedAtMs(createdAt: any): number | null {
  if (!createdAt) return null;
  if (typeof createdAt.toMillis === 'function') return createdAt.toMillis();
  if (typeof createdAt.seconds === 'number') return createdAt.seconds * 1000;
  if (createdAt instanceof Date) return createdAt.getTime();
  return null;
}

export default function App() {
  const isOnline = useOnlineStatus();

  // In-app password reset via URL parameters (mode=resetPassword & oobCode)
  const [resetCode, setResetCode] = useState<string | null>(() => {
    try {
      const searchParams = new URLSearchParams(window.location.search);
      const hashQuery = window.location.hash.includes('?')
        ? window.location.hash.split('?')[1]
        : '';
      const hashParams = new URLSearchParams(hashQuery);

      const mode = searchParams.get('mode') || hashParams.get('mode');
      const oobCode = searchParams.get('oobCode') || hashParams.get('oobCode');

      if (mode === 'resetPassword' && oobCode) {
        return oobCode;
      }
    } catch (e) {
      console.warn('Erreur lecture paramètres URL resetPassword:', e);
    }
    return null;
  });

  const [authSuccessMsg, setAuthSuccessMsg] = useState<string>('');

  // Firebase Auth State
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [isEmailVerified, setIsEmailVerified] = useState<boolean>(false);
  const [resendCooldown, setResendCooldown] = useState<number>(0);
  const [resendSuccess, setResendSuccess] = useState<boolean>(false);

  // App Navigation & User State
  const [currentTab, setCurrentTab] = useState<NavTab>('arena');
  const [userProfile, setUserProfile] = useState<UserProfile>({
    id: '',
    username: '',
    avatar: '',
    tokens: 5000,
    level: 1,
    xp: 0,
    chessElo: 1200,
    tapRaceBest: 0,
    totalMatches: 0,
    victories: 0,
    defeats: 0,
    draws: 0,
    totalTokensWon: 0,
    totalFeesPaid: 0,
  });

  const [opponents, setOpponents] = useState<Opponent[]>([]);
  const [onlineMatchHistory, setOnlineMatchHistory] = useState<MatchRecord[]>([]);
  const [localMatchHistory, setLocalMatchHistory] = useState<MatchRecord[]>(() => StorageService.getMatchHistory());

  useEffect(() => {
    if (!currentUser) {
      setOnlineMatchHistory([]);
      return;
    }

    const matchesRef = collection(db, 'matches');
    const qWhite = query(matchesRef, where('whiteUid', '==', currentUser.uid), where('status', '==', 'finished'));
    const qBlack = query(matchesRef, where('blackUid', '==', currentUser.uid), where('status', '==', 'finished'));

    const unsubWhite = onSnapshot(qWhite, (snapWhite) => {
      const unsubBlack = onSnapshot(qBlack, (snapBlack) => {
        const map = new Map<string, MatchRecord>();
        const processDoc = (docSnap: any) => {
          const data = docSnap.data();
          const masqueePour = data.masqueePour || [];
          if (masqueePour.includes(currentUser.uid)) return;

          const isWhite = currentUser.uid === data.whiteUid;
          const gameType: GameType = normalizeGameType(data.game);
          const opponentName = isWhite ? data.blackPseudo || 'Adversaire' : data.whitePseudo || 'Adversaire';
          const stake = Number(data.stake) || 1000;
          const totalPot = stake * 2;
          const platformFee = data.result === 'draw' ? 0 : Math.round(totalPot * 0.15);

          let result: 'victory' | 'defeat' | 'draw' = 'draw';
          let payout = stake;
          if (data.result === 'draw') {
            result = 'draw';
            payout = stake;
          } else if (
            (data.result === 'white' && isWhite) ||
            (data.result === 'black' && !isWhite)
          ) {
            result = 'victory';
            payout = totalPot - platformFee;
          } else {
            result = 'defeat';
            payout = 0;
          }

          const dateMs = getTimestampMs(data.lastMoveAt || data.createdAt) || Date.now();

          map.set(docSnap.id, {
            id: docSnap.id,
            gameType,
            opponentName,
            opponentAvatar: '',
            stake,
            totalPot,
            platformFee,
            payout,
            result,
            playerScore: data.endReason ? `Fin: ${data.endReason}` : 'Terminé',
            date: new Date(dateMs).toISOString(),
            notes: `Duel en ligne (${gameType})`,
            isOnline: true,
          });
        };

        snapWhite.forEach(processDoc);
        snapBlack.forEach(processDoc);

        const records = Array.from(map.values());
        records.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        setOnlineMatchHistory(records);
      });
      return () => unsubBlack();
    });

    return () => {
      unsubWhite();
    };
  }, [currentUser]);

  const handleDeleteMatch = async (matchId: string, isOnline?: boolean) => {
    if (isOnline && currentUser) {
      try {
        await updateDoc(doc(db, 'matches', matchId), {
          masqueePour: arrayUnion(currentUser.uid),
        });
      } catch (err) {
        console.error('Erreur masquage partie en ligne:', err);
      }
    } else {
      StorageService.deleteLocalMatchRecord(matchId);
      setLocalMatchHistory(StorageService.getMatchHistory());
    }
  };

  const handleClearHistory = async () => {
    if (currentUser) {
      for (const m of onlineMatchHistory) {
        try {
          await updateDoc(doc(db, 'matches', m.id), {
            masqueePour: arrayUnion(currentUser.uid),
          });
        } catch (err) {}
      }
    }
    StorageService.clearLocalMatchHistory();
    setLocalMatchHistory([]);
    setOnlineMatchHistory([]);
  };

  // Modal & Flow States
  const [showPWAInfo, setShowPWAInfo] = useState<boolean>(false);
  const [challengeTarget, setChallengeTarget] = useState<{
    opponent: Opponent;
    gameType: GameType;
    mode: 'local' | 'invite';
  } | null>(null);
  const [activeGame, setActiveGame] = useState<{ opponent: Opponent; gameType: GameType; stake: number } | null>(null);
  const [completedMatchRecord, setCompletedMatchRecord] = useState<MatchRecord | null>(null);

  // Duel Invitations State (Sender / Challenger)
  const [isSubmittingInvite, setIsSubmittingInvite] = useState<boolean>(false);
  const [inviteSubmitError, setInviteSubmitError] = useState<string>('');
  const [outgoingInvite, setOutgoingInvite] = useState<ChallengeInvite | null>(null);
  const [outgoingTimedOut, setOutgoingTimedOut] = useState<boolean>(false);
  const [outgoingRemainingSeconds, setOutgoingRemainingSeconds] = useState<number>(90);
  const [isCancellingInvite, setIsCancellingInvite] = useState<boolean>(false);
  const [outgoingCancelError, setOutgoingCancelError] = useState<string>('');

  // Duel Invitations State (Receiver / Invited player)
  const [activeIncomingInvite, setActiveIncomingInvite] = useState<ChallengeInvite | null>(null);
  const activeIncomingInviteRef = useRef<ChallengeInvite | null>(null);
  const [isRespondingInvite, setIsRespondingInvite] = useState<boolean>(false);
  const isRespondingInviteRef = useRef<boolean>(false);
  const [incomingError, setIncomingError] = useState<string>('');
  const [incomingAcceptedMsg, setIncomingAcceptedMsg] = useState<string | null>(null);
  const [incomingClosedNotice, setIncomingClosedNotice] = useState<string | null>(null);

  // Active Online Chess Match & Resume State
  const [activeOnlineChessInvite, setActiveOnlineChessInvite] = useState<ChallengeInvite | null>(null);
  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);
  const [resumableMatch, setResumableMatch] = useState<ChallengeInvite | null>(null);
  const [resumableMatchData, setResumableMatchData] = useState<any>(null);
  const [showBannerResignConfirm, setShowBannerResignConfirm] = useState<boolean>(false);
  const [isBannerResigning, setIsBannerResigning] = useState<boolean>(false);
  const [bannerResignError, setBannerResignError] = useState<string>('');

  const hasActiveChessMatch = Boolean(activeOnlineChessInvite || resumableMatch || activeMatchId);

  const resumableLeftAtMs = resumableMatchData ? getTimestampMs(resumableMatchData.leftAt) : null;
  const resumableLeftBy = resumableMatchData ? resumableMatchData.leftBy : null;

  useEffect(() => {
    activeIncomingInviteRef.current = activeIncomingInvite;
  }, [activeIncomingInvite]);

  // 1. Listen for Firebase Auth changes
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setIsEmailVerified(!!user?.emailVerified);
      setAuthLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // Cooldown countdown timer for email resend (limited to once per 60 seconds)
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [resendCooldown]);

  // 2. Real-time Firestore synchronization for currentUser document (users/{uid})
  useEffect(() => {
    if (!currentUser) {
      setActiveMatchId(null);
      setResumableMatch(null);
      setActiveOnlineChessInvite(null);
      setShowBannerResignConfirm(false);
      return;
    }

    const userDocRef = doc(db, 'users', currentUser.uid);
    const unsubscribe = onSnapshot(
      userDocRef,
      (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          setUserProfile({
            id: currentUser.uid,
            username: data.pseudo || 'Joueur',
            avatar: data.photo || '',
            tokens: typeof data.jetons === 'number' ? data.jetons : 5000,
            level: data.level || 1,
            xp: data.xp || 0,
            chessElo: data.chessElo || 1200,
            tapRaceBest: data.tapRaceBest || 0,
            totalMatches: data.totalMatches || 0,
            victories: data.victories || 0,
            defeats: data.defeats || 0,
            draws: data.draws || 0,
            totalTokensWon: data.totalTokensWon || 0,
            totalFeesPaid: data.totalFeesPaid || 0,
            theme: data.theme === 'minimal' ? 'minimal' : 'wood',
          });
          const nextActiveMatchId =
            typeof data.activeMatchId === 'string' && data.activeMatchId.trim()
              ? data.activeMatchId.trim()
              : null;
          setActiveMatchId(nextActiveMatchId);
        }
      },
      (error) => {
        console.error('Erreur écoute profil:', error);
      }
    );

    return () => unsubscribe();
  }, [currentUser]);

  // 2b. Verify activeMatchId on startup / return to Lobby or Arena (getDoc + single-doc watch)
  useEffect(() => {
    if (!currentUser || !activeMatchId || activeOnlineChessInvite) {
      if (!activeMatchId) {
        setResumableMatch(null);
      }
      return;
    }

    let isMounted = true;
    let unsubscribeMatch: (() => void) | null = null;
    const matchRef = doc(db, 'matches', activeMatchId);

    const clearInvalidActiveMatch = () => {
      updateDoc(doc(db, 'users', currentUser.uid), {
        activeMatchId: deleteField(),
      }).catch(() => {});
      if (isMounted) {
        setResumableMatch(null);
      }
    };

    const verifyAndWatch = async () => {
      try {
        const snap = await getDoc(matchRef);
        if (!isMounted) return;

        if (!snap.exists()) {
          clearInvalidActiveMatch();
          return;
        }

        const data = snap.data();
        const isParticipant =
          data.whiteUid === currentUser.uid || data.blackUid === currentUser.uid;

        if (data.status !== 'active' || !isParticipant) {
          clearInvalidActiveMatch();
          return;
        }

        const matchGame = normalizeGameType(data.game);
        setResumableMatch({
          id: snap.id,
          fromUid: matchGame === 'connect4' ? data.blackUid : data.whiteUid,
          toUid: matchGame === 'connect4' ? data.whiteUid : data.blackUid,
          fromPseudo:
            matchGame === 'connect4'
              ? data.blackPseudo || 'Joueur Noir'
              : data.whitePseudo || 'Joueur Blanc',
          toPseudo:
            matchGame === 'connect4'
              ? data.whitePseudo || 'Joueur Blanc'
              : data.blackPseudo || 'Joueur Noir',
          game: matchGame,
          stake: (Number(data.stake) || 1000) as ChallengeStake,
          status: 'accepted',
        });

        // Watch single document so banner disappears immediately if opponent finishes/resigns
        unsubscribeMatch = onSnapshot(
          matchRef,
          (liveSnap) => {
            if (!isMounted) return;
            if (!liveSnap.exists()) {
              clearInvalidActiveMatch();
              return;
            }
            const liveData = liveSnap.data();
            setResumableMatchData(liveData);
            if (liveData.status !== 'active') {
              clearInvalidActiveMatch();
            }
          },
          () => {
            clearInvalidActiveMatch();
          }
        );
      } catch (err) {
        clearInvalidActiveMatch();
      }
    };

    verifyAndWatch();

    return () => {
      isMounted = false;
      if (unsubscribeMatch) unsubscribeMatch();
    };
  }, [currentUser, activeMatchId, activeOnlineChessInvite]);

  // 3. Real-time Firestore synchronization for real registered players in Lobby & Arena
  useEffect(() => {
    if (!currentUser) return;

    const usersColRef = collection(db, 'users');
    const unsubscribe = onSnapshot(
      usersColRef,
      (snapshot) => {
        const realOpponents: Opponent[] = [];
        snapshot.forEach((docSnap) => {
          if (docSnap.id !== currentUser.uid) {
            const data = docSnap.data();
            realOpponents.push({
              id: docSnap.id,
              name: data.pseudo || 'Joueur Anonyme',
              avatar: data.photo || '',
              level: data.level || 1,
              winRate:
                (data.victories || 0) + (data.defeats || 0) > 0
                  ? Math.round(((data.victories || 0) / ((data.victories || 0) + (data.defeats || 0))) * 100)
                  : 50,
              chessElo: data.chessElo || 1200,
              defaultStake: Math.min(data.jetons ?? 5000, 1000),
              status: 'ready',
              tapRaceAvgSpeed: 10.0,
              bio: 'Compétiteur officiel BATTLE ARENA',
              region: 'En ligne',
            });
          }
        });
        setOpponents(realOpponents);
      },
      (error) => {
        console.error('Erreur écoute adversaires Firestore:', error);
      }
    );

    return () => unsubscribe();
  }, [currentUser]);

  // 4. Restore or clean up any leftover pending outgoing invitation on login
  useEffect(() => {
    if (!currentUser) {
      setOutgoingInvite(null);
      setActiveIncomingInvite(null);
      setIncomingAcceptedMsg(null);
      setIncomingClosedNotice(null);
      return;
    }

    let isMounted = true;
    const checkExistingOutgoing = async () => {
      try {
        const challengesRef = collection(db, 'challenges');
        const q = query(
          challengesRef,
          where('fromUid', '==', currentUser.uid),
          where('status', '==', 'pending')
        );
        const snap = await getDocs(q);
        if (!isMounted || snap.empty) return;

        const now = Date.now();
        let activeDoc: ChallengeInvite | null = null;

        for (const docSnap of snap.docs) {
          const data = docSnap.data();
          const createdAtMs = getCreatedAtMs(data.createdAt);
          const ageMs = createdAtMs !== null ? now - createdAtMs : 0;

          if (ageMs >= 90_000) {
            // Cancel stale pending invitation
            updateDoc(doc(db, 'challenges', docSnap.id), { status: 'cancelled' }).catch(() => {});
          } else if (!activeDoc) {
            activeDoc = {
              id: docSnap.id,
              fromUid: data.fromUid,
              toUid: data.toUid,
              fromPseudo: data.fromPseudo || 'Joueur',
              toPseudo: data.toPseudo || 'Adversaire',
              game: normalizeGameType(data.game),
              stake: Number(data.stake) as ChallengeStake,
              status: 'pending',
              createdAt: data.createdAt,
              createdAtMs: createdAtMs ?? now,
            };
          }
        }

        if (activeDoc && isMounted) {
          const elapsedSec = Math.floor((now - (activeDoc.createdAtMs ?? now)) / 1000);
          setOutgoingTimedOut(false);
          setOutgoingRemainingSeconds(Math.max(1, 90 - elapsedSec));
          setOutgoingInvite(activeDoc);
        }
      } catch (err) {
        console.error('Erreur vérification invitation en cours:', err);
      }
    };

    checkExistingOutgoing();
    return () => {
      isMounted = false;
    };
  }, [currentUser]);

  // 5. Real-time listener (onSnapshot) on the outgoing invitation document
  useEffect(() => {
    if (!currentUser || !outgoingInvite?.id) return;

    const inviteDocRef = doc(db, 'challenges', outgoingInvite.id);
    const unsubscribe = onSnapshot(
      inviteDocRef,
      (docSnap) => {
        if (!docSnap.exists()) return;
        const data = docSnap.data();
        const nextStatus = data.status as ChallengeStatus;
        setOutgoingInvite((prev) => {
          if (!prev || prev.id !== docSnap.id) return prev;
          if (prev.status === nextStatus) return prev;
          if (nextStatus === 'accepted' && prev.game === 'chess') {
            setActiveOnlineChessInvite(prev);
          } else if (nextStatus === 'accepted' && (prev.game === 'connect4' || prev.game === 'checkers')) {
            setActiveOnlineChessInvite(prev);
            return null;
          }
          return {
            ...prev,
            status: nextStatus,
          };
        });
      },
      (error) => {
        console.error('Erreur écoute invitation envoyée:', error);
      }
    );

    return () => unsubscribe();
  }, [currentUser, outgoingInvite?.id]);

  // 6. 90-second expiration timer for pending outgoing invitation
  useEffect(() => {
    if (!outgoingInvite || outgoingInvite.status !== 'pending') return;

    const createdMs = outgoingInvite.createdAtMs ?? Date.now();
    const expireAtMs = createdMs + 90_000;

    const tick = () => {
      const remainingMs = expireAtMs - Date.now();
      if (remainingMs <= 0) {
        setOutgoingRemainingSeconds(0);
        setOutgoingTimedOut(true);
        updateDoc(doc(db, 'challenges', outgoingInvite.id), {
          status: 'cancelled',
        }).catch(() => {
          // Ignorer si l'adversaire vient juste de répondre
        });
        return true;
      }
      setOutgoingRemainingSeconds(Math.ceil(remainingMs / 1000));
      return false;
    };

    if (tick()) return;

    const interval = setInterval(() => {
      if (tick()) {
        clearInterval(interval);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [outgoingInvite?.id, outgoingInvite?.status]);

  // 7. Real-time listener (onSnapshot) for incoming pending invitations across the whole app
  useEffect(() => {
    if (!currentUser) return;

    const challengesRef = collection(db, 'challenges');
    const q = query(
      challengesRef,
      where('toUid', '==', currentUser.uid),
      where('status', '==', 'pending')
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const now = Date.now();
        const validInvites: ChallengeInvite[] = [];

        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          if (data.game === 'taprace') return;
          const createdAtMs = getCreatedAtMs(data.createdAt);

          // Ignore invitations older than 2 minutes (120,000 ms)
          if (createdAtMs !== null && now - createdAtMs > 120_000) {
            return;
          }

          validInvites.push({
            id: docSnap.id,
            fromUid: data.fromUid,
            toUid: data.toUid,
            fromPseudo: data.fromPseudo || 'Un joueur',
            toPseudo: data.toPseudo || 'Vous',
            game: normalizeGameType(data.game),
            variant: data.variant === 10 ? 10 : data.variant === 8 ? 8 : undefined,
            theme: data.theme === 'minimal' ? 'minimal' : data.theme === 'wood' ? 'wood' : undefined,
            stake: Number(data.stake) as ChallengeStake,
            status: 'pending',
            createdAt: data.createdAt,
            createdAtMs,
          });
        });

        // Sort in JS by creation date descending (newest first, no orderBy index)
        validInvites.sort((a, b) => (b.createdAtMs ?? now) - (a.createdAtMs ?? now));

        // If multiple invitations come from the same player, keep only the most recent one
        const seenSenders = new Set<string>();
        const dedupedInvites: ChallengeInvite[] = [];
        for (const inv of validInvites) {
          if (!seenSenders.has(inv.fromUid)) {
            seenSenders.add(inv.fromUid);
            dedupedInvites.push(inv);
          }
        }

        const prevOpen = activeIncomingInviteRef.current;
        const stillPending = prevOpen
          ? dedupedInvites.some((inv) => inv.id === prevOpen.id)
          : false;

        if (prevOpen && !stillPending && !isRespondingInviteRef.current) {
          const closedId = prevOpen.id;
          activeIncomingInviteRef.current = null;
          setActiveIncomingInvite(dedupedInvites[0] || null);
          setIncomingError('');
          getDoc(doc(db, 'challenges', closedId))
            .then((snap) => {
              if (snap.exists() && snap.data().status === 'cancelled') {
                setIncomingClosedNotice('Invitation annulée');
              }
            })
            .catch(() => {});
          return;
        }

        setActiveIncomingInvite((prev) => {
          if (dedupedInvites.length === 0) {
            return null;
          }
          // If the currently displayed sender sent a newer invite, show the newer one
          if (prev) {
            const updatedSameSender = dedupedInvites.find((inv) => inv.fromUid === prev.fromUid);
            if (updatedSameSender) {
              return updatedSameSender;
            }
          }
          return dedupedInvites[0];
        });
      },
      (error) => {
        console.error('Erreur écoute invitations reçues:', error);
      }
    );

    return () => unsubscribe();
  }, [currentUser]);

  // 8. Watch currently open incoming invitation so if sender cancels it, close modal with "Invitation annulée"
  useEffect(() => {
    if (!currentUser || !activeIncomingInvite?.id) return;

    const currentInviteId = activeIncomingInvite.id;
    const inviteDocRef = doc(db, 'challenges', currentInviteId);

    const unsubscribe = onSnapshot(
      inviteDocRef,
      (docSnap) => {
        if (!docSnap.exists()) return;
        const data = docSnap.data();
        if (data.status === 'cancelled' && !isRespondingInviteRef.current) {
          activeIncomingInviteRef.current = null;
          setActiveIncomingInvite(null);
          setIncomingError('');
          setIncomingClosedNotice('Invitation annulée');
        } else if (
          data.status === 'accepted' &&
          !isRespondingInviteRef.current
        ) {
          const acceptedInv = activeIncomingInviteRef.current;
          activeIncomingInviteRef.current = null;
          setActiveIncomingInvite(null);
          setIncomingError('');
          if (acceptedInv && (acceptedInv.game === 'chess' || acceptedInv.game === 'connect4' || acceptedInv.game === 'checkers')) {
            setActiveOnlineChessInvite(acceptedInv);
          } else {
            setIncomingAcceptedMsg('Défi accepté ! Le duel en ligne arrive bientôt.');
          }
        } else if (
          data.status === 'declined' &&
          !isRespondingInviteRef.current
        ) {
          activeIncomingInviteRef.current = null;
          setActiveIncomingInvite(null);
          setIncomingError('');
        }
      },
      () => {}
    );

    // Also auto-close if the open invitation passes the 2-minute threshold while open
    const ageCheckInterval = setInterval(() => {
      const createdAtMs = activeIncomingInvite.createdAtMs;
      if (createdAtMs !== null && createdAtMs !== undefined && Date.now() - createdAtMs > 120_000) {
        setActiveIncomingInvite(null);
        setIncomingError('');
      }
    }, 5000);

    return () => {
      unsubscribe();
      clearInterval(ageCheckInterval);
    };
  }, [currentUser, activeIncomingInvite?.id]);

  // Requirement 4: Resend verification email with 60s cooldown limit
  const handleResendVerificationEmail = async () => {
    if (!currentUser || resendCooldown > 0) return;

    try {
      await sendEmailVerification(currentUser);
      setResendCooldown(60);
      setResendSuccess(true);
      setTimeout(() => setResendSuccess(false), 5000);
    } catch (err) {
      console.error('Erreur renvoi e-mail de vérification:', err);
      alert('Impossible d’envoyer l’e-mail de vérification pour le moment.');
    }
  };

  // Reload user status to refresh emailVerified
  const handleCheckEmailVerified = async () => {
    if (!currentUser) return;
    try {
      await currentUser.reload();
      if (auth.currentUser) {
        setIsEmailVerified(auth.currentUser.emailVerified);
      }
    } catch (err) {
      console.warn('Erreur actualisation statut e-mail:', err);
    }
  };

  // Challenge Flow Step 1: Open Confirmation Modal (local game from Arena vs real invitation from Lobby)
  const handleOpenChallenge = (
    opponent: Opponent,
    gameType: GameType,
    mode: 'local' | 'invite' = 'local'
  ) => {
    if (mode === 'invite' && outgoingInvite?.status === 'pending') {
      return;
    }
    if (mode === 'invite' && (gameType === 'chess' || gameType === 'connect4') && hasActiveChessMatch) {
      return;
    }
    setInviteSubmitError('');
    setChallengeTarget({ opponent, gameType, mode });
  };

  // Challenge Flow Step 2: Confirm either local match (Arena) or real duel invitation (Lobby)
  const handleConfirmChallenge = async (
    opponent: Opponent,
    gameType: GameType,
    stake: number,
    variant?: 8 | 10,
    theme?: 'wood' | 'minimal'
  ) => {
    if (!currentUser) return;

    // Lobby real player invitation mode (NO local game, NO token debit/credit)
    if (challengeTarget?.mode === 'invite') {
      if (isSubmittingInvite) return;
      if (hasActiveChessMatch) {
        setInviteSubmitError("Termine ta partie en cours avant d'en lancer une autre.");
        return;
      }
      if (outgoingInvite?.status === 'pending') {
        setInviteSubmitError('Tu as déjà une invitation en attente de réponse.');
        return;
      }
      if (userProfile.tokens < stake) {
        setInviteSubmitError('Solde de jetons insuffisant pour cette mise.');
        return;
      }
      if (opponent.id === currentUser.uid) {
        setInviteSubmitError('Tu ne peux pas te défier toi-même.');
        return;
      }

      const validStake = Number(stake);
      if (!(VALID_STAKES as readonly number[]).includes(validStake)) {
        setInviteSubmitError('Veuillez choisir une mise valide (200, 500, 1000 ou 2000).');
        return;
      }

      const validGame: GameType = normalizeGameType(gameType);

      setIsSubmittingInvite(true);
      setInviteSubmitError('');

      try {
        const challengeData: any = {
          fromUid: currentUser.uid,
          toUid: opponent.id,
          fromPseudo: userProfile.username || 'Joueur',
          toPseudo: opponent.name,
          game: validGame,
          stake: validStake,
          status: 'pending',
          createdAt: serverTimestamp(),
        };

        if (validGame === 'chess') {
          challengeData.theme = theme || 'wood';
        } else if (validGame === 'checkers') {
          challengeData.theme = theme || 'wood';
          challengeData.variant = variant === 10 ? 10 : 8;
        }

        const docRef = await addDoc(collection(db, 'challenges'), challengeData);

        setChallengeTarget(null);
        setOutgoingTimedOut(false);
        setOutgoingRemainingSeconds(90);
        setOutgoingCancelError('');
        setOutgoingInvite({
          id: docRef.id,
          fromUid: currentUser.uid,
          toUid: opponent.id,
          fromPseudo: userProfile.username || 'Joueur',
          toPseudo: opponent.name,
          game: validGame,
          stake: validStake as ChallengeStake,
          status: 'pending',
          createdAtMs: Date.now(),
        });
      } catch (err: any) {
        console.error('Erreur envoi invitation:', err);
        const errCode = err?.code ? ` [Code: ${err.code}]` : err?.message ? ` [${err.message}]` : '';
        setInviteSubmitError(`Impossible d'envoyer l'invitation.${errCode}`);
      } finally {
        setIsSubmittingInvite(false);
      }
      return;
    }

    // Arena local match mode (unchanged)
    if (userProfile.tokens < stake) {
      alert('Solde de jetons insuffisant.');
      return;
    }

    try {
      // Deduct stake in Firestore
      const newTokens = userProfile.tokens - stake;
      await updateDoc(doc(db, 'users', currentUser.uid), {
        jetons: newTokens,
      });

      setChallengeTarget(null);
      setActiveGame({ opponent, gameType, stake });
    } catch (err) {
      console.error('Erreur lors du blocage de la mise dans Firestore:', err);
      alert('Impossible d’engager la mise. Vérifiez votre connexion.');
    }
  };

  // Sender cancels pending outgoing invitation
  const handleCancelOutgoingInvite = async () => {
    if (!outgoingInvite || outgoingInvite.status !== 'pending' || isCancellingInvite) return;

    setIsCancellingInvite(true);
    setOutgoingCancelError('');

    try {
      await updateDoc(doc(db, 'challenges', outgoingInvite.id), {
        status: 'cancelled',
      });
    } catch (err) {
      console.error('Erreur annulation invitation:', err);
      setOutgoingCancelError("Impossible d'annuler : le joueur vient peut-être déjà de répondre.");
    } finally {
      setIsCancellingInvite(false);
    }
  };

  // Receiver accepts incoming invitation
  const handleAcceptIncomingInvite = async (invite: ChallengeInvite) => {
    if (isRespondingInvite) return;

    if ((invite.game === 'chess' || invite.game === 'connect4' || invite.game === 'checkers') && hasActiveChessMatch) {
      setIncomingError("Termine ta partie en cours avant d'en lancer une autre.");
      return;
    }

    setIsRespondingInvite(true);
    isRespondingInviteRef.current = true;
    setIncomingError('');

    try {
      await updateDoc(doc(db, 'challenges', invite.id), {
        status: 'accepted',
      });
      setActiveIncomingInvite(null);

      if (invite.game === 'chess' || invite.game === 'connect4' || invite.game === 'checkers') {
        setActiveOnlineChessInvite(invite);
      } else {
        setIncomingAcceptedMsg('Défi accepté ! Le duel en ligne arrive bientôt.');
      }
    } catch (err) {
      console.error('Erreur acceptation invitation:', err);
      setActiveIncomingInvite(null);
      setIncomingClosedNotice("Cette invitation n'est plus disponible (elle a déjà été annulée ou traitée).");
    } finally {
      setIsRespondingInvite(false);
      isRespondingInviteRef.current = false;
    }
  };

  // Confirm resignation from the "Partie en cours" banner (Arena / Lobby)
  const handleConfirmBannerResign = async () => {
    if (!currentUser || !resumableMatch || isBannerResigning) return;

    setIsBannerResigning(true);
    setBannerResignError('');

    const isWhite =
      resumableMatch.game === 'connect4'
        ? currentUser.uid === resumableMatch.toUid
        : currentUser.uid === resumableMatch.fromUid;
    const winnerColor = isWhite ? 'black' : 'white';

    try {
      await updateDoc(doc(db, 'matches', resumableMatch.id), {
        status: 'finished',
        endReason: 'resign',
        result: winnerColor,
      });
      await updateDoc(doc(db, 'users', currentUser.uid), {
        activeMatchId: deleteField(),
      }).catch(() => {});
      setShowBannerResignConfirm(false);
      setResumableMatch(null);
      setActiveMatchId(null);
    } catch (err) {
      console.error('Erreur abandon depuis bandeau:', err);
      try {
        const snap = await getDoc(doc(db, 'matches', resumableMatch.id));
        if (!snap.exists() || snap.data().status === 'finished') {
          await updateDoc(doc(db, 'users', currentUser.uid), {
            activeMatchId: deleteField(),
          }).catch(() => {});
          setShowBannerResignConfirm(false);
          setResumableMatch(null);
          setActiveMatchId(null);
          setIncomingClosedNotice('La partie était déjà terminée.');
          return;
        }
      } catch (e) {}
      setBannerResignError("Impossible d'abandonner la partie pour le moment. Réessaie.");
    } finally {
      setIsBannerResigning(false);
    }
  };

  const handleClaimVictoryFromBanner = async () => {
    if (!currentUser || !resumableMatch) return;
    const matchRef = doc(db, 'matches', resumableMatch.id);
    const isWhite = resumableMatch.game === 'connect4' ? currentUser.uid === resumableMatch.toUid : currentUser.uid === resumableMatch.fromUid;
    const claimingColor = isWhite ? 'white' : 'black';

    try {
      await updateDoc(matchRef, {
        status: 'finished',
        endReason: 'left',
        result: claimingColor,
      });
      await updateDoc(doc(db, 'users', currentUser.uid), {
        activeMatchId: deleteField(),
      }).catch(() => {});
      setResumableMatch(null);
      setActiveMatchId(null);
      setResumableMatchData(null);
    } catch (err) {
      console.error('Erreur réclamation départ:', err);
      try {
        const snap = await getDoc(matchRef);
        if (snap.exists() && snap.data().status === 'finished') {
          await updateDoc(doc(db, 'users', currentUser.uid), {
            activeMatchId: deleteField(),
          }).catch(() => {});
          setResumableMatch(null);
          setActiveMatchId(null);
          setResumableMatchData(null);
        }
      } catch (e) {}
    }
  };

  const handleUpdateTheme = async (newTheme: 'wood' | 'minimal') => {
    if (!currentUser) return;
    await updateDoc(doc(db, 'users', currentUser.uid), {
      theme: newTheme,
    });
  };

  // Receiver declines incoming invitation
  const handleDeclineIncomingInvite = async (invite: ChallengeInvite) => {
    if (isRespondingInvite) return;

    setIsRespondingInvite(true);
    isRespondingInviteRef.current = true;
    setIncomingError('');

    try {
      await updateDoc(doc(db, 'challenges', invite.id), {
        status: 'declined',
      });
      setActiveIncomingInvite(null);
    } catch (err) {
      console.error('Erreur refus invitation:', err);
      setActiveIncomingInvite(null);
      setIncomingClosedNotice("Cette invitation n'est plus disponible.");
    } finally {
      setIsRespondingInvite(false);
      isRespondingInviteRef.current = false;
    }
  };

  const handleStartTraining = (gameType: GameType, level: number = 5, variant?: 8 | 10) => {
    const computerOpponent: Opponent = {
      id: 'computer_bot',
      name: 'Ordinateur',
      avatar: '',
      level: level,
      winRate: 50,
      chessElo: 1200 + level * 50,
      defaultStake: 0,
      status: 'ready',
      tapRaceAvgSpeed: 10.0,
      bio: 'Intelligence Artificielle',
      region: 'Entraînement',
    };
    setActiveGame({ opponent: computerOpponent, gameType, stake: 0, variant: variant || 8, level } as any);
  };

  // Challenge Flow Step 3: Game Ends -> Process tokens & commission in Firestore -> Show Results
  const handleFinishGame = async (result: 'victory' | 'defeat' | 'draw', scoreDetail?: string, notes?: string) => {
    if (!activeGame || !currentUser) return;

    const stake = activeGame.stake;
    const isTraining = stake === 0;

    let payout = 0;
    const userDocRef = doc(db, 'users', currentUser.uid);

    try {
      if (!isTraining) {
        const totalPot = stake * 2;
        const platformFee = Math.round(totalPot * 0.15);
        const winnerPayout = totalPot - platformFee;

        if (result === 'victory') {
          payout = winnerPayout;
          // Stake was already deducted at start, add winner payout
          await updateDoc(userDocRef, {
            jetons: increment(winnerPayout),
            victories: increment(1),
            totalMatches: increment(1),
            totalTokensWon: increment(winnerPayout),
            totalFeesPaid: increment(platformFee),
            xp: increment(150),
            chessElo: activeGame.gameType === 'chess' ? increment(15) : increment(0),
          });
        } else if (result === 'defeat') {
          payout = 0;
          await updateDoc(userDocRef, {
            defeats: increment(1),
            totalMatches: increment(1),
            xp: increment(40),
            chessElo: activeGame.gameType === 'chess' ? increment(-10) : increment(0),
          });
        } else {
          // Draw: refund initial stake completely, no platform fee
          payout = stake;
          await updateDoc(userDocRef, {
            jetons: increment(stake),
            draws: increment(1),
            totalMatches: increment(1),
            xp: increment(75),
          });
        }
      }

      // Record in local history
      const newRecord: MatchRecord = {
        id: `match_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        gameType: activeGame.gameType,
        opponentName: isTraining ? 'Ordinateur' : activeGame.opponent.name,
        opponentAvatar: isTraining ? '' : activeGame.opponent.avatar,
        stake,
        totalPot: isTraining ? 0 : stake * 2,
        platformFee: isTraining || result === 'draw' ? 0 : Math.round(stake * 2 * 0.15),
        payout,
        result,
        playerScore: scoreDetail,
        date: new Date().toISOString(),
        notes: isTraining ? (notes || 'Entraînement contre l\'ordinateur') : notes,
      };

      StorageService.addMatchRecord(newRecord);
      setLocalMatchHistory(StorageService.getMatchHistory());
      setActiveGame(null);
      setCompletedMatchRecord(newRecord);
    } catch (err) {
      console.error('Erreur mise à jour résultat dans Firestore:', err);
      setActiveGame(null);
    }
  };

  // Rematch / Next duel
  const handleRematch = () => {
    if (completedMatchRecord) {
      if (completedMatchRecord.stake === 0) {
        const gameType = completedMatchRecord.gameType;
        setCompletedMatchRecord(null);
        handleStartTraining(gameType);
        return;
      }
      const opp = opponents.find((o) => o.name === completedMatchRecord.opponentName) || opponents[0];
      setCompletedMatchRecord(null);
      if (opp) {
        handleOpenChallenge(opp, completedMatchRecord.gameType);
      }
    }
  };

  // Requirement 3: Modifier le pseudo dans Firestore
  const handleUpdateUsername = async (newName: string) => {
    if (!currentUser) return;
    await updateDoc(doc(db, 'users', currentUser.uid), {
      pseudo: newName.trim(),
    });
  };

  // Requirement 3: Enregistrer la photo (128x128 JPEG qualité 0.7 data URL) dans le champ photo
  const handleUpdatePhoto = async (photoDataUrl: string) => {
    if (!currentUser) return;
    await updateDoc(doc(db, 'users', currentUser.uid), {
      photo: photoDataUrl,
    });
  };

  // Recharger le solde à 5 000 jetons dans Firestore
  const handleResetTokens = async () => {
    if (!currentUser) return;
    await updateDoc(doc(db, 'users', currentUser.uid), {
      jetons: 5000,
    });
  };

  // Requirement 6: Changer mon mot de passe via e-mail de réinitialisation
  const handleChangePassword = async () => {
    if (!currentUser?.email) {
      throw new Error('Adresse e-mail du compte introuvable.');
    }
    await sendPasswordResetEmail(auth, currentUser.email);
  };

  // Déconnexion
  const handleSignOut = async () => {
    try {
      setOutgoingInvite(null);
      setActiveIncomingInvite(null);
      setIncomingAcceptedMsg(null);
      setIncomingClosedNotice(null);
      setChallengeTarget(null);
      setActiveOnlineChessInvite(null);
      setActiveMatchId(null);
      setResumableMatch(null);
      setShowBannerResignConfirm(false);
      await signOut(auth);
      setCurrentTab('arena');
    } catch (err) {
      console.error('Erreur déconnexion:', err);
    }
  };

  // Reset Password Flow Handlers
  const handleResetSuccess = async (message: string) => {
    try {
      await signOut(auth);
    } catch (e) {}
    setResetCode(null);
    setAuthSuccessMsg(message || 'Mot de passe modifié');
    try {
      const cleanUrl = window.location.origin + window.location.pathname;
      window.history.replaceState({}, document.title, cleanUrl);
    } catch (e) {}
  };

  const handleResetCancel = () => {
    setResetCode(null);
    try {
      const cleanUrl = window.location.origin + window.location.pathname;
      window.history.replaceState({}, document.title, cleanUrl);
    } catch (e) {}
  };

  // 1. Password Reset View when link contains mode=resetPassword and oobCode
  if (resetCode) {
    return (
      <ResetPasswordView
        oobCode={resetCode}
        onSuccess={handleResetSuccess}
        onCancel={handleResetCancel}
      />
    );
  }

  // Auth Loading Screen
  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#090d16] flex flex-col items-center justify-center p-4 text-slate-100">
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center shadow-lg shadow-cyan-500/30 mb-3 animate-pulse">
          <Swords className="w-8 h-8 text-white" />
        </div>
        <p className="font-display font-bold text-sm text-cyan-400 flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          Chargement de l'Arène...
        </p>
      </div>
    );
  }

  // Not authenticated: render Auth View (Inscription / Connexion / Mot de passe oublié)
  if (!currentUser) {
    return (
      <AuthView
        initialMessage={authSuccessMsg}
        onSuccess={() => setAuthSuccessMsg('')}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100 flex flex-col font-sans selection:bg-cyan-500 selection:text-black">
      {/* Offline Mode Banner */}
      {!isOnline && (
        <div className="bg-amber-600/90 text-white text-xs font-semibold px-3 py-1.5 text-center flex items-center justify-center gap-1.5 sticky top-0 z-50">
          <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
          <span>Mode Hors-ligne actif · Vos scores et parties sont mis en cache localement (PWA).</span>
        </div>
      )}

      {/* Requirement 4: Email Verification Banner (non-blocking) */}
      {!isEmailVerified && (
        <div className="bg-gradient-to-r from-blue-950 via-cyan-950 to-blue-950 border-b border-cyan-500/40 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2 sticky top-0 z-45">
          <div className="flex items-center gap-2 text-slate-200 min-w-0">
            <Mail className="w-4 h-4 text-cyan-400 shrink-0" />
            <span className="truncate">
              <strong>Vérifie ton e-mail :</strong> Un lien de confirmation a été envoyé à <em>{currentUser.email}</em>.
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {resendSuccess && (
              <span className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Envoyé !
              </span>
            )}

            <button
              onClick={handleResendVerificationEmail}
              disabled={resendCooldown > 0}
              className="px-2.5 py-1 rounded-lg text-[11px] font-display font-bold bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1"
              title="Renvoyer l'e-mail de vérification (1 fois par minute)"
            >
              <Send className="w-3 h-3" />
              <span>{resendCooldown > 0 ? `Renvoyer (${resendCooldown}s)` : "Renvoyer l'e-mail"}</span>
            </button>

            <button
              onClick={handleCheckEmailVerified}
              className="p-1 rounded-lg text-slate-400 hover:text-white bg-slate-800/80 hover:bg-slate-700 transition"
              title="Vérifier si l'e-mail a été validé"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Header (Suppressed during active immersive gameplay) */}
      {!activeGame && (
        <Header
          userProfile={userProfile}
          playerCount={opponents.length + 1}
          onOpenPWAInfo={() => setShowPWAInfo(true)}
          onResetTokens={handleResetTokens}
        />
      )}

      {/* Main View Router */}
      <main className="flex-1 w-full max-w-md mx-auto">
        {activeOnlineChessInvite ? (
          activeOnlineChessInvite.game === 'connect4' ? (
            <OnlineConnect4Game
              invite={activeOnlineChessInvite}
              currentUserId={currentUser.uid}
              currentUserPseudo={userProfile.username || 'Joueur'}
              theme={userProfile.theme || 'wood'}
              onChangeTheme={handleUpdateTheme}
              onQuitToLobby={() => {
                setActiveOnlineChessInvite(null);
                setOutgoingInvite(null);
                setCurrentTab('lobby');
              }}
            />
          ) : activeOnlineChessInvite.game === 'checkers' ? (
            <OnlineCheckersGame
              invite={activeOnlineChessInvite}
              currentUserId={currentUser.uid}
              currentUserPseudo={userProfile.username || 'Joueur'}
              theme={userProfile.theme || 'wood'}
              onChangeTheme={handleUpdateTheme}
              onQuitToLobby={() => {
                setActiveOnlineChessInvite(null);
                setOutgoingInvite(null);
                setCurrentTab('lobby');
              }}
            />
          ) : (
            <OnlineChessGame
              invite={activeOnlineChessInvite}
              currentUserId={currentUser.uid}
              currentUserPseudo={userProfile.username || 'Joueur'}
              theme={userProfile.theme || 'wood'}
              onChangeTheme={handleUpdateTheme}
              onQuitToLobby={() => {
                setActiveOnlineChessInvite(null);
                setOutgoingInvite(null);
                setCurrentTab('lobby');
              }}
            />
          )
        ) : activeGame ? (
          activeGame.gameType === 'chess' ? (
            <ChessGame
              opponent={activeGame.opponent}
              stake={activeGame.stake}
              level={(activeGame as any).level || 5}
              theme={userProfile.theme || 'wood'}
              onChangeTheme={handleUpdateTheme}
              onFinishGame={handleFinishGame}
              onQuit={() => {
                handleFinishGame('defeat', 'Abandon', 'Match concédé par le joueur.');
              }}
            />
          ) : activeGame.gameType === 'connect4' ? (
            <Connect4Game
              theme={userProfile.theme || 'wood'}
              onChangeTheme={handleUpdateTheme}
              onFinishGame={handleFinishGame}
              onQuit={() => {
                handleFinishGame('defeat', 'Abandon', "Entraînement abandonné par le joueur.");
              }}
            />
          ) : activeGame.gameType === 'checkers' ? (
            <CheckersGame
              variant={(activeGame as any).variant || 8}
              level={(activeGame as any).level || 5}
              theme={userProfile.theme || 'wood'}
              onChangeTheme={handleUpdateTheme}
              onFinishGame={handleFinishGame}
              onQuit={() => {
                handleFinishGame('defeat', 'Abandon', "Entraînement abandonné par le joueur.");
              }}
            />
          ) : (
            <TapRaceGame
              opponent={activeGame.opponent}
              stake={activeGame.stake}
              onFinishGame={handleFinishGame}
              onQuit={() => {
                if (confirm('Voulez-vous quitter le duel ?')) {
                  handleFinishGame('defeat', 'Abandon', 'Duel abandonné en cours de chrono.');
                }
              }}
            />
          )
        ) : (
          <>
            {currentTab === 'arena' && (
              <ArenaView
                userProfile={userProfile}
                opponents={opponents}
                resumableOpponentPseudo={
                  resumableMatch
                    ? currentUser.uid === resumableMatch.fromUid
                      ? resumableMatch.toPseudo
                      : resumableMatch.fromPseudo
                    : null
                }
                resumableLeftAtMs={resumableLeftAtMs}
                resumableLeftBy={resumableLeftBy}
                currentUserId={currentUser.uid}
                onResumeMatch={() => {
                  if (resumableMatch) {
                    setActiveOnlineChessInvite(resumableMatch);
                  }
                }}
                onResignActiveMatch={() => {
                  setBannerResignError('');
                  setShowBannerResignConfirm(true);
                }}
                onClaimVictory={handleClaimVictoryFromBanner}
                onOpenChallenge={(opp, gameType) => handleOpenChallenge(opp, gameType, 'invite')}
                onStartTraining={handleStartTraining}
                onGoToLobby={() => setCurrentTab('lobby')}
              />
            )}

            {currentTab === 'lobby' && (
              <LobbyView
                currentUserId={currentUser.uid}
                hasPendingInvite={outgoingInvite?.status === 'pending'}
                hasActiveChessMatch={hasActiveChessMatch}
                resumableOpponentPseudo={
                  resumableMatch
                    ? currentUser.uid === resumableMatch.fromUid
                      ? resumableMatch.toPseudo
                      : resumableMatch.fromPseudo
                    : null
                }
                resumableLeftAtMs={resumableLeftAtMs}
                resumableLeftBy={resumableLeftBy}
                onResumeMatch={() => {
                  if (resumableMatch) {
                    setActiveOnlineChessInvite(resumableMatch);
                  }
                }}
                onResignActiveMatch={() => {
                  setBannerResignError('');
                  setShowBannerResignConfirm(true);
                }}
                onClaimVictory={handleClaimVictoryFromBanner}
                onOpenChallenge={(opp, gameType) => handleOpenChallenge(opp, gameType, 'invite')}
              />
            )}

            {currentTab === 'history' && (
              <HistoryView
                matchHistory={[...onlineMatchHistory, ...localMatchHistory].sort(
                  (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
                )}
                onDeleteMatch={handleDeleteMatch}
                onClearHistory={handleClearHistory}
              />
            )}

            {currentTab === 'profile' && (
              <ProfileView
                userProfile={userProfile}
                userEmail={currentUser.email || undefined}
                onUpdateUsername={handleUpdateUsername}
                onUpdatePhoto={handleUpdatePhoto}
                onResetTokens={handleResetTokens}
                onChangePassword={handleChangePassword}
                onChangeTheme={handleUpdateTheme}
                onSignOut={handleSignOut}
              />
            )}
          </>
        )}
      </main>

      {/* Bottom Navigation (Hidden during active match) */}
      {!activeGame && !activeOnlineChessInvite && !activeMatchId && (
        <BottomNav
          currentTab={currentTab}
          onSelectTab={(tab) => setCurrentTab(tab)}
        />
      )}

      {/* Flow Modals */}
      <ChallengeModal
        isOpen={!!challengeTarget}
        opponent={challengeTarget?.opponent || null}
        initialGameType={challengeTarget?.gameType || 'chess'}
        userTokens={userProfile.tokens}
        isInviteMode={challengeTarget?.mode === 'invite'}
        isSubmitting={isSubmittingInvite}
        errorMessage={inviteSubmitError}
        onCancel={() => {
          if (!isSubmittingInvite) {
            setChallengeTarget(null);
            setInviteSubmitError('');
          }
        }}
        onConfirm={handleConfirmChallenge}
      />

      <OutgoingInviteModal
        invite={outgoingInvite}
        timedOut={outgoingTimedOut}
        remainingSeconds={outgoingRemainingSeconds}
        isCancelling={isCancellingInvite}
        errorMessage={outgoingCancelError}
        onCancelInvite={handleCancelOutgoingInvite}
        onClose={() => {
          setOutgoingInvite(null);
          setOutgoingTimedOut(false);
          setOutgoingCancelError('');
        }}
      />

      <IncomingInviteModal
        invite={activeIncomingInvite}
        acceptedMessage={incomingAcceptedMsg}
        closedNotice={incomingClosedNotice}
        isResponding={isRespondingInvite}
        errorMessage={incomingError}
        onAccept={handleAcceptIncomingInvite}
        onDecline={handleDeclineIncomingInvite}
        onDismissNotice={() => {
          setIncomingAcceptedMsg(null);
          setIncomingClosedNotice(null);
          setIncomingError('');
        }}
      />

      <ResignConfirmModal
        isOpen={showBannerResignConfirm}
        isSubmitting={isBannerResigning}
        errorMessage={bannerResignError}
        onConfirmResign={handleConfirmBannerResign}
        onContinuePlaying={() => {
          if (!isBannerResigning) {
            setShowBannerResignConfirm(false);
            setBannerResignError('');
          }
        }}
      />

      <MatchResultModal
        isOpen={!!completedMatchRecord}
        matchRecord={completedMatchRecord}
        onRematch={handleRematch}
        onViewHistory={() => {
          setCompletedMatchRecord(null);
          setCurrentTab('history');
        }}
        onClose={() => setCompletedMatchRecord(null)}
      />

      <PWAInstallModal
        isOpen={showPWAInfo}
        onClose={() => setShowPWAInfo(false)}
      />
    </div>
  );
}
