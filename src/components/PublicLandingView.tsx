import { PublicProPriceNotice } from './ProPriceNotice';
import React, { useEffect, useState } from 'react';
import { 
  CheckCircle2, 
  Sparkles, 
  ArrowRight, 
  ShieldCheck, 
  Mail, 
  Lock, 
  User as UserIcon, 
  Tv, 
  LogIn,
  AlertCircle
} from 'lucide-react';
import gommarLogo from '../assets/images/gommar_logo.jpg';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { AuthModal } from './AuthModal';
import { visitorFunnelCopy } from '../i18n/visitorFunnelCopy';

const registrationCopy = {
  de: {
    title: 'Kostenloses Konto erstellen',
    subtitle: 'Erstelle deinen sicheren Zugang zur GOM-MAR Academy. Wir senden dir anschließend eine Bestätigungs-E-Mail zur Freischaltung.',
    firstName: 'Vorname *',
    firstNamePlaceholder: 'z. B. Sarah',
    lastName: 'Nachname',
    lastNamePlaceholder: 'z. B. Lindemann',
    email: 'Deine E-Mail-Adresse *',
    password: 'Passwort wählen * (mind. 6 Zeichen)',
    passwordPlaceholder: 'Mindestens 6 Zeichen',
    niche: 'Deine Wunsch-Nische',
    submitting: 'Registrierung läuft...',
    submit: '🚀 Kostenlos registrieren & Bestätigungslink anfordern',
    security: 'Sichere Firebase-Authentifizierung • Datenschutzbewusst umgesetzt',
    login: 'Du hast bereits ein Konto? Hier anmelden →',
    firstNameError: 'Bitte gib deinen Vornamen ein.',
    emailError: 'Bitte gib eine gültige E-Mail-Adresse ein.',
    passwordError: 'Das Passwort muss mindestens 6 Zeichen lang sein.',
    registrationError: 'Registrierung fehlgeschlagen.',
  },
  en: {
    title: 'Create a free account',
    subtitle: 'Create your secure access to the GOM-MAR Academy. We will then send you a confirmation email to activate your account.',
    firstName: 'First name *',
    firstNamePlaceholder: 'e.g. Sarah',
    lastName: 'Last name',
    lastNamePlaceholder: 'e.g. Lindemann',
    email: 'Your email address *',
    password: 'Choose a password * (at least 6 characters)',
    passwordPlaceholder: 'At least 6 characters',
    niche: 'Your preferred niche',
    submitting: 'Registering...',
    submit: '🚀 Register for free & request confirmation link',
    security: 'Secure Firebase authentication • Implemented with privacy in mind',
    login: 'Already have an account? Sign in here →',
    firstNameError: 'Please enter your first name.',
    emailError: 'Please enter a valid email address.',
    passwordError: 'The password must be at least 6 characters long.',
    registrationError: 'Registration failed.',
  },
  pl: {
    title: 'Utwórz bezpłatne konto',
    subtitle: 'Utwórz bezpieczny dostęp do GOM-MAR Academy. Następnie wyślemy Ci wiadomość e-mail z linkiem potwierdzającym.',
    firstName: 'Imię *',
    firstNamePlaceholder: 'np. Sarah',
    lastName: 'Nazwisko',
    lastNamePlaceholder: 'np. Lindemann',
    email: 'Twój adres e-mail *',
    password: 'Wybierz hasło * (min. 6 znaków)',
    passwordPlaceholder: 'Co najmniej 6 znaków',
    niche: 'Wybrana nisza',
    submitting: 'Trwa rejestracja...',
    submit: '🚀 Zarejestruj się bezpłatnie i poproś o link potwierdzający',
    security: 'Bezpieczne uwierzytelnianie Firebase • Z poszanowaniem prywatności',
    login: 'Masz już konto? Zaloguj się tutaj →',
    firstNameError: 'Podaj swoje imię.',
    emailError: 'Podaj prawidłowy adres e-mail.',
    passwordError: 'Hasło musi mieć co najmniej 6 znaków.',
    registrationError: 'Rejestracja nie powiodła się.',
  },
} as const;

const introductionCopy = {
  de: { heading: 'GOM-MAR Academy kennenlernen', title: 'Einführung in die GOM-MAR Academy', hint: 'Ton einschalten und die Academy kurz kennenlernen.', fallback: 'Einführungsvideo öffnen' },
  en: { heading: 'Discover GOM-MAR Academy', title: 'Introduction to GOM-MAR Academy', hint: 'Turn on the sound for a short introduction to the Academy.', fallback: 'Open introduction video' },
  pl: { heading: 'Poznaj GOM-MAR Academy', title: 'Wprowadzenie do GOM-MAR Academy', hint: 'Włącz dźwięk i poznaj krótko Academy.', fallback: 'Otwórz film wprowadzający' },
} as const;

interface PublicLandingViewProps {
  onCancelToMemberArea?: () => void;
  onOpenLegal?: (tab: 'imprint' | 'privacy' | 'cookies') => void;
}

export const PublicLandingView: React.FC<PublicLandingViewProps> = ({
  onCancelToMemberArea,
  onOpenLegal,
}) => {
  const { register, login, error: authError, clearError } = useAuth();
  const { language, setLanguage } = useLanguage();
  const copy = registrationCopy[language];
  const funnel = visitorFunnelCopy[language];
  useEffect(() => {
    const previousTitle = document.title;
    document.title = funnel.pageTitle;
    return () => { document.title = previousTitle; };
  }, [funnel.pageTitle]);
  const introduction = introductionCopy[language];
  const introductionVideo = `/media/gom-mar-einfuehrung-${language}.mp4`;
  const introductionPoster = `/media/gom-mar-einfuehrung-${language}.jpg`;

  // Form inputs
  const [firstName, setFirstName] = useState<string>('');
  const [lastName, setLastName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [selectedNiche, setSelectedNiche] = useState<string>('Faceless Content & Reels');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [localError, setLocalError] = useState<string>('');

  // Auth modal toggle for direct login
  const [showLoginModal, setShowLoginModal] = useState<boolean>(false);

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    clearError();

    const trimmedEmail = email.trim();
    const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();

    if (!firstName.trim()) {
      setLocalError(copy.firstNameError);
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setLocalError(copy.emailError);
      return;
    }
    if (!password || password.length < 6) {
      setLocalError(copy.passwordError);
      return;
    }

    setIsSubmitting(true);
    try {
      await register(trimmedEmail, password, fullName || undefined);
      // Firebase state will automatically switch to AUTHENTICATED_NOT_VERIFIED and prompt email verification
    } catch (err: any) {
      setLocalError(err?.message || copy.registrationError);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans pb-20 selection:bg-emerald-500 selection:text-slate-950">
      {/* Top Header Navigation for Visitors */}
      <header className="border-b border-slate-800/80 bg-slate-900/80 backdrop-blur-md sticky top-0 z-40 px-4 lg:px-8 py-3.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white border border-slate-700/80 p-0.5 overflow-hidden flex items-center justify-center shrink-0 shadow-lg shadow-indigo-500/10">
              <img 
                src={gommarLogo} 
                alt="GOM-MAR Academy" 
                className="w-full h-full object-contain rounded-xl"
                referrerPolicy="no-referrer"
              />
            </div>
            <div>
              <span className="font-extrabold text-white text-lg tracking-tight">
                GOM-MAR <span className="text-indigo-400">Academy</span>
              </span>
              <p className="text-[10px] text-slate-400 font-medium">{funnel.pageSubtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => setShowLoginModal(true)}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-white transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <LogIn className="w-3.5 h-3.5 text-emerald-400" />
              <span>{funnel.memberLogin}</span>
            </button>

            {onCancelToMemberArea && (
              <button
                onClick={onCancelToMemberArea}
                className="hidden sm:inline-block px-3 py-1.5 rounded-xl bg-slate-800/60 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-300 transition-colors cursor-pointer"
              >
                {funnel.closePreview}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Container */}
      <div className="max-w-5xl mx-auto px-4 pt-8 sm:pt-12 space-y-12">
        {/* HERO SECTION & VSL */}
        <div className="space-y-10 animate-fadeIn">
          {/* Hero Header */}
          <div className="text-center space-y-4 max-w-3xl mx-auto">
            <a href="#register-form" className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-extrabold tracking-wide uppercase transition-colors hover:bg-emerald-500/20 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-400">
              <Sparkles className="w-4 h-4 text-emerald-400 animate-spin" />
              <span>{funnel.badge}</span>
            </a>

            <h1 className="text-2xl sm:text-4xl md:text-5xl font-black text-white tracking-tight leading-tight">
              {funnel.headlineBefore} <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-400">{funnel.headlineHighlight}</span> {funnel.headlineAfter}
            </h1>

            <p className="text-sm sm:text-base text-slate-300 max-w-2xl mx-auto leading-relaxed font-medium">
              {funnel.introBefore} <strong className="text-white">GOM-MAR Academy</strong>{funnel.introAfter}
            </p>

          </div>

          {/* Academy introduction video */}
          <div className="max-w-4xl mx-auto space-y-3 text-center">
            <div className="flex items-center justify-center gap-2 text-sm font-bold text-emerald-400">
              <Tv className="w-4 h-4" />
              <span>{introduction.heading}</span>
            </div>
            <div className="grid grid-cols-3 gap-2" aria-label="Sprache / Language / Język">
              {([
                ['de', 'Deutsch'],
                ['en', 'English'],
                ['pl', 'Polski'],
              ] as const).map(([code, label]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLanguage(code)}
                  aria-pressed={language === code}
                  className={`rounded-xl border px-2 py-2 text-xs font-bold transition-colors ${
                    language === code
                      ? 'border-emerald-400 bg-emerald-500 text-slate-950'
                      : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-emerald-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="relative aspect-video bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-2xl shadow-emerald-500/10">
              <video
                key={language}
                className="absolute inset-0 h-full w-full"
                src={introductionVideo}
                poster={introductionPoster}
                aria-label={introduction.title}
                controls
                playsInline
                preload="none"
              >
                <a href={introductionVideo}>{introduction.fallback}</a>
              </video>
            </div>
            <p className="text-xs text-slate-400">
              {introduction.hint}
            </p>
          </div>

          <PublicProPriceNotice />

          {/* REAL FIREBASE REGISTRATION CARD */}
          <div id="register-form" className="max-w-xl mx-auto bg-slate-900 border border-emerald-500/30 rounded-3xl p-6 sm:p-8 space-y-6 shadow-2xl relative overflow-hidden scroll-mt-20">
            <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/10 rounded-full blur-2xl pointer-events-none" />

            <div className="space-y-2 text-center">
              <h3 className="text-xl font-bold text-white flex items-center justify-center gap-2">
                <Mail className="w-5 h-5 text-emerald-400" />
                <span>{copy.title}</span>
              </h3>
              <p className="text-xs text-slate-300">
                {copy.subtitle}
              </p>
            </div>


            {(localError || authError) && (
              <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-start gap-2 animate-fadeIn">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{localError || authError}</span>
              </div>
            )}

            <form onSubmit={handleRegisterSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-bold mb-1.5">
                    {copy.firstName}
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                    <input
                      type="text"
                      required
                      placeholder={copy.firstNamePlaceholder}
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-emerald-400 transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-300 font-bold mb-1.5">
                    {copy.lastName}
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                    <input
                      type="text"
                      placeholder={copy.lastNamePlaceholder}
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-emerald-400 transition-colors"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1.5">
                  {copy.email}
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    type="email"
                    required
                    placeholder={funnel.emailPlaceholder}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-emerald-400 transition-colors"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1.5">
                  {copy.password}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder={copy.passwordPlaceholder}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-emerald-400 transition-colors"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1.5">
                  {copy.niche}
                </label>
                <select
                  value={selectedNiche}
                  onChange={(e) => setSelectedNiche(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-emerald-400 transition-colors"
                >
                  <option value="Faceless Content & Reels">{funnel.nicheFaceless}</option>
                  <option value="Digital Products & E-Books">{funnel.nicheProducts}</option>
                  <option value="High-Ticket Affiliate Marketing">{funnel.nicheAffiliate}</option>
                  <option value="SaaS & KI Dienstleistungen">{funnel.nicheServices}</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-black text-sm shadow-xl shadow-emerald-500/25 hover:scale-[1.02] active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <span>{isSubmitting ? copy.submitting : copy.submit}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] text-slate-400 pt-2 border-t border-slate-800/80">
              <span className="flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                {copy.security}
              </span>
            </div>

            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => setShowLoginModal(true)}
                className="text-xs text-indigo-400 hover:text-indigo-300 font-bold transition-colors cursor-pointer"
              >
                {copy.login}
              </button>
            </div>
          </div>
        </div>

        {/* Feature Highlights Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-6">
          <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-5 space-y-2">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>{funnel.masterclassTitle}</span>
            </h4>
            <p className="text-xs text-slate-400">
              {funnel.masterclassDescription}
            </p>
          </div>

          <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-5 space-y-2">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>{funnel.emailTitle}</span>
            </h4>
            <p className="text-xs text-slate-400">
              {funnel.emailDescription}
            </p>
          </div>

          <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-5 space-y-2">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>{funnel.companionTitle}</span>
            </h4>
            <p className="text-xs text-slate-400">
              {funnel.companionDescription}
            </p>
          </div>
        </div>

        {/* Footer Legal Links */}
        <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-slate-500 pt-8 border-t border-slate-900">
          <button
            type="button"
            onClick={() => onOpenLegal?.('imprint')}
            className="hover:text-slate-300 transition-colors cursor-pointer"
          >
            {funnel.imprint}
          </button>
          <span>•</span>
          <button
            type="button"
            onClick={() => onOpenLegal?.('privacy')}
            className="hover:text-slate-300 transition-colors cursor-pointer"
          >
            {funnel.privacy}
          </button>
          <span>•</span>
          <button
            type="button"
            onClick={() => onOpenLegal?.('cookies')}
            className="hover:text-slate-300 transition-colors cursor-pointer"
          >
            {funnel.cookies}
          </button>
          <span>•</span>
          <a href="/terms/" className="hover:text-slate-300 transition-colors">{funnel.terms}</a>
          <span>•</span>
          <a href="/withdrawal/" className="rounded-lg bg-indigo-600 px-3 py-2 font-semibold text-white hover:bg-indigo-500">{funnel.withdrawal}</a>
        </div>
      </div>

      {/* Direct Login Modal */}
      <AuthModal
        isOpen={showLoginModal}
        onClose={() => setShowLoginModal(false)}
        initialMode="login"
      />
    </div>
  );
};
