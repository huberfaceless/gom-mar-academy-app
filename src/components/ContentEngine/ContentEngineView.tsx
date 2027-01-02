import { MarketingIndex } from './MarketingIndex';
import { createWeAreRealProject, WEAREREAL_TOPICS } from '../../utils/wearerealPromotion';
import { PinterestDesignPanel } from './PinterestDesignPanel';
import { YouTubeScriptTab } from './YouTubeScriptTab';
import { instagramPostsFor, youtubeVideosFor, appendSocialPins, appendYouTubeContent, assertGenerationSource, briefForSocial } from '../../utils/additionalSocialContent';
import { YouTubeCollectionTab } from './YouTubeCollectionTab';
import { WordPressPublishingDialog } from './WordPressPublishingDialog';
import type { Campaign } from '../../types';
import { EmailGeneratorTab } from './EmailGeneratorTab';
import { automaticWordPressPublication, wordpressSiteOrigin } from '../../utils/wordpressSites';
import { authenticatedFetch as wordpressFetch } from '../../services/authenticatedFetch';
import { resolveEditorialStrategy } from '../../utils/editorialStrategy';
import { ArticleCampaignModal } from './ArticleCampaignModal';
import { createArticleCampaign, attachCampaignSource, type CampaignArticle } from '../../utils/articleCampaign';
import { useContentHubCopy } from '../../i18n/useContentHubCopy';
import { readPinterestOAuthReturn } from '../../utils/pinterestOAuthReturn';
import React, { useState, useEffect, useRef } from 'react';
import { 
  Sparkles, 
  Layers, 
  FileText, 
  Pin, 
  Youtube, 
  Calendar, 
  Settings, 
  Plus, 
  ChevronRight, 
  Building2, 
  CheckCircle2, 
  AlertCircle, 
  Loader2, 
  ArrowRight,
  History,
  Trash2,
  ExternalLink,
  BookOpen,
  CloudCheck,
  Instagram,
  Mail
} from 'lucide-react';
import { 
  ProjectSettings, 
  CentralContentProject, 
  BlogArticle, 
  PinterestPin, 
  YouTubeVideoData, 
  YouTubeShort 
} from '../../types/contentEngine';
import { 
  loadAllProjectSettings, 
  saveAllProjectSettings, 
  loadAllContentProjects, 
  saveOrUpdateContentProject, 
  DEFAULT_VITAL50_PROJECT,
  createOnlineBusinessProject,
  createStarterProjects
} from '../../utils/contentStorage';
import { FirestoreContentService } from '../../services/firestoreContentService';
import { useAuth } from '../../context/AuthContext';
import { AIContentService } from '../../services/aiContentService';
import { ProjectSettingsModal } from './ProjectSettingsModal';
import { BriefEditorTab } from './BriefEditorTab';
import { BlogEditorTab } from './BlogEditorTab';
import { BlogArticleLibrary } from './BlogArticleLibrary';
import { createBlogArticleProject } from '../../utils/blogArticleProjects';
import { AffiliateLinkModal } from './AffiliateLinkModal';
import { PinterestPinsTab } from './PinterestPinsTab';
import { InstagramPostsTab } from './InstagramPostsTab';
import { ContentCalendarTab } from './ContentCalendarTab';
import { canUseContentProject } from '../../utils/contentProjectAccess';
import { selectContentProjectScope } from '../../utils/contentProjectSelection';

const SUGGESTED_TOPICS_VITAL50 = [
  'Bauchfett verlieren ab 50: Warum Diäten scheitern und was wirklich hilft',
  'Gelenkschmerzen natürlich lindern: Die 5 besten Entzündungshemmer im Alltag',
  'Intervallfasten 16:8 für Frauen ab 50: Sanfter Einstieg ohne Heißhunger',
  'Kollagen Wirkung ab 50: Schöne Haut & starke Gelenke wissenschaftlich erklärt',
  'Stoffwechsel ankurbeln ab 50: 3 einfache Gewohnheiten für mehr Energie',
];

const SUGGESTED_TOPICS_ONLINE_BUSINESS = [
  'Online Geld verdienen ab 50: 5 seriöse Möglichkeiten für Anfänger',
  'Affiliate Marketing ohne eigenes Produkt: Einfacher Einstieg Schritt für Schritt',
  'Nebenbei ein digitales Einkommen aufbauen – ohne das eigene Gesicht zu zeigen',
  'Die 7 häufigsten Anfängerfehler beim Online-Geldverdienen',
  'Mit wenig Zeit ein automatisiertes Online-Business aufbauen',
];

const getSuggestedTopics = (project: ProjectSettings, hubText: (source: string, ...values: unknown[]) => string): string[] => {
  if (project.promotionPreset === 'wearereal') return WEAREREAL_TOPICS;
  if (project.id === DEFAULT_VITAL50_PROJECT.id) {
    return SUGGESTED_TOPICS_VITAL50;
  }

  const normalizedCoreTopics = project.coreTopics.join(' ').toLocaleLowerCase('de');
  const isOnlineBusinessProject = [
    'online geld',
    'affiliate',
    'digital',
    'faceless',
    'automatisierung',
  ].some((keyword) => normalizedCoreTopics.includes(keyword));

  if (isOnlineBusinessProject) {
    return SUGGESTED_TOPICS_ONLINE_BUSINESS;
  }

  const coreTopics = [...new Set(project.coreTopics.map((topic) => topic.trim()).filter(Boolean))];
  if (coreTopics.length === 0) {
    return [
      hubText("{0}: Ein verständlicher Einstieg für Anfänger", project.name),
      hubText("{0}: Die 5 häufigsten Fehler und wie du sie vermeidest", project.name),
      hubText("{0} Schritt für Schritt: Ein praktischer Leitfaden", project.name),
      hubText("Was bei {0} wirklich funktioniert – Chancen und Grenzen", project.name),
      hubText("{0}: 7 konkrete Tipps für bessere Ergebnisse", project.name),
    ];
  }

  const topicAt = (index: number) => coreTopics[index % coreTopics.length];
  return [
    hubText("{0}: Ein verständlicher Einstieg für Anfänger", topicAt(0)),
    hubText("{0}: Die 5 häufigsten Fehler und wie du sie vermeidest", topicAt(1)),
    hubText("{0} Schritt für Schritt: Ein praktischer Leitfaden", topicAt(2)),
    hubText("Was bei {0} wirklich funktioniert – Chancen und Grenzen", topicAt(3)),
    hubText("{0}: 7 konkrete Tipps für bessere Ergebnisse", topicAt(4)),
  ];
};


type ContentGenerationRequest =
  | { kind: 'blog' | 'pinterest' | 'instagram' | 'youtube'; project: CentralContentProject }
  | { kind: 'all'; project: CentralContentProject }
  | { kind: 'new-blog'; settings: ProjectSettings };

export const ContentEngineView: React.FC<{ isAdmin?: boolean; onEmailCampaignImported?: (campaigns: Campaign[]) => void }> = ({ isAdmin = false, onEmailCampaignImported }) => {
  const { language, hubText } = useContentHubCopy();
  const { user } = useAuth();
  const userId = user?.uid;
  const pinterestReturn = readPinterestOAuthReturn(userId);

  const [projects, setProjects] = useState<ProjectSettings[]>(loadAllProjectSettings(userId, isAdmin));
  const searchConsoleReturnId = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('keywordPlanner') ? sessionStorage.getItem('gommar_keyword_planner_project') : typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('searchConsole') ? sessionStorage.getItem('gommar_search_console_project') : null;
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects.find(project => project.id === searchConsoleReturnId)?.id || projects[0]?.id || createStarterProjects(userId, isAdmin)[0].id);
  const [wordpressContentId, setWordpressContentId] = useState<string | null>(null);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [projectBeingEdited, setProjectBeingEdited] = useState<ProjectSettings | null>(null);

  const [campaignDialog, setCampaignSettings] = useState<{
    settings: ProjectSettings; owner: string | undefined; article?: CampaignArticle;
  } | null>(null);
  const campaignSettings = campaignDialog && campaignDialog.owner === userId && (!campaignDialog.article || isAdmin)
    ? campaignDialog.settings : null;

  // Content Projects (Historical & Active)
  const [contentProjects, setContentProjects] = useState<CentralContentProject[]>(loadAllContentProjects(userId).filter(project => canUseContentProject(project.projectSettings, isAdmin)));
  const [selectedContentProject, setActiveContentProject] = useState<CentralContentProject | null>(() => {
    const list = loadAllContentProjects(userId).filter(project => canUseContentProject(project.projectSettings, isAdmin));
    return list.find(project => project.projectSettings.id === searchConsoleReturnId) || (list.length > 0 ? list[0] : null);
  });

  // Generator State
  const [topicInput, setTopicInput] = useState('');
  const [customAngleInput, setCustomAngleInput] = useState('');
  const [activeTab, setActiveTab] = useState<'brief' | 'blog' | 'pinterest' | 'instagram' | 'youtube' | 'email' | 'calendar'>('brief');

  // Loading States
  const [isGeneratingAll, setIsGeneratingAll] = useState(false);
  const [isGeneratingBrief, setIsGeneratingBrief] = useState(false);
  const [isGeneratingBlog, setIsGeneratingBlog] = useState(false);
  const [isGeneratingPinterest, setIsGeneratingPinterest] = useState(false);
  const [isGeneratingYouTube, setIsGeneratingYouTube] = useState(false);
  const [isProcessingEmail, setIsProcessingEmail] = useState(false);
  const [isDeletingProject, setIsDeletingProject] = useState(false);
  const [isLoadingData, setIsLoadingData] = useState(Boolean(userId));
  const [removalRequest, setRemovalRequest] = useState<{ projectId: string; contentId?: string; name: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [contentGenerationRequest, setContentGenerationRequest] = useState<ContentGenerationRequest | null>(null);

  // Load from Firestore on mount or when user changes
  useEffect(() => {
    let cancelled = false;
    async function loadData() {
      if (!userId) { setIsLoadingData(false); return; }
      setIsLoadingData(true);
      const localProjects = loadAllProjectSettings(userId, isAdmin);
      const localContent = loadAllContentProjects(userId).filter(project => canUseContentProject(project.projectSettings, isAdmin));
      setProjects(localProjects);
      setSelectedProjectId(localProjects.find(p => p.id === (pinterestReturn?.projectId || searchConsoleReturnId))?.id || localProjects[0]?.id || createStarterProjects(userId, isAdmin)[0].id);
      setContentProjects(localContent);
      setActiveContentProject(localContent.find(p => p.id === pinterestReturn?.contentProjectId) || localContent.find(p => p.projectSettings.id === searchConsoleReturnId) || localContent[0] || null);
      if (pinterestReturn) setActiveTab('pinterest');
      try {
        await FirestoreContentService.syncLocalDataToFirestore(userId, isAdmin);
        const [firestoreProjects, firestoreContent] = await Promise.all([
          FirestoreContentService.getProjectSettings(userId, isAdmin),
          FirestoreContentService.getContentProjects(userId),
        ]);

        if (cancelled) return;
        if (firestoreProjects) {
          setProjects(firestoreProjects);
          if (firestoreProjects.some(p => p.id === (pinterestReturn?.projectId || searchConsoleReturnId))) {
            setSelectedProjectId(pinterestReturn?.projectId || searchConsoleReturnId!);
          } else {
            setSelectedProjectId(current => firestoreProjects.some(p => p.id === current) ? current : firestoreProjects[0]?.id || '');
          }
        }

        setContentProjects((firestoreContent || []).filter(project => canUseContentProject(project.projectSettings, isAdmin)));
        setActiveContentProject(current => firestoreContent?.find(project => project.id === pinterestReturn?.contentProjectId && canUseContentProject(project.projectSettings, isAdmin))
          || firestoreContent?.find(project => project.projectSettings.id === searchConsoleReturnId && canUseContentProject(project.projectSettings, isAdmin))
          || firestoreContent?.find(project => project.id === current?.id && canUseContentProject(project.projectSettings, isAdmin))
          || firestoreContent?.find(project => canUseContentProject(project.projectSettings, isAdmin)) || null);
      } catch (err) {
        console.warn('Could not load content from Firestore, keeping local fallback:', err);
      } finally {
        if (!cancelled) setIsLoadingData(false);
      }
    }
    loadData();
    return () => { cancelled = true; };
  }, [userId, isAdmin]);

  const visibleProjects = projects.filter(project => canUseContentProject(project, isAdmin));
  const activeProjectSettings = visibleProjects.find((p) => p.id === selectedProjectId) || createStarterProjects(userId, isAdmin)[0];
  const { scopedProjects, activeProject: selectedCampaign } = selectContentProjectScope(
    contentProjects.filter(project => canUseContentProject(project.projectSettings, isAdmin)), activeProjectSettings.id, selectedContentProject?.id,
  );
  // Read the live profile only for campaigns belonging to this project.
  // Keep the campaign's article URL and other saved settings intact.
  const activeContentProject = React.useMemo(() => selectedCampaign && selectedCampaign.projectSettings.id === activeProjectSettings.id
    && activeProjectSettings.pinBrand !== undefined && selectedCampaign.projectSettings.pinBrand !== activeProjectSettings.pinBrand
    ? { ...selectedCampaign, projectSettings: { ...selectedCampaign.projectSettings, pinBrand: activeProjectSettings.pinBrand } }
    : selectedCampaign, [selectedCampaign, activeProjectSettings.id, activeProjectSettings.pinBrand]);
  const activeBrief = activeContentProject?.contentBrief;
  const needsResearchReview = activeBrief?.needsResearchReview
    ?? Boolean(activeBrief?.searchConsoleReport || activeBrief?.keywordPlannerReport);
  const marketingOrigin = isAdmin && userId && wordpressSiteOrigin(activeProjectSettings.websiteUrl);
  const pinterestSourceSettings = activeContentProject?.projectSettings || activeProjectSettings;
  const pinterestRenderRef = useRef({ source: pinterestSourceSettings, isAdmin, settings: isAdmin ? { ...pinterestSourceSettings, pinterestTextPosition: 'bottom-left' as const } : pinterestSourceSettings });
  if (pinterestRenderRef.current.source !== pinterestSourceSettings || pinterestRenderRef.current.isAdmin !== isAdmin) {
    pinterestRenderRef.current = { source: pinterestSourceSettings, isAdmin, settings: isAdmin ? { ...pinterestSourceSettings, pinterestTextPosition: 'bottom-left' } : pinterestSourceSettings };
  }
  const pinterestRenderSettings = pinterestRenderRef.current.settings;
  const suggestedTopics = getSuggestedTopics(activeProjectSettings, hubText).map(topic => hubText(topic));

  // Restore the selected article's topic without overwriting an independently edited draft.
  useEffect(() => {
    setTopicInput(activeContentProject?.topic || '');
    setCustomAngleInput('');
    setErrorMsg(null);
  }, [activeProjectSettings.id, activeContentProject?.id, activeContentProject?.topic]);

  const latestContentProjectRef = useRef(activeContentProject);
  latestContentProjectRef.current = activeContentProject;

  // Persist whenever activeContentProject changes
  const handleUpdateActiveProject = async (updated: CentralContentProject): Promise<boolean> => {
    latestContentProjectRef.current = updated;
    setActiveContentProject(updated);
    saveOrUpdateContentProject(updated, userId);
    setContentProjects((prev) => {
      const idx = prev.findIndex((p) => p.id === updated.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = updated;
        return next;
      }
      return [updated, ...prev];
    });

    if (userId) {
      try {
        await FirestoreContentService.saveContentProject(userId, updated);
      } catch (err) {
        console.error('Error saving updated content project to Firestore:', err);
        setErrorMsg(err instanceof Error ? err.message : hubText("Die Cloud-Speicherung konnte nicht bestätigt werden."));
        return false;
      }
    }
    return true;
  };

  const publishSavedBlog = async (project: CentralContentProject): Promise<CentralContentProject> => {
    setActiveTab('blog');
    if (!await handleUpdateActiveProject(project)) throw new Error('Bitte den Artikel zuerst erfolgreich in der Cloud speichern.');
    if (!userId || !isAdmin || !automaticWordPressPublication(project.projectSettings)) return project;
    const response = await wordpressFetch(`/api/wordpress/${encodeURIComponent(project.id)}/publish`, { method: 'POST' });
    const result = await response.json();
    if (!response.ok || result.status !== 'publish' || !result.publishedUrl) throw new Error(result.error || 'Die Veröffentlichung konnte nicht bestätigt werden.');
    const latest = latestContentProjectRef.current;
    const current = latest?.id === project.id ? latest : project;
    const published: CentralContentProject = { ...current, targetUrl: result.publishedUrl, projectSettings: { ...current.projectSettings, defaultTargetUrl: result.publishedUrl }, blogArticle: { ...current.blogArticle!, publishedAt: result.publishedAt || current.blogArticle?.publishedAt, status: 'published', publishedUrl: result.publishedUrl } };
    if (!await handleUpdateActiveProject(published)) throw new Error('Der Artikel ist in WordPress veröffentlicht. Der Academy-Status konnte nicht gespeichert werden. Bitte WordPress-Status prüfen.');
    setSaveNotice(hubText('Der Artikel ist auf gomo-marketing.at veröffentlicht. SEO-Daten wurden bestätigt.'));
    return published;
  };

  const handleSaveProjectSettings = async (updatedSettings: ProjectSettings) => {
    if (isAdmin) updatedSettings = { ...updatedSettings, pinterestTextPosition: 'bottom-left' };
    if (!canUseContentProject(updatedSettings, isAdmin)) {
      setErrorMsg(hubText("Vital50 steht ausschließlich Administratoren zur Verfügung."));
      return;
    }
    setErrorMsg(null);
    setSaveNotice(null);
    const exists = projects.some((p) => p.id === updatedSettings.id);
    const nextProjects = exists
      ? projects.map((p) => (p.id === updatedSettings.id ? updatedSettings : p))
      : [...projects, updatedSettings];
    setProjects(nextProjects);
    setSelectedProjectId(updatedSettings.id);
    saveAllProjectSettings(nextProjects, userId);

    let settingsSaved = true;
    if (userId) {
      try {
        await FirestoreContentService.saveProjectSettings(userId, updatedSettings, isAdmin);
      } catch (err) {
        console.error('Error saving project settings to Firestore:', err);
        setErrorMsg(err instanceof Error ? err.message : hubText("Die Cloud-Speicherung konnte nicht bestätigt werden."));
        settingsSaved = false;
      }
    }

    let contentSaved = true;
    const currentProject = latestContentProjectRef.current;
    if (currentProject && currentProject.projectSettings.id === updatedSettings.id) {
      contentSaved = await handleUpdateActiveProject({
        ...currentProject,
        projectSettings: currentProject.campaignSource?.url
          ? { ...updatedSettings, defaultTargetUrl: currentProject.campaignSource.url }
          : updatedSettings,
      });
    }

    if (settingsSaved && contentSaved) {
      setSaveNotice(hubText('Projekt „{0}“ wurde erfolgreich gespeichert.', updatedSettings.name));
    }
    return settingsSaved && contentSaved;
  };

  // 🚀 Start Workflow: 1. Generate Brief
  const handleStartBrief = async (topicToUse?: string) => {
    const finalTopic = topicToUse || topicInput;
    if (!finalTopic.trim()) {
      setErrorMsg(hubText("Bitte gib ein Thema ein."));
      return;
    }
    setErrorMsg(null);
    setIsGeneratingBrief(true);

    try {
      const { brief } = await AIContentService.generateContentBrief(
        finalTopic.trim(),
        activeProjectSettings,
        customAngleInput
      );

      const newProject: CentralContentProject = {
        id: `content_proj_${Date.now()}`,
        topic: finalTopic.trim(),
        projectSettings: activeProjectSettings,
        contentBrief: { ...brief, needsResearchReview: true, ...(customAngleInput.trim() ? { researchAngle: customAngleInput.trim() } : {}) },
        pinterestPins: [],
        calendarItems: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      handleUpdateActiveProject(newProject);
      setActiveTab('brief');
    } catch (err: any) {
      setErrorMsg(err.message || hubText("Fehler beim Erstellen des Inhaltsbriefings."));
    } finally {
      setIsGeneratingBrief(false);
    }
  };

  // Ask before any blog request; retain the selected project as a snapshot.
  const handleGenerateBlog = () => {
    if (isBusy) return;
    if (needsResearchReview) {
      setActiveTab('brief');
      setErrorMsg(hubText('Bitte zuerst die Recherche ins Briefing übernehmen.'));
      return;
    }
    if (activeContentProject?.contentBrief) setContentGenerationRequest({ kind: 'blog', project: { ...activeContentProject, projectSettings: activeContentProject.campaignSource ? { ...activeProjectSettings, defaultTargetUrl: activeContentProject.campaignSource.url } : activeProjectSettings } });
  };

  // 🚀 Generate Blog
  const generateBlogWithLink = async (project: CentralContentProject, affiliateLink: string | null) => {
    if (!project.contentBrief) return;
    setErrorMsg(null);
    setIsGeneratingBlog(true);

    try {
      const blogArticle = await AIContentService.generateBlogArticle(
        project.topic,
        project.contentBrief,
        project.projectSettings,
        affiliateLink
      );

      await publishSavedBlog(createBlogArticleProject(
        project.topic, project.projectSettings, project.contentBrief, blogArticle, affiliateLink, project,
      ));
      setActiveTab('blog');
    } catch (err: any) {
      setErrorMsg(err.message || hubText("Fehler beim Erstellen des Blogartikels."));
    } finally {
      setIsGeneratingBlog(false);
    }
  };

  const generateAdditionalBlog = async (topic: string, settings: ProjectSettings, affiliateLink: string | null) => {
    if (!topic.trim()) { setErrorMsg(hubText("Bitte gib ein Thema für den neuen Blogartikel ein.")); return; }
    setErrorMsg(null);
    setIsGeneratingBlog(true);
    try {
      const { brief } = await AIContentService.generateContentBrief(topic.trim(), settings, undefined, affiliateLink ?? '');
      const article = await AIContentService.generateBlogArticle(topic.trim(), brief, settings, affiliateLink);
      await publishSavedBlog(createBlogArticleProject(topic.trim(), settings, brief, article, affiliateLink));
      setActiveTab('blog');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : hubText("Der zusätzliche Blogartikel konnte nicht erstellt werden."));
    } finally { setIsGeneratingBlog(false); }
  };

  // 🚀 Generate 6 Pinterest Pins
  const handleGeneratePinterest = (channel: 'pinterest' | 'instagram' = 'pinterest') => {
    if (isBusy) return;
    if (needsResearchReview) {
      setActiveTab('brief');
      setErrorMsg(hubText('Bitte zuerst die Recherche ins Briefing übernehmen.'));
      return;
    }
    if (activeContentProject?.contentBrief) setContentGenerationRequest({ kind: channel, project: { ...activeContentProject, projectSettings: activeContentProject.campaignSource ? { ...activeProjectSettings, defaultTargetUrl: activeContentProject.campaignSource.url } : activeProjectSettings } });
  };

  const replacePinterestIdea = async (pin: PinterestPin) => {
    const source = activeContentProject;
    if (!source?.contentBrief || isBusy) return;
    setIsGeneratingPinterest(true);
    setErrorMsg(null);
    try {
      const [idea] = await AIContentService.generatePinterestPins(source.topic, briefForSocial(source), source.projectSettings,
        pin.targetUrl, { newIdea: true, previousTitles: source.pinterestPins.map(entry => entry.title) });
      const current = latestContentProjectRef.current;
      assertGenerationSource(current, source);
      if (current.pinterestPins.find(entry => entry.id === pin.id) !== pin) throw new Error(hubText('Der Pin wurde inzwischen geändert.'));
      const { title, description, subHook, bulletPoints, keywords, longTailKeywords, ctaButtonText, imagePrompt, angle, angleLabel } = idea;
      await handleUpdateActiveProject({ ...current, pinterestPins: current.pinterestPins.map(entry => entry.id === pin.id
        ? { ...entry, title, description, subHook, bulletPoints, keywords, longTailKeywords, ctaButtonText, imagePrompt, angle, angleLabel } : entry) });
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : hubText('Fehler beim Erstellen der Pinterest-Pins.'));
    } finally { setIsGeneratingPinterest(false); }
  };

  const generatePinterestWithLink = async (project: CentralContentProject, targetUrl: string | null, channel: 'pinterest' | 'instagram' = 'pinterest') => {
    if (!project.contentBrief) return;
    setErrorMsg(null);
    setIsGeneratingPinterest(true);

    try {
      const pins = await AIContentService.generatePinterestPins(
        project.topic,
        briefForSocial(project),
        project.projectSettings,
        targetUrl,
        { channel, previousTitles: (channel === 'instagram' ? instagramPostsFor(project) : project.pinterestPins).map(pin => pin.title) }
      );
      const current = latestContentProjectRef.current;
      assertGenerationSource(current, project);
      if (!await handleUpdateActiveProject({ ...appendSocialPins(current, channel, pins), updatedAt: new Date().toISOString() })) throw new Error(hubText('Die Cloud-Speicherung konnte nicht bestätigt werden.'));
      setActiveTab(channel);
    } catch (err: any) {
      setErrorMsg(err.message || hubText("Fehler beim Erstellen der Pinterest-Pins."));
    } finally {
      setIsGeneratingPinterest(false);
    }
  };

  // 🚀 Generate YouTube Script & Shorts
  const handleGenerateYouTube = () => {
    if (isBusy) return;
    if (needsResearchReview) {
      setActiveTab('brief');
      setErrorMsg(hubText('Bitte zuerst die Recherche ins Briefing übernehmen.'));
      return;
    }
    if (activeContentProject?.contentBrief) setContentGenerationRequest({ kind: 'youtube', project: { ...activeContentProject, projectSettings: activeContentProject.campaignSource ? { ...activeProjectSettings, defaultTargetUrl: activeContentProject.campaignSource.url } : activeProjectSettings } });
  };

  const generateYouTubeWithLink = async (project: CentralContentProject, targetUrl: string | null) => {
    if (!project.contentBrief) return;
    setErrorMsg(null);
    setIsGeneratingYouTube(true);

    try {
      const [video, shorts] = await Promise.all([
        AIContentService.generateYouTubeScript(
          project.topic,
          briefForSocial(project),
          project.projectSettings,
          targetUrl,
          youtubeVideosFor(project).map(item => item.video.title)
        ),
        AIContentService.generateYouTubeShorts(
          project.topic,
          briefForSocial(project),
          project.projectSettings,
          targetUrl,
          (project.youtubeShorts || []).map(short => short.title)
        ),
      ]);

      const current = latestContentProjectRef.current;
      assertGenerationSource(current, project);
      if (!await handleUpdateActiveProject({ ...appendYouTubeContent(current, video, shorts), updatedAt: new Date().toISOString() })) throw new Error(hubText('Die Cloud-Speicherung konnte nicht bestätigt werden.'));
      setActiveTab('youtube');
    } catch (err: any) {
      setErrorMsg(err.message || hubText("Fehler beim Erstellen des YouTube-Skripts."));
    } finally {
      setIsGeneratingYouTube(false);
    }
  };

  const startArticleCampaign = async (source: CampaignArticle, original?: BlogArticle) => {
    if (!campaignSettings || isGeneratingAll) return;
    setIsGeneratingAll(true);
    setErrorMsg(null);
    setSaveNotice(null);
    try {
      let campaign = createArticleCampaign(source, campaignSettings, original);
      // Save the source first, so a failed AI request never loses the selected article.
      if (!await handleUpdateActiveProject(campaign)) throw new Error(hubText('Die Cloud-Speicherung konnte nicht bestätigt werden.'));
      const settings = campaign.projectSettings;
      const { brief } = await AIContentService.generateContentBrief(source.title, settings, undefined, source.url, undefined, source);
      campaign = { ...campaign, contentBrief: attachCampaignSource(brief, source) };
      if (!await handleUpdateActiveProject(campaign)) throw new Error(hubText('Die Cloud-Speicherung konnte nicht bestätigt werden.'));
      const results = await Promise.allSettled([
        AIContentService.generatePinterestPins(source.title, campaign.contentBrief!, settings, source.url),
        AIContentService.generateYouTubeScript(source.title, campaign.contentBrief!, settings, source.url),
        AIContentService.generateYouTubeShorts(source.title, campaign.contentBrief!, settings, source.url),
      ] as const);
      if (results[0].status === 'fulfilled') campaign.pinterestPins = results[0].value;
      if (results[1].status === 'fulfilled') campaign.youtubeVideo = results[1].value;
      if (results[2].status === 'fulfilled') campaign.youtubeShorts = results[2].value;
      campaign.updatedAt = new Date().toISOString();
      if (!await handleUpdateActiveProject(campaign)) throw new Error(hubText('Die Cloud-Speicherung konnte nicht bestätigt werden.'));
      setActiveTab('calendar');
      setCampaignSettings(null);
      if (results.some(result => result.status === 'rejected') || campaign.pinterestPins.length !== 6 || !campaign.youtubeVideo || campaign.youtubeShorts?.length !== 3) {
        setErrorMsg(hubText('Die Kampagne wurde teilweise erstellt und gespeichert. Fehlende Inhalte kannst du in den jeweiligen Reitern ergänzen.'));
      } else {
        setSaveNotice(hubText('Kampagne erstellt. Prüfe die Inhalte und lege die Veröffentlichungstermine im Kalender fest.'));
      }
    } finally { setIsGeneratingAll(false); }
  };

  const handleFinalizeBrief = async () => {
    const project = activeContentProject;
    const draft = project?.contentBrief;
    if (isBusy || !project || !draft || !needsResearchReview) return;
    if (!draft.mainKeyword.trim()) {
      setErrorMsg(hubText('Bitte ein Hauptkeyword eingeben.'));
      return;
    }
    setErrorMsg(null);
    setIsGeneratingBrief(true);
    try {
      const { brief } = await AIContentService.generateContentBrief(
        project.topic, project.projectSettings, draft.researchAngle,
        project.campaignSource?.url ?? project.targetUrl, draft.cta, project.campaignSource, draft,
      );
      const current = latestContentProjectRef.current;
      if (current?.id !== project.id || current.contentBrief !== draft) {
        throw new Error(hubText('Das Briefing wurde inzwischen geändert. Bitte erneut starten.'));
      }
      if (!await handleUpdateActiveProject({ ...current, contentBrief: brief })) {
        if (latestContentProjectRef.current?.contentBrief === brief) await handleUpdateActiveProject(current);
        throw new Error(hubText('Die Cloud-Speicherung konnte nicht bestätigt werden.'));
      }
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : hubText('Fehler beim Erstellen des Inhaltsbriefings.'));
    } finally {
      setIsGeneratingBrief(false);
    }
  };

  const handleGenerateAllInOneClick = () => {
    if (isBusy || !activeContentProject?.contentBrief || needsResearchReview) return;
    setContentGenerationRequest({ kind: 'all', project: activeContentProject });
  };

  const generateAllWithLink = async (request: Extract<ContentGenerationRequest, { kind: 'all' }>, affiliateLink: string | null) => {
    const project = request.project;
    const { topic, contentBrief: brief, projectSettings: settings } = project;
    if (!brief) return;
    setErrorMsg(null);
    setIsGeneratingAll(true);

    try {
      const blogArticle = await AIContentService.generateBlogArticle(topic, brief, settings, affiliateLink);
      const hasSocialContent = project.pinterestPins.length || project.youtubeVideo || project.youtubeShorts?.length;
      let fullProject = createBlogArticleProject(topic, settings, brief, blogArticle, affiliateLink, hasSocialContent ? undefined : project);
      fullProject = await publishSavedBlog(fullProject);
      const destination = fullProject.blogArticle?.publishedUrl || affiliateLink;
      const social = await Promise.allSettled([
        AIContentService.generatePinterestPins(topic, brief, fullProject.projectSettings, destination),
        AIContentService.generateYouTubeScript(topic, brief, fullProject.projectSettings, destination),
        AIContentService.generateYouTubeShorts(topic, brief, fullProject.projectSettings, destination),
      ]);
      const [pins, video, shorts] = social;
      fullProject = { ...fullProject,
        ...(pins.status === 'fulfilled' ? { pinterestPins: pins.value } : {}),
        ...(video.status === 'fulfilled' ? { youtubeVideo: video.value } : {}),
        ...(shorts.status === 'fulfilled' ? { youtubeShorts: shorts.value } : {}),
      };
      if (!await handleUpdateActiveProject(fullProject)) throw new Error('Die Cloud-Speicherung konnte nicht bestätigt werden.');
      if (social.some(result => result.status === 'rejected')) setErrorMsg('Der Blogartikel ist gespeichert. Einige Kampagneninhalte konnten nicht erstellt werden; bitte diese Schritte erneut starten.');
      setActiveTab('brief');
    } catch (err: any) {
      setErrorMsg(err.message || hubText("Fehler bei der Ein-Klick-Erstellung."));
    } finally {
      setIsGeneratingAll(false);
    }
  };

  const handleConfirmAffiliateLink = (affiliateLink: string | null, topic?: string) => {
    const request = contentGenerationRequest;
    setContentGenerationRequest(null);
    if (!request) return;
    if (request.kind === 'blog') void generateBlogWithLink(request.project, affiliateLink);
    else if (request.kind === 'all') void generateAllWithLink(request, affiliateLink);
    else if (request.kind === 'pinterest' || request.kind === 'instagram') void generatePinterestWithLink(request.project, affiliateLink, request.kind);
    else if (request.kind === 'youtube') void generateYouTubeWithLink(request.project, affiliateLink);
    else if (request.kind === 'new-blog') void generateAdditionalBlog(topic || '', request.settings, affiliateLink);
  };

  const isBusy = isProcessingEmail || isLoadingData || isDeletingProject || isGeneratingAll || isGeneratingBrief || isGeneratingBlog || isGeneratingPinterest || isGeneratingYouTube;
  const handleRemoveProject = async () => {
    if (!removalRequest || isBusy) return;
    const request = removalRequest;
    setIsDeletingProject(true);
    setErrorMsg(null);
    setSaveNotice(null);
    try {
      if (request.contentId) await FirestoreContentService.deleteContentProject(userId, request.contentId);
      else await FirestoreContentService.deleteProjectSettings(userId, request.projectId);
      const remainingSettings = loadAllProjectSettings(userId, isAdmin);
      const remainingContents = loadAllContentProjects(userId).filter(p => canUseContentProject(p.projectSettings, isAdmin));
      const nextId = remainingSettings.some(p => p.id === selectedProjectId) ? selectedProjectId : remainingSettings[0]?.id || '';
      setProjects(remainingSettings);
      setSelectedProjectId(nextId);
      setContentProjects(remainingContents);
      setActiveContentProject(remainingContents.find(p => p.projectSettings.id === nextId) || null);
      setTopicInput('');
      setCustomAngleInput('');
      setContentGenerationRequest(null);
      setRemovalRequest(null);
      setSaveNotice(hubText('„{0}“ wurde entfernt.', request.name));
    } catch (err) {
      setErrorMsg(err instanceof Error ? hubText(err.message) : hubText('Das Projekt konnte nicht entfernt werden. Bitte erneut versuchen.'));
    } finally {
      setIsDeletingProject(false);
    }
  };
  const openNewProject = () => {
    const project = createOnlineBusinessProject(userId);
    setProjectBeingEdited({ ...project, language, id: `${project.id}_${Date.now()}` });
    setIsSettingsModalOpen(true);
  };

  if (visibleProjects.length === 0) return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
      <h1 className="text-xl font-bold">{hubText('Noch keine Projekte vorhanden')}</h1>
      <p>{hubText('Lege ein neues Projekt an, um Inhalte zu erstellen.')}</p>
      {saveNotice && <p role="status" className="text-emerald-700">{saveNotice}</p>}
      {errorMsg && <p role="alert" className="text-red-700">{errorMsg}</p>}
      <button type="button" onClick={openNewProject} className="rounded-xl bg-emerald-600 px-4 py-2 font-bold text-white">{hubText('Neues Projekt anlegen')}</button>
      <ProjectSettingsModal fixedPinPosition={isAdmin} videoEnabled={isAdmin} isOpen={isSettingsModalOpen} project={projectBeingEdited || activeProjectSettings} onClose={() => setIsSettingsModalOpen(false)} onSave={handleSaveProjectSettings} />
    </section>
  );

  return (
    <div className="w-full min-w-0 max-w-7xl mx-auto space-y-6 pb-20">
      {/* Top Banner: Project Switcher & Brand Header */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200/90 shadow-xs flex min-w-0 flex-col items-stretch gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center shadow-md shadow-emerald-500/20 shrink-0">
            <Layers className="w-6 h-6" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight break-words">{hubText("KI-Inhaltszentrale")}</h1>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">{hubText("Phase 1 & 2 Aktiv")}</span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{hubText("1 Thema → Inhaltsbriefing → Blogartikel + 6 Pinterest-Pins + YouTube-Skript und Kurzvideos → Kalender")}</p>
          </div>
        </div>

        {/* Project Selector & Settings */}
        <div className="grid w-full min-w-0 gap-3">
          <label className="block w-full min-w-0 space-y-1">
            <span className="text-xs font-bold text-slate-700">{hubText('Projekt auswählen')}</span>
            <span className="flex w-full min-w-0 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
            <Building2 className="w-4 h-4 shrink-0 text-emerald-600" />
            <select
              disabled={isProcessingEmail}
              value={activeProjectSettings.id}
              onChange={(e) => {
                setSelectedProjectId(e.target.value);
                setTopicInput('');
                setCustomAngleInput('');
                setErrorMsg(null);
                setSaveNotice(null);
              }}
              className="min-w-0 w-full bg-transparent text-xs font-bold text-slate-800 outline-hidden cursor-pointer truncate"
            >
              {visibleProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.websiteUrl.replace('https://', '').replace('/', '')})
                </option>
              ))}
            </select>
            </span>
          </label>

          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          {isAdmin && <button type="button"
            onClick={() => activeContentProject ? setWordpressContentId(activeContentProject.id) : setErrorMsg(hubText('Erstelle zuerst ein Inhaltsbriefing oder öffne einen gespeicherten Artikel. Danach kannst du WordPress für dieses Projekt verbinden.'))}
            className="rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800">{hubText('WordPress & Veröffentlichung')}</button>}
          {isAdmin && <button type="button" disabled={isBusy || isLoadingData}
            onClick={() => {
              const existing = visibleProjects.find(project => project.promotionPreset === 'wearereal');
              if (existing) { setSelectedProjectId(existing.id); setTopicInput(''); setCustomAngleInput(''); }
              else if (userId) { setProjectBeingEdited(createWeAreRealProject(userId)); setIsSettingsModalOpen(true); }
            }}
            className="rounded-xl border border-emerald-300 px-3 py-2 text-xs font-bold text-emerald-800 disabled:opacity-50">{hubText('WeAreReal-Projekt')}</button>}
          <span className="text-xs font-medium text-slate-500">
            {hubText('Inhaltssprache')}: {hubText(({ de: 'Deutsch', en: 'Englisch', pl: 'Polnisch' })[activeProjectSettings.language || 'de'])}
          </span>
          <button
            type="button"
            disabled={isProcessingEmail}
            onClick={() => {
              setProjectBeingEdited(activeProjectSettings);
              setIsSettingsModalOpen(true);
            }}
            className="px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl shadow-xs transition-colors inline-flex max-w-full items-center gap-2 text-xs font-bold"
            title={hubText("Projekt-Einstellungen bearbeiten")}
          >
            <Settings className="w-4 h-4" />
            <span>{hubText("Projekt bearbeiten")}</span>
          </button>
          <button type="button" disabled={isBusy}
            onClick={() => { setErrorMsg(null); setRemovalRequest({ projectId: activeProjectSettings.id, name: activeProjectSettings.name }); }}
            className="inline-flex items-center gap-2 rounded-xl border border-red-200 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-50">
            <Trash2 className="h-4 w-4" />{hubText('Projekt entfernen')}
          </button>
          <button
            type="button"
            onClick={openNewProject}
            disabled={isBusy}
            className="inline-flex max-w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 font-bold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50"
            title={hubText("Neues Inhaltsprojekt anlegen")}
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{hubText('Neues Projekt')}</span>
          </button>
          </div>
        </div>
      </div>

      {marketingOrigin &&
        <MarketingIndex key={JSON.stringify([userId, activeProjectSettings.websiteUrl])}
          host={marketingOrigin.slice('https://'.length)} disabled={isBusy}
          onCampaign={article => setCampaignSettings({ settings: structuredClone(activeProjectSettings), owner: userId, article })} />}

      <button type="button" disabled={isBusy} onClick={() => setCampaignSettings({ settings: structuredClone(activeProjectSettings), owner: userId })}
        className="inline-flex max-w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 font-bold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50">
        <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>{hubText('Kampagne aus vorhandenem Artikel')}</span>
      </button>
      {campaignSettings && <ArticleCampaignModal key={campaignSettings.id} settings={campaignSettings} indexedArticle={campaignDialog?.article}
        projects={contentProjects.filter(project => project.projectSettings.id === campaignSettings.id)}
        wordpressAvailable={isAdmin && !!wordpressSiteOrigin(campaignSettings.websiteUrl)}
        onClose={() => setCampaignSettings(null)} onStart={startArticleCampaign} />}

      <BlogArticleLibrary
        projects={scopedProjects}
        projectName={activeProjectSettings.name}
        selectedId={activeContentProject?.id}
        isGenerating={isProcessingEmail || isGeneratingBlog || isGeneratingBrief || isGeneratingAll || isGeneratingPinterest || isGeneratingYouTube}
        onCreate={() => setContentGenerationRequest({ kind: 'new-blog', settings: activeProjectSettings })}
        onSelect={id => {
          if (isProcessingEmail) return;
          const article = scopedProjects.find(project => project.id === id && project.blogArticle);
          if (article) { setActiveContentProject(article); setActiveTab('blog'); }
        }}
      />

      {isGeneratingBrief && !needsResearchReview && resolveEditorialStrategy(activeProjectSettings).competitorResearch &&
        <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{hubText('Mitbewerber-Recherche und Texterstellung laufen. Das kann einige Minuten dauern.')}</p>}

      {saveNotice && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-sm font-semibold text-emerald-800 flex items-center gap-2">
          <CloudCheck className="w-4 h-4 shrink-0" />
          <span>{saveNotice}</span>
        </div>
      )}

      {activeContentProject?.campaignSource && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
        {hubText('Artikelgrundlage der Kampagne:')}{' '}
        <a href={activeContentProject.campaignSource.url} target="_blank" rel="noreferrer" className="underline">{activeContentProject.campaignSource.title}</a>
      </p>}

      {/* Main Topic Input & Generation Console */}
      <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white p-6 sm:p-7 rounded-3xl shadow-xl border border-slate-800 space-y-5">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-emerald-400">{hubText("Neuer Inhaltsablauf")}</span>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white mt-0.5">{hubText("Welches Thema möchtest du heute erobern?")}</h2>
          </div>
          <span className="text-xs text-slate-400">{hubText("Aktiv:")}{' '}<strong className="text-emerald-400 font-bold">{activeProjectSettings.name}</strong> ({activeProjectSettings.targetAudience})
          </span>
        </div>

        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              aria-label={hubText("Thema für den Inhaltsablauf")}
              placeholder={hubText('z. B. {0}...', suggestedTopics[0])}
              value={topicInput}
              onChange={(e) => setTopicInput(e.target.value)}
              className="flex-1 px-4 py-3.5 bg-white/10 backdrop-blur-md border border-white/15 rounded-2xl text-white placeholder:text-slate-400 text-sm font-medium focus:outline-hidden focus:border-emerald-400 focus:bg-white/15 transition-all"
            />

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleStartBrief()}
                disabled={isProcessingEmail || isGeneratingBrief || isGeneratingAll}
                className="px-4 sm:px-5 py-3.5 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-2xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all disabled:opacity-50"
              >
                {isGeneratingBrief ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4 text-emerald-400" />}
                <span>{hubText("Recherche starten")}</span>
              </button>

            </div>
          </div>

          {/* Inspiration Quick Pills */}
          <div className="pt-2">
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">{hubText("Themen-Inspiration für")}{' '}{activeProjectSettings.name}:
            </p>
            <div className="flex flex-wrap gap-2">
              {suggestedTopics.map((topic, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    setTopicInput(topic);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-300 hover:text-white transition-all text-left w-full min-w-0 whitespace-normal break-words"
                >
                  ⚡ {topic}
                </button>
              ))}
            </div>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 bg-rose-500/20 border border-rose-500/40 rounded-xl text-xs text-rose-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Progress & Navigation Tabs */}
      {!activeContentProject && (
        <div className="space-y-4">
          <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">{hubText("Für")}{' '}<strong>{activeProjectSettings.name}</strong>{' '}{hubText("sind noch keine Inhalte vorhanden. Erstelle oben ein Thema für diesen Bereich.")}</p>
          <YouTubeScriptTab
            onChangeVideo={() => undefined}
            onChangeShorts={() => undefined}
            onGoToCalendar={() => undefined}
            topic=""
            projectSettings={activeProjectSettings}
          />
        </div>
      )}

      {activeContentProject && (
        <div className="space-y-4">
          <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">{hubText("Aktuelles Thema:")}{' '}<strong>{activeContentProject.topic}</strong>{hubText(". Die folgenden Schritte verwenden dieses Thema.")}</p>
          <div className="bg-white p-2 sm:p-2.5 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 w-full">
              <button
                type="button"
                disabled={isProcessingEmail} onClick={() => setActiveTab('brief')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                  activeTab === 'brief'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <FileText className="w-4 h-4" />
                <span>{hubText("1. Inhaltsbriefing")}</span>
                {activeContentProject.contentBrief && <span className="text-[10px] opacity-80">✓</span>}
              </button>

              <button
                type="button"
                disabled={isProcessingEmail} onClick={() => setActiveTab('blog')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                  activeTab === 'blog'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <BookOpen className="w-4 h-4" />
                <span>{hubText("2. Blogartikel")}</span>
                {activeContentProject.blogArticle && <span className="text-[10px] opacity-80">✓</span>}
              </button>

              <button
                type="button"
                disabled={isProcessingEmail} onClick={() => setActiveTab('pinterest')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                  activeTab === 'pinterest'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Pin className="w-4 h-4" />
                <span>{hubText("3. Pinterest Pins")}</span>
                {activeContentProject.pinterestPins?.length > 0 && <span className="text-[10px] opacity-80">({activeContentProject.pinterestPins.length})</span>}
              </button>

              <button
                type="button"
                disabled={isProcessingEmail} onClick={() => setActiveTab('instagram')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                  activeTab === 'instagram'
                    ? 'bg-fuchsia-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Instagram className="w-4 h-4" />
                <span>{hubText("4. Instagram Beiträge")}</span>
                {instagramPostsFor(activeContentProject).length > 0 && <span className="text-[10px] opacity-80">({instagramPostsFor(activeContentProject).length})</span>}
              </button>

              <button
                type="button"
                disabled={isProcessingEmail} onClick={() => setActiveTab('youtube')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                  activeTab === 'youtube'
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Youtube className="w-4 h-4" />
                <span>{hubText("5. YouTube und Kurzvideos")}</span>
                {activeContentProject.youtubeVideo && <span className="text-[10px] opacity-80">✓</span>}
              </button>

              <button type="button" disabled={isBusy} onClick={() => setActiveTab('email')}
                className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 ${activeTab === 'email' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
                <Mail className="w-4 h-4" /><span>{hubText("6. E-Mails")}</span>
                {activeContentProject.emailBatch && <span>✓</span>}
              </button>

              <button
                type="button"
                disabled={isProcessingEmail} onClick={() => setActiveTab('calendar')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                  activeTab === 'calendar'
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Calendar className="w-4 h-4" />
                <span>{hubText("7. Kalender & Freigabe")}</span>
              </button>
            </div>

            <button type="button" disabled={isBusy}
              onClick={() => { setErrorMsg(null); setRemovalRequest({ projectId: activeProjectSettings.id, contentId: activeContentProject.id, name: activeContentProject.topic }); }}
              className="inline-flex items-center gap-2 rounded-xl border border-red-200 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-50">
              <Trash2 className="h-4 w-4" />{hubText('Inhaltsablauf entfernen')}
            </button>

            {/* Switch Topic Project Dropdown */}
            {scopedProjects.length > 1 && (
              <div className="flex items-center gap-1.5 px-3 py-1 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700">
                <History className="w-3.5 h-3.5 text-slate-400" />
                <select
                  disabled={isProcessingEmail}
                  value={activeContentProject.id}
                  onChange={(e) => {
                    const found = scopedProjects.find((p) => p.id === e.target.value);
                    if (found) setActiveContentProject(found);
                  }}
                  className="bg-transparent outline-hidden cursor-pointer max-w-[200px] truncate"
                >
                  {scopedProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.topic}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Active Tab View */}
          {activeTab === 'brief' && activeContentProject.contentBrief && (
            <BriefEditorTab key={activeContentProject.id}
              projectSettings={activeContentProject.projectSettings}
              brief={activeContentProject.contentBrief}
              onChange={(updatedBrief) => {
                const previous = activeContentProject.contentBrief!;
                const researchChanged = updatedBrief.mainKeyword !== previous.mainKeyword
                  || updatedBrief.longTailKeywords !== previous.longTailKeywords
                  || updatedBrief.searchConsoleReport !== previous.searchConsoleReport
                  || updatedBrief.keywordPlannerReport !== previous.keywordPlannerReport;
                return handleUpdateActiveProject({
                  ...activeContentProject,
                  contentBrief: researchChanged ? { ...updatedBrief, needsResearchReview: true } : updatedBrief,
                });
              }}
              needsResearchReview={needsResearchReview}
              onFinalizeBrief={handleFinalizeBrief}
              onGenerateBlog={handleGenerateBlog}
              onGenerateAll={handleGenerateAllInOneClick}
              busy={isBusy}
            />
          )}

          {activeTab === 'blog' && (
            activeContentProject.blogArticle ? (
              <BlogEditorTab key={activeContentProject.id}
                projectSettings={activeContentProject.projectSettings}
                contentLanguage={activeContentProject.projectSettings.language}
                seoGeo={{
                  contentId: activeContentProject.id,
                  imageAsFeatured: activeProjectSettings.blogDefaults?.imageAsFeatured === true,
                  mainKeyword: activeContentProject.contentBrief?.mainKeyword,
                  onPrepare: async () => {
                    const fields = await AIContentService.prepareSeoGeo(activeContentProject.blogArticle!, activeContentProject.contentBrief!, activeContentProject.projectSettings);
                    const current = latestContentProjectRef.current;
                    if (!current || current.id !== activeContentProject.id || JSON.stringify(current.blogArticle) !== JSON.stringify(activeContentProject.blogArticle)) throw new Error(hubText('Der Artikel wurde inzwischen geändert. Bitte erneut vorbereiten.'));
                    if (!await handleUpdateActiveProject({ ...current, blogArticle: { ...current.blogArticle!, ...fields } })) throw new Error(hubText('Bitte den Artikel zuerst erfolgreich in der Cloud speichern.'));
                  },
                }}
                wordpress={isAdmin ? {
                  available: Boolean(wordpressSiteOrigin(activeContentProject.projectSettings.websiteUrl)),
                  contentId: activeContentProject.id,
                  onOpen: () => setWordpressContentId(activeContentProject.id),
                  onAddInternalLinks: async () => {
                    const blogArticle = await AIContentService.addInternalLinks(activeContentProject.topic, activeContentProject.contentBrief!, activeContentProject.projectSettings, activeContentProject.blogArticle!);
                    const current = latestContentProjectRef.current;
                    if (!current || current.id !== activeContentProject.id || current.blogArticle?.contentMarkdown !== activeContentProject.blogArticle?.contentMarkdown || current.blogArticle?.title !== activeContentProject.blogArticle?.title) throw new Error(hubText('Der Artikel wurde inzwischen geändert. Bitte die Linkprüfung erneut starten.'));
                    if (!await handleUpdateActiveProject({ ...current, blogArticle: { ...current.blogArticle!, contentMarkdown: blogArticle.contentMarkdown, internalLinking: blogArticle.internalLinking } })) throw new Error(hubText('Bitte den Artikel zuerst erfolgreich in der Cloud speichern.'));
                  },
                } : undefined}
                article={activeContentProject.blogArticle}
                onChange={(updatedArticle) => {
                  return handleUpdateActiveProject({
                    ...activeContentProject,
                    blogArticle: updatedArticle,
                  });
                }}
                hasPinterestPins={activeContentProject.pinterestPins.length > 0}
                onGeneratePinterest={() => activeContentProject.pinterestPins.length ? setActiveTab('pinterest') : handleGeneratePinterest()}
                isGeneratingPinterest={isGeneratingPinterest}
              />
            ) : (
              <div className="p-12 text-center bg-white rounded-2xl border border-slate-200">
                <BookOpen className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <h3 className="text-base font-bold text-slate-700">{hubText("Noch kein Blogartikel generiert")}</h3>
                <p className="text-xs text-slate-500 mt-1 mb-4">{hubText("Erstelle den vollständigen 1.500-Wörter-Artikel basierend auf dem Inhaltsbriefing.")}</p>
                <button
                  type="button"
                  onClick={handleGenerateBlog}
                  disabled={isGeneratingBlog}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs inline-flex items-center gap-2"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{isGeneratingBlog ? hubText("Generiere...") : hubText("Blogartikel jetzt generieren")}</span>
                </button>
              </div>
            )
          )}

          {activeTab === 'pinterest' && (
            <div className="space-y-4">
            <PinterestDesignPanel key={activeContentProject.id} project={activeProjectSettings} topic={activeContentProject.topic} onSave={handleSaveProjectSettings} />
            <PinterestPinsTab
              isAdmin={isAdmin}
              key={activeContentProject.id}
              userId={userId}
              contentProjectId={activeContentProject.id}
              onNewIdea={replacePinterestIdea}
              onGenerate={() => handleGeneratePinterest()}
              isGenerating={isBusy}
              projectTargetUrl={activeContentProject.campaignSource?.url || activeProjectSettings.defaultTargetUrl}
              pins={activeContentProject.pinterestPins || []}
              onChange={(updatedPins) => {
                return handleUpdateActiveProject({
                  ...activeContentProject,
                  pinterestPins: updatedPins,
                });
              }}
              onOpenInstagram={() => setActiveTab('instagram')}
              topic={activeContentProject.topic}
              projectSettings={pinterestRenderSettings}
            />
            </div>
          )}

          {activeTab === 'instagram' && (
            <InstagramPostsTab
              onGenerate={() => handleGeneratePinterest('instagram')}
              isGenerating={isBusy}
              onChange={pins => handleUpdateActiveProject({ ...activeContentProject, instagramPosts: pins })}
              pins={instagramPostsFor(activeContentProject)}
              topic={activeContentProject.topic}
              projectSettings={activeContentProject.projectSettings || activeProjectSettings}
              onGenerateYouTube={() => activeContentProject.youtubeVideo ? setActiveTab('youtube') : handleGenerateYouTube()}
              isGeneratingYouTube={isGeneratingYouTube}
            />
          )}

          {activeTab === 'youtube' && (
            <YouTubeCollectionTab key={activeContentProject.id} project={activeContentProject}
              onChange={handleUpdateActiveProject} onGenerate={handleGenerateYouTube} busy={isBusy}
              onGoToCalendar={() => setActiveTab('calendar')} />
          )}

          {activeTab === 'email' && (
            <EmailGeneratorTab key={activeContentProject.id} project={activeContentProject} disabled={isBusy}
              onBusyChange={setIsProcessingEmail} onImported={onEmailCampaignImported}
              onSave={(batch, campaignId) => {
                const current = latestContentProjectRef.current;
                if (!current || current.id !== activeContentProject.id || !userId) return Promise.resolve(false);
                const { emailCampaignId: _previousImport, ...rest } = current;
                return handleUpdateActiveProject({ ...rest, emailBatch: batch, ...(campaignId ? { emailCampaignId: campaignId } : {}) });
              }} />
          )}

          {activeTab === 'calendar' && (
            <ContentCalendarTab
              campaigns={scopedProjects}
              pinWindow={activeProjectSettings.pinWindow}
              key={JSON.stringify([userId, activeContentProject.id])}
              project={activeContentProject}
              onOpenWordPress={isAdmin ? () => setWordpressContentId(activeContentProject.id) : undefined}
              onUpdateProject={handleUpdateActiveProject}
            />
          )}
        </div>
      )}

      {wordpressContentId && isAdmin && activeContentProject?.id === wordpressContentId && <WordPressPublishingDialog
        key={wordpressContentId}
        contentId={wordpressContentId}
        siteUrl={activeContentProject.projectSettings.websiteUrl}
        onEditProject={() => {
          setWordpressContentId(null);
          setProjectBeingEdited(activeProjectSettings);
          setIsSettingsModalOpen(true);
        }}
        categorySlug={activeContentProject.blogArticle?.wordpressCategorySlug}
        hasArticle={Boolean(activeContentProject.blogArticle)}
        onClose={() => setWordpressContentId(null)}
        onSave={async (categorySlug) => {
          const current = latestContentProjectRef.current;
          if (!current || current.id !== wordpressContentId || !current.blogArticle) return false;
          return handleUpdateActiveProject({ ...current, blogArticle: { ...current.blogArticle, wordpressCategorySlug: categorySlug } });
        }}
        onPublished={async (url, publishedAt) => {
          const current = latestContentProjectRef.current;
          if (!current || current.id !== wordpressContentId || !current.blogArticle) return;
          if (!await handleUpdateActiveProject({ ...current, targetUrl: url, projectSettings: { ...current.projectSettings, defaultTargetUrl: url }, blogArticle: { ...current.blogArticle, publishedAt: publishedAt || current.blogArticle.publishedAt, status: 'published', publishedUrl: url } })) throw new Error('Veröffentlicht, aber Academy-Status konnte nicht gespeichert werden.');
        }} />}

      {contentGenerationRequest && (
        <AffiliateLinkModal
          requestTopic={contentGenerationRequest.kind === 'new-blog'}
          initialLink={'project' in contentGenerationRequest ? contentGenerationRequest.project.projectSettings.defaultTargetUrl : contentGenerationRequest.settings.defaultTargetUrl}
          contentLabel={contentGenerationRequest.kind === 'instagram' ? hubText('Instagram-Beiträge') : contentGenerationRequest.kind === 'pinterest' ? 'Pinterest-Pins' : contentGenerationRequest.kind === 'youtube' ? hubText("YouTube und Shorts") : contentGenerationRequest.kind === 'all' ? hubText("Alle Inhalte") : hubText("Blogartikel")}
          onConfirm={handleConfirmAffiliateLink}
          onClose={() => setContentGenerationRequest(null)}
        />
      )}

      {removalRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="remove-project-title" className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <h2 id="remove-project-title" className="text-xl font-bold text-slate-900">{hubText('„{0}“ wirklich entfernen?', removalRequest.name)}</h2>
            <p className="text-sm text-slate-700">{removalRequest.contentId
              ? hubText('Dieser Inhaltsablauf und seine Warteschlangen-Einträge werden entfernt. Das übergeordnete Projekt bleibt erhalten.')
              : hubText('Das Projekt mit allen zugehörigen Inhaltsabläufen und Warteschlangen-Einträgen wird entfernt.')}</p>
            <p className="text-sm text-slate-700">{hubText('Bereits veröffentlichte Videos, Pins und Artikel bleiben auf den Plattformen bestehen. Diese Aktion kann nicht rückgängig gemacht werden.')}</p>
            {errorMsg && <p role="alert" className="text-sm text-red-700">{errorMsg}</p>}
            <div className="flex flex-wrap justify-end gap-3">
              <button autoFocus type="button" disabled={isDeletingProject} onClick={() => setRemovalRequest(null)} className="rounded-xl border border-slate-300 px-4 py-2 font-bold">{hubText('Abbrechen')}</button>
              <button type="button" disabled={isBusy} onClick={() => void handleRemoveProject()} className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 font-bold text-white disabled:opacity-50">
                {isDeletingProject && <Loader2 className="h-4 w-4 animate-spin" />}{isDeletingProject ? hubText('Wird entfernt…') : hubText('Endgültig entfernen')}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Project Settings Modal */}
      <ProjectSettingsModal
        fixedPinPosition={isAdmin} videoEnabled={isAdmin}
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        project={projectBeingEdited || activeProjectSettings}
        onSave={handleSaveProjectSettings}
      />
    </div>
  );
};
