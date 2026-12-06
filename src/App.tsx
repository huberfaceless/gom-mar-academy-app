import { memberConsentDestination } from './utils/memberConsentInvitation';
import React, { lazy, Suspense, useState, useEffect } from 'react';
import { UserProfile, Campaign, StudentRecord, Stage, Lesson, AcademyTier } from './types';
import { 
  loadUserProfile, 
  saveUserProfile, 
  loadCampaigns as loadLegacyCampaigns,
  saveCampaigns as saveLegacyCampaigns,
  calculateLevelAndTitle,
  loadStudents,
  addOrUpdateStudentRecord,
  loadAcademyStages,
  saveAcademyStages,
  resetAcademyStagesToDefault
} from './utils/storage';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { VisitorAccessGateModal } from './components/VisitorAccessGateModal';
import { FragGommarDrawer } from './components/FragGommarDrawer';
import { CelebrationModal } from './components/CelebrationModal';
import { MembershipAccessModal } from './components/MembershipAccessModal';
import { BottomNav } from './components/BottomNav';
import { Footer } from './components/Footer';
import { LegalModal, LegalDocType } from './components/LegalModal';
import { useAuth } from './context/AuthContext';
import { EmailVerificationView } from './components/EmailVerificationView';
import { AuthModal } from './components/AuthModal';
import { CheckCircle2, Loader2, X } from 'lucide-react';
import gommarLogo from './assets/images/gommar_logo.jpg';
import { useLanguage } from './context/LanguageContext';
import { unlockNextAcademyStage } from './utils/academyProgress';
import type { CurriculumOverride } from './utils/academyCurriculum';
import {
  canAccessView,
  getAcademyStageLimit,
  requiredTierForView,
  resolveMembershipClaims,
  isMembershipResolvedForUser,
} from './utils/membershipAccess';
import { loadEmailCampaigns, saveEmailCampaigns } from './services/emailCampaignsService';
import { loadCompletedProCheckout } from './services/stripePaymentService';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { setBrowserErrorView } from './services/browserErrorMonitoring';

const DashboardView = lazy(() => import('./components/DashboardView').then((module) => ({ default: module.DashboardView })));
const AcademyView = lazy(() => import('./components/AcademyView').then((module) => ({ default: module.AcademyView })));
const AdminDashboardView = lazy(() => import('./components/AdminDashboardView').then((module) => ({ default: module.AdminDashboardView })));
const EmailAutomationView = lazy(() => import('./components/EmailAutomationView').then((module) => ({ default: module.EmailAutomationView })));
const ToolboxView = lazy(() => import('./components/ToolboxView').then((module) => ({ default: module.ToolboxView })));
const ProgressView = lazy(() => import('./components/ProgressView').then((module) => ({ default: module.ProgressView })));
const ProfileView = lazy(() => import('./components/ProfileView').then((module) => ({ default: module.ProfileView })));
const SettingsView = lazy(() => import('./components/SettingsView').then((module) => ({ default: module.SettingsView })));
const PublicLandingView = lazy(() => import('./components/PublicLandingView').then((module) => ({ default: module.PublicLandingView })));
const PublicationCalendarView = lazy(() => import('./components/PublicationCalendarView').then(module => ({ default: module.PublicationCalendarView })));
const ContentEngineView = lazy(() => import('./components/ContentEngine/ContentEngineView').then((module) => ({ default: module.ContentEngineView })));

function ViewLoadingFallback() {
  const { t } = useLanguage();
  return (
    <div className="flex min-h-48 items-center justify-center gap-3 text-sm font-semibold text-indigo-300">
      <Loader2 className="h-5 w-5 animate-spin" />
      <span>{t('app.loading')}</span>
    </div>
  );
}

export default function App() {
  const { user: firebaseUser, loading: authLoading, authState } = useAuth();
  const { language, t } = useLanguage();

  const [user, setUser] = useState<UserProfile>(() => {
    const loaded = loadUserProfile();
    return { ...loaded, tier: 'FREE', role: 'member' };
  });
  const [resolvedMembershipUid, setResolvedMembershipUid] = useState<string | null>(null);
  const [checkoutNotice, setCheckoutNotice] = useState<{ status: 'success' | 'processing'; email: string } | null>(null);

  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [campaignsError, setCampaignsError] = useState<string | null>(null);
  const [isLoadingCampaigns, setIsLoadingCampaigns] = useState(false);
  const [legacyCampaignState] = useState(() => ({
    campaigns: loadLegacyCampaigns(),
    ownerEmail: loadUserProfile().email.trim().toLowerCase(),
  }));
  const [stages, setStages] = useState<Stage[]>(loadAcademyStages());
  const [students, setStudents] = useState<StudentRecord[]>(loadStudents());

  useEffect(() => {
    if (!firebaseUser?.emailVerified) {
      setStages(loadAcademyStages());
      return;
    }
    if (resolvedMembershipUid !== firebaseUser.uid) return;
    let cancelled = false;
    void firebaseUser.getIdToken(true)
      .then((token) => fetch(`/api/academy/stages?language=${language}`, { headers: { Authorization: `Bearer ${token}` } }))
      .then(async (response) => {
        const result = await response.json() as { stages?: Stage[]; access?: { tier: AcademyTier; isAdmin: boolean } };
        if (!response.ok) throw new Error('Curriculum konnte nicht geladen werden.');
        if (!cancelled && result.stages && result.access) {
          setStages(result.stages);
          setUser((previous) => {
            const updated = { ...previous, tier: result.access!.tier, role: result.access!.isAdmin ? 'admin' as const : 'member' as const };
            saveUserProfile(updated);
            return updated;
          });
        }
      })
      .catch((error) => console.error(error));
    return () => { cancelled = true; };
  }, [firebaseUser, language, resolvedMembershipUid]);

  useEffect(() => {
    const canLoadCampaigns = Boolean(firebaseUser?.emailVerified)
      && canAccessView('email', user.tier, user.role);
    if (!canLoadCampaigns) {
      setCampaigns([]);
      setCampaignsError(null);
      setIsLoadingCampaigns(false);
      return;
    }

    let cancelled = false;
    setIsLoadingCampaigns(true);
    setCampaignsError(null);
    void loadEmailCampaigns()
      .then(async (remoteState) => {
        const currentEmail = firebaseUser?.email?.trim().toLowerCase() || '';
        const canMigrateLegacy = !remoteState.exists
          && legacyCampaignState.campaigns.length > 0
          && Boolean(currentEmail)
          && legacyCampaignState.ownerEmail === currentEmail;
        const storedCampaigns = canMigrateLegacy
          ? await saveEmailCampaigns(legacyCampaignState.campaigns)
          : remoteState.campaigns;
        if (!cancelled) {
          setCampaigns(storedCampaigns);
          saveLegacyCampaigns([]);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) setCampaignsError(error instanceof Error ? error.message : 'E-Mail-Kampagnen konnten nicht geladen werden.');
      })
      .finally(() => {
        if (!cancelled) setIsLoadingCampaigns(false);
      });
    return () => { cancelled = true; };
  }, [firebaseUser, legacyCampaignState, user.role, user.tier]);
  useEffect(() => {
    if (firebaseUser && resolvedMembershipUid === firebaseUser.uid
      && canAccessView('contentEngine', user.tier, user.role)
      && ['connected', 'error'].includes(new URLSearchParams(window.location.search).get('pinterest') || '')) {
      setActiveView('contentEngine');
    }
  }, [firebaseUser, resolvedMembershipUid, user.tier, user.role]);
  const [activeView, setActiveView] = useState<string>(() => typeof window !== 'undefined' && ['searchConsole', 'keywordPlanner'].some(key => new URLSearchParams(window.location.search).has(key)) ? 'contentEngine' : 'dashboard');
  useEffect(() => { setBrowserErrorView(activeView); }, [activeView]);
  const [membershipGate, setMembershipGate] = useState<{
    isOpen: boolean;
    mode: 'access' | 'change';
    requestedTier: AcademyTier;
  }>({ isOpen: false, mode: 'access', requestedTier: 'PRO' });

  // Auth modal toggle with mode support
  const [authModalState, setAuthModalState] = useState<{
    isOpen: boolean;
    mode: 'login' | 'register' | 'forgot_password';
  }>({
    isOpen: false,
    mode: 'register',
  });

  const [consentLinkHandled, setConsentLinkHandled] = useState(false);
  useEffect(() => {
    if (authLoading || consentLinkHandled || memberConsentDestination(window.location.search) !== 'profile') return;
    if (!firebaseUser) {
      setAuthModalState({ isOpen: true, mode: 'login' });
      return;
    }
    if (!firebaseUser.emailVerified || resolvedMembershipUid !== firebaseUser.uid) return;
    setAuthModalState((previous) => ({ ...previous, isOpen: false }));
    setActiveView('profile');
    setConsentLinkHandled(true);
  }, [authLoading, firebaseUser, resolvedMembershipUid, consentLinkHandled]);

  // Legal Modal State (Impressum, Datenschutz, Cookies)
  const [isLegalModalOpen, setIsLegalModalOpen] = useState<boolean>(false);
  const [legalModalDoc, setLegalModalDoc] = useState<LegalDocType>('imprint');

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('legal') === 'privacy') {
      setLegalModalDoc('privacy');
      setIsLegalModalOpen(true);
    }
  }, []);

  const handleOpenLegalModal = (docType: LegalDocType) => {
    setLegalModalDoc(docType);
    setIsLegalModalOpen(true);
  };

  // Deep linking state for Academy
  const [academyStageId, setAcademyStageId] = useState<number | undefined>(user.currentStageId || 1);
  const [academyLessonId, setAcademyLessonId] = useState<string | undefined>(user.currentLessonId || '1.1');
  const [toolboxCategory, setToolboxCategory] = useState<string | undefined>('content');

  // Frag GOM-MAR AI Assistant Drawer State
  const [isFragGommarOpen, setIsFragGommarOpen] = useState<boolean>(false);
  const [fragGommarInitialPrompt, setFragGommarInitialPrompt] = useState<string | undefined>(undefined);

  const [visibleMentorLesson, setVisibleMentorLesson] = useState<{ stageId: number; lessonId: string } | undefined>();
  const [mentorLessonContext, setMentorLessonContext] = useState<{ stageId: number; lessonId: string } | undefined>();

  // Celebration Modal State
  const [celebrationModal, setCelebrationModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    levelTitle?: string;
  }>({
    isOpen: false,
    title: '',
    message: '',
  });

  // Keep local user profile in sync with Firebase Auth User
  useEffect(() => {
    let cancelled = false;

    if (firebaseUser) {
      setResolvedMembershipUid(null);
      setActiveView((currentView) => (
        currentView === 'admin' || currentView === 'contentEngine' || currentView === 'publicationCalendar' ? 'dashboard' : currentView
      ));
      setUser((prev) => ({
        ...prev,
        email: firebaseUser.email || '',
        name: firebaseUser.displayName || 'GOM-MAR Mitglied',
        isRegistered: true,
        emailVerified: firebaseUser.emailVerified,
        tier: 'FREE',
        role: 'member',
      }));

      const checkoutCompleted = new URLSearchParams(window.location.search).get('checkout') === 'success';
      const checkoutSessionId = new URLSearchParams(window.location.search).get('session_id');
      void (async () => {
        const completedCheckout = checkoutCompleted && checkoutSessionId
          ? await loadCompletedProCheckout(checkoutSessionId).catch(() => null)
          : null;
        let tokenResult = await firebaseUser.getIdTokenResult(checkoutCompleted);
        if (checkoutCompleted) {
          for (let attempt = 0; attempt < 5; attempt += 1) {
            const membership = resolveMembershipClaims(tokenResult.claims, firebaseUser.email);
            if (membership.tier !== 'FREE' || cancelled) break;
            await new Promise(resolve => window.setTimeout(resolve, 1_500));
            tokenResult = await firebaseUser.getIdTokenResult(true);
          }
          const url = new URL(window.location.href);
          url.searchParams.delete('checkout');
          url.searchParams.delete('session_id');
          window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
        }
        if (cancelled) return;
        const membership = resolveMembershipClaims(tokenResult.claims, firebaseUser.email);
        if (completedCheckout) {
          setCheckoutNotice({
            status: membership.tier === 'FREE' ? 'processing' : 'success',
            email: completedCheckout.email,
          });
        }
        setUser((prev) => {
          const updated: UserProfile = {
            ...prev,
            email: firebaseUser.email || prev.email,
            name: firebaseUser.displayName || prev.name || 'GOM-MAR Mitglied',
            isRegistered: true,
            emailVerified: firebaseUser.emailVerified,
            tier: membership.tier,
            role: membership.role,
          };
          saveUserProfile(updated);
          return updated;
        });
        setResolvedMembershipUid(firebaseUser.uid);
      })().catch(() => {
        if (cancelled) return;
        setUser((prev) => {
          const updated: UserProfile = {
            ...prev,
            email: firebaseUser.email || prev.email,
            name: firebaseUser.displayName || prev.name || 'GOM-MAR Mitglied',
            isRegistered: true,
            emailVerified: firebaseUser.emailVerified,
            tier: 'FREE',
            role: 'member',
          };
          saveUserProfile(updated);
          return updated;
        });
        setResolvedMembershipUid(firebaseUser.uid);
      });
    } else {
      setResolvedMembershipUid(null);
      setActiveView((currentView) => (
        currentView === 'admin' || currentView === 'contentEngine' || currentView === 'publicationCalendar' ? 'dashboard' : currentView
      ));
      setUser((prev) => {
        const updated: UserProfile = {
          ...prev,
          isRegistered: false,
          emailVerified: false,
          tier: 'FREE',
          role: 'member',
        };
        saveUserProfile(updated);
        return updated;
      });
    }

    return () => {
      cancelled = true;
    };
  }, [firebaseUser]);

  // Calculate overall progress across all lessons in all modules
  const allLessons = stages.flatMap((s) => s.lessons);
  const totalTasksCount = allLessons.length;
  const completedTasksCount = user.completedTaskIds.length;
  const { level, title: levelTitle, progressPercent } = calculateLevelAndTitle(completedTasksCount, totalTasksCount);
  const academyStageLimit = getAcademyStageLimit(user.tier, user.role, stages.length);

  // Auto-sync level changes
  useEffect(() => {
    if (level !== user.level) {
      const updatedUser = { ...user, level };
      setUser(updatedUser);
      saveUserProfile(updatedUser);
    }
  }, [completedTasksCount]);

  // Handle Lesson Completion
  const handleCompleteLesson = (lessonId: string, stageId: number) => {
    if (stageId > academyStageLimit) {
      setMembershipGate({ isOpen: true, mode: 'access', requestedTier: 'PRO' });
      return;
    }

    let newCompleted = [...user.completedTaskIds];
    let isFirstCompletion = false;

    if (!newCompleted.includes(lessonId)) {
      newCompleted.push(lessonId);
      isFirstCompletion = true;
    }

    // Check if stage completed
    const stageObj = stages.find((s) => s.id === stageId);
    const stageCompleted = stageObj?.lessons.every((l) => newCompleted.includes(l.id));

    const unlockedStages = stageCompleted
      ? unlockNextAcademyStage(user.unlockedStageIds, stageId, academyStageLimit)
      : [...user.unlockedStageIds];

    // Badges update
    let badges = [...user.earnedBadges];
    if (stageCompleted && !badges.includes(`Etappe ${stageId} Meister`)) {
      badges.push(`Etappe ${stageId} Meister`);
    }

    const updatedUser: UserProfile = {
      ...user,
      completedTaskIds: newCompleted,
      unlockedStageIds: unlockedStages,
      currentStageId: stageCompleted && stageId < academyStageLimit ? stageId + 1 : stageId,
      earnedBadges: badges,
    };

    setUser(updatedUser);
    saveUserProfile(updatedUser);

    // Sync student record if registered in directory
    if (user.email) {
      addOrUpdateStudentRecord({
        name: user.name,
        email: user.email,
        completedLessonsCount: newCompleted.length,
        totalLessonsCount: totalTasksCount,
        progressPercent: Math.min(100, Math.round((newCompleted.length / totalTasksCount) * 100)),
        currentLessonId: lessonId,
        tier: user.tier,
      });
      setStudents(loadStudents());
    }

    if (isFirstCompletion) {
      setCelebrationModal({
        isOpen: true,
        title: stageCompleted
          ? t('celebration.stageTitle', { stage: stageId })
          : t('celebration.lessonTitle', { lesson: lessonId }),
        message: stageCompleted
          ? t('celebration.stageMessage', { stage: stageId })
          : t('celebration.lessonMessage'),
        levelTitle: level > user.level ? t('celebration.levelUp', { level: levelTitle }) : undefined,
      });
    }
  };

  const handleUpdateCampaigns = async (updatedCampaigns: Campaign[]) => {
    setCampaignsError(null);
    const storedCampaigns = await saveEmailCampaigns(updatedCampaigns);
    setCampaigns(storedCampaigns);
  };

  const handleUpdateStages = async (newStages: Stage[]) => {
    if (!firebaseUser) throw new Error('Die Firebase-Anmeldung ist abgelaufen.');
    const previousLessons = new Map<string, Lesson>(stages.flatMap((stage) => stage.lessons.map((lesson) => [lesson.id, lesson] as [string, Lesson])));
    const nextLessons = new Map<string, Lesson>(newStages.flatMap((stage) => stage.lessons.map((lesson) => [lesson.id, lesson] as [string, Lesson])));
    const changes: CurriculumOverride[] = newStages.flatMap((stage) => stage.lessons
      .filter((lesson) => JSON.stringify(previousLessons.get(lesson.id)) !== JSON.stringify(lesson))
      .map((lesson) => ({ lessonId: lesson.id, stageId: stage.id, deleted: false, lesson })));
    for (const [lessonId, lesson] of previousLessons) {
      if (!nextLessons.has(lessonId)) changes.push({ lessonId, stageId: lesson.stageId, deleted: true });
    }
    const token = await firebaseUser.getIdToken();
    for (const change of changes) {
      const response = await fetch(`/api/admin/curriculum/lessons/${encodeURIComponent(change.lessonId)}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(change),
      });
      if (!response.ok) throw new Error((await response.json() as { error?: string }).error || 'Lektion konnte nicht gespeichert werden.');
    }
    setStages(newStages);
    saveAcademyStages(newStages);
  };

  const handleResetStages = async () => {
    if (!firebaseUser) throw new Error('Die Firebase-Anmeldung ist abgelaufen.');
    const token = await firebaseUser.getIdToken();
    const response = await fetch('/api/admin/curriculum-overrides', { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) throw new Error((await response.json() as { error?: string }).error || 'Curriculum konnte nicht zurückgesetzt werden.');
    resetAcademyStagesToDefault();
    const refreshed = await fetch(`/api/academy/stages?language=${language}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!refreshed.ok) throw new Error('Curriculum konnte nicht neu geladen werden.');
    setStages((await refreshed.json() as { stages: Stage[] }).stages);
  };

  const handleRestoreLesson = async (lessonId: string) => {
    if (!firebaseUser) throw new Error('Die Firebase-Anmeldung ist abgelaufen.');
    const token = await firebaseUser.getIdToken();
    const response = await fetch(`/api/admin/curriculum/lessons/${encodeURIComponent(lessonId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new Error((await response.json() as { error?: string }).error || 'Die Originallektion konnte nicht wiederhergestellt werden.');
    const curriculumResponse = await fetch(`/api/academy/stages?language=${language}`, { headers: { Authorization: `Bearer ${token}` } });
    const result = await curriculumResponse.json() as { stages?: Stage[]; error?: string };
    if (!curriculumResponse.ok) throw new Error(result.error || 'Curriculum konnte nicht neu geladen werden.');
    const restoredStages = result.stages || [];
    setStages(restoredStages);
    saveAcademyStages(restoredStages);
  };

  const handleNavigate = (view: string, stageId?: number, lessonId?: string) => {
    if (!canAccessView(view, user.tier, user.role)) {
      setMembershipGate({
        isOpen: true,
        mode: 'access',
        requestedTier: requiredTierForView(view) || 'PREMIUM',
      });
      return;
    }

    setActiveView(view);
    if (stageId) setAcademyStageId(stageId);
    if (lessonId) setAcademyLessonId(lessonId);

    window.requestAnimationFrame(() => {
      if (window.matchMedia('(max-width: 767px)').matches) {
        document.getElementById('active-view-content')?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
        return;
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  };

  const handleNavigateToToolbox = (category?: string) => {
    if (!canAccessView('toolbox', user.tier, user.role)) {
      setMembershipGate({ isOpen: true, mode: 'access', requestedTier: 'PRO' });
      return;
    }
    setToolboxCategory(category);
    setActiveView('toolbox');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenFragGommar = (prompt?: string, context?: { stageId: number; lessonId: string }) => {
    setMentorLessonContext(context || (activeView === 'academy' ? visibleMentorLesson : undefined));
    setFragGommarInitialPrompt(prompt);
    setIsFragGommarOpen(true);
  };

  const handleResetProgress = () => {
    localStorage.clear();
    window.location.reload();
  };

  // Current active stage & lesson titles for Frag GOM-MAR context
  const currentStageObj = stages.find((s) => s.id === (mentorLessonContext?.stageId || user.currentStageId || 1));
  const currentLessonObj = currentStageObj?.lessons.find((l) => l.id === (mentorLessonContext?.lessonId || user.currentLessonId || '1.1'));

  // Theme styling helper
  const themeClass = user.theme === 'cyber-slate'
    ? 'bg-slate-900 text-slate-100'
    : user.theme === 'deep-indigo'
    ? 'bg-zinc-950 text-purple-100'
    : user.theme === 'clean-light'
    ? 'bg-slate-100 text-slate-900'
    : 'bg-slate-950 text-slate-100';

  // Check if visitor is unauthenticated
  const isNotAuthenticated = !firebaseUser;
  const isEmailNotVerified = Boolean(firebaseUser && !firebaseUser.emailVerified);
  const isMembershipResolving = !isMembershipResolvedForUser(firebaseUser?.uid, resolvedMembershipUid);

  // Never render account-specific navigation while the current Firebase role is unresolved.
  if (authLoading || isMembershipResolving) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-white border border-slate-700 p-1 shadow-xl overflow-hidden flex items-center justify-center animate-pulse">
          <img 
            src={gommarLogo} 
            alt="GOM-MAR Academy" 
            className="w-full h-full object-contain rounded-xl"
            referrerPolicy="no-referrer"
          />
        </div>
        <div className="flex items-center gap-2 text-indigo-400 font-bold text-sm">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span>GOM-MAR Academy wird initialisiert...</span>
        </div>
      </div>
    );
  }

  // If user is authenticated in Firebase but has NOT verified their email yet
  if (isEmailNotVerified) {
    return (
      <div className={`min-h-screen ${themeClass} flex flex-col font-sans selection:bg-emerald-500 selection:text-slate-950 transition-colors duration-300 relative`}>
        <Header
          user={user}
          onOpenFragGommar={handleOpenFragGommar}
          onNavigate={handleNavigate}
          activeView={activeView}
        />
        <main className="flex-1 max-w-4xl mx-auto w-full p-4 lg:p-8 flex items-center justify-center">
          <EmailVerificationView 
            onVerificationSuccess={() => {
              setActiveView(memberConsentDestination(window.location.search));
            }} 
          />
        </main>
        <Footer 
          theme={user.theme} 
          onOpenLegal={handleOpenLegalModal} 
          onNavigate={handleNavigate}
          onOpenFragGommar={() => handleOpenFragGommar()}
        />
        <LegalModal
          isOpen={isLegalModalOpen}
          initialDoc={legalModalDoc}
          onClose={() => setIsLegalModalOpen(false)}
        />
      </div>
    );
  }

  return (
    <div className={`min-h-screen w-full max-w-full overflow-x-clip ${themeClass} flex flex-col font-sans selection:bg-emerald-500 selection:text-slate-950 transition-colors duration-300 relative`}>
      {/* Header */}
      <Header
        user={user}
        onOpenFragGommar={handleOpenFragGommar}
        onNavigate={handleNavigate}
        activeView={activeView}
      />

      {/* Main Container */}
      <div className={`flex-1 max-w-7xl w-full min-w-0 mx-auto flex items-start ${isNotAuthenticated && activeView !== 'landing' ? 'pointer-events-none select-none filter blur-[2px] opacity-70' : ''}`}>
        {/* Sidebar */}
        <Sidebar
          activeView={activeView}
          onNavigate={handleNavigate}
          progressPercent={progressPercent}
          completedTasksCount={completedTasksCount}
          totalTasksCount={totalTasksCount}
          onOpenFragGommar={() => handleOpenFragGommar()}
          userRole={user.role || 'member'}
          userTier={user.tier}
        />

        {/* Content View Area */}
        <main id="active-view-content" className="flex-1 scroll-mt-24 p-4 lg:p-8 w-full min-w-0">
          {checkoutNotice && (
            <div
              role="status"
              className="mb-6 flex items-start justify-between gap-4 rounded-2xl border border-emerald-300 bg-emerald-50 px-5 py-4 text-emerald-950 shadow-sm"
            >
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                <div>
                  <p className="font-black">
                    {language === 'de'
                      ? `Zahlung für ${checkoutNotice.email} erfolgreich`
                      : language === 'pl'
                        ? `Płatność dla ${checkoutNotice.email} zakończona pomyślnie`
                        : `Payment for ${checkoutNotice.email} successful`}
                  </p>
                  <p className="mt-1 text-sm text-emerald-800">
                    {checkoutNotice.status === 'success'
                      ? language === 'de' ? 'Deine PRO-Mitgliedschaft wurde freigeschaltet.' : language === 'pl' ? 'Twoje członkostwo PRO zostało aktywowane.' : 'Your PRO membership has been activated.'
                      : language === 'de' ? 'Deine PRO-Mitgliedschaft wird gerade freigeschaltet. Bitte lade die Seite in Kürze neu.' : language === 'pl' ? 'Twoje członkostwo PRO jest właśnie aktywowane. Odśwież stronę za chwilę.' : 'Your PRO membership is being activated. Please refresh the page shortly.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutNotice(null)}
                className="rounded-lg p-1 text-emerald-700 transition-colors hover:bg-emerald-100 hover:text-emerald-950"
                aria-label={language === 'de' ? 'Bestätigung schließen' : language === 'pl' ? 'Zamknij potwierdzenie' : 'Close confirmation'}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          )}
          <AppErrorBoundary key={activeView} view={activeView} language={language} onHome={() => handleNavigate('dashboard')}>
          <Suspense fallback={<ViewLoadingFallback />}>
          {activeView === 'dashboard' && (
            <DashboardView
              user={user}
              stages={stages}
              progressPercent={progressPercent}
              completedTasksCount={completedTasksCount}
              totalTasksCount={totalTasksCount}
              onNavigate={handleNavigate}
              onOpenFragGommar={handleOpenFragGommar}
              stageAccessLimit={academyStageLimit}
            />
          )}

          {activeView === 'contentEngine' && canAccessView('contentEngine', user.tier, user.role) && (
            <ContentEngineView isAdmin={user.role === 'admin'} onEmailCampaignImported={setCampaigns} />
          )}

          {activeView === 'publicationCalendar' && canAccessView('publicationCalendar', user.tier, user.role) && <PublicationCalendarView key={firebaseUser?.uid} />}

          {activeView === 'admin' && user.role === 'admin' && (
            <AdminDashboardView
              user={user}
              stages={stages}
              onUpdateStages={handleUpdateStages}
              onResetStages={handleResetStages}
              onRestoreLesson={handleRestoreLesson}
              onNavigate={handleNavigate}
            />
          )}

          {activeView === 'academy' && (
            <AcademyView
              user={user}
              stages={stages}
              initialStageId={academyStageId}
              initialLessonId={academyLessonId}
              onCompleteLesson={handleCompleteLesson}
              onNavigateToToolbox={handleNavigateToToolbox}
              onOpenFragGommar={handleOpenFragGommar}
              onLessonContextChange={setVisibleMentorLesson}
              stageAccessLimit={academyStageLimit}
              onBackToAdmin={() => handleNavigate('admin')}
            />
          )}

          {activeView === 'email' && canAccessView('email', user.tier, user.role) && (
            <EmailAutomationView
              campaigns={campaigns}
              onUpdateCampaigns={handleUpdateCampaigns}
              onNavigateToToolbox={handleNavigateToToolbox}
              onOpenFragGommar={handleOpenFragGommar}
              isAdmin={user.role === 'admin'}
              isLoadingCampaigns={isLoadingCampaigns}
              campaignsError={campaignsError}
              language={language}
            />
          )}

          {activeView === 'toolbox' && canAccessView('toolbox', user.tier, user.role) && (
            <ToolboxView
              initialCategory={toolboxCategory}
              onOpenFragGommar={handleOpenFragGommar}
            />
          )}

          {activeView === 'progress' && (
            <ProgressView
              user={user}
              completedTasksCount={completedTasksCount}
              totalTasksCount={totalTasksCount}
              progressPercent={progressPercent}
            />
          )}

          {activeView === 'profile' && (
            <ProfileView
              user={user}
              onUpdateUser={(u) => {
                setUser(u);
                saveUserProfile(u);
              }}
              progressPercent={progressPercent}
              completedTasksCount={completedTasksCount}
              onRequestTierChange={(requestedTier) => {
                setMembershipGate({ isOpen: true, mode: 'change', requestedTier });
              }}
            />
          )}

          {activeView === 'landing' && (
            <PublicLandingView
              onCancelToMemberArea={() => setActiveView('dashboard')}
              onOpenLegal={handleOpenLegalModal}
            />
          )}

          {activeView === 'settings' && (
            <SettingsView
              user={user}
              onUpdateUser={(u) => {
                setUser(u);
                saveUserProfile(u);
              }}
              onResetProgress={handleResetProgress}
            />
          )}
          </Suspense>
          </AppErrorBoundary>
        </main>
      </div>

      {/* 📜 Legal Footer (Impressum, Datenschutz, Cookie-Richtlinie) */}
      <Footer 
        theme={user.theme} 
        onOpenLegal={handleOpenLegalModal} 
        onNavigate={handleNavigate}
        onOpenFragGommar={() => handleOpenFragGommar()}
      />

      {/* ⚖️ Legal Modal (DSGVO Datenschutz, Impressum, Cookie-Einstellungen) */}
      <LegalModal
        isOpen={isLegalModalOpen}
        initialDoc={legalModalDoc}
        onClose={() => setIsLegalModalOpen(false)}
      />

      {/* 🔒 Visitor Access Lock Overlay Modal when unauthenticated */}
      {isNotAuthenticated && activeView !== 'landing' && (
        <VisitorAccessGateModal
          onOpenRegisterModal={() => setAuthModalState({ isOpen: true, mode: 'register' })}
          onOpenLoginModal={() => setAuthModalState({ isOpen: true, mode: 'login' })}
          onOpenLandingView={() => {
            setActiveView('landing');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}

      {/* Auth Modal */}
      <AuthModal
        isOpen={authModalState.isOpen}
        onClose={() => setAuthModalState((prev) => ({ ...prev, isOpen: false }))}
        initialMode={authModalState.mode}
      />

      {/* 🤖 Frag GOM-MAR AI Mentor Drawer */}
      <FragGommarDrawer
        isOpen={isFragGommarOpen}
        onClose={() => setIsFragGommarOpen(false)}
        user={mentorLessonContext ? { ...user, currentStageId: mentorLessonContext.stageId, currentLessonId: mentorLessonContext.lessonId } : user}
        initialPrompt={fragGommarInitialPrompt}
        currentStageTitle={currentStageObj?.title}
        currentLessonTitle={currentLessonObj?.title}
        onNavigate={handleNavigate}
      />

      {/* 🎉 Celebration Modal */}
      <CelebrationModal
        isOpen={celebrationModal.isOpen}
        onClose={() => setCelebrationModal((prev) => ({ ...prev, isOpen: false }))}
        title={celebrationModal.title}
        message={celebrationModal.message}
        levelTitle={celebrationModal.levelTitle}
      />

      <MembershipAccessModal
        isOpen={membershipGate.isOpen}
        mode={membershipGate.mode}
        currentTier={user.tier}
        requestedTier={membershipGate.requestedTier}
        onClose={() => setMembershipGate((prev) => ({ ...prev, isOpen: false }))}
        onOpenProfile={() => {
          setMembershipGate((prev) => ({ ...prev, isOpen: false }));
          setActiveView('profile');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* 📱 Mobile Bottom Navigation Bar */}
      <BottomNav
        activeView={activeView}
        onNavigate={handleNavigate}
        onOpenFragGommar={() => handleOpenFragGommar()}
        userRole={user.role || 'member'}
        userTier={user.tier}
      />
    </div>
  );
}
