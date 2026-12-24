import { normalizePinDesignProfile } from '../utils/pinterestDesign';
import { normalizeLongTailKeywords } from '../utils/longTailKeywords';
import { splitSocialCaption } from '../utils/socialCaption';
import { 
  ProjectSettings, 
  ContentBrief, 
  BlogArticle, 
  PinterestPin, 
  YouTubeVideoData, 
  YouTubeShort 
} from '../types/contentEngine';
import { authenticatedFetch } from './authenticatedFetch';
import { resolvePinterestTargetUrl } from '../utils/pinterestTargetUrl';

export class AIContentService {
  /**
   * 1. Generate Structured Content Brief
   */
  static async generateContentBrief(
    topic: string,
    projectSettings: ProjectSettings,
    customAngle?: string,
    targetUrl?: string,
    cta?: string,
    sourceArticle?: import('../utils/articleCampaign').CampaignArticle,
    researchDraft?: ContentBrief
  ): Promise<{ brief: ContentBrief; rawText?: string }> {
    const response = await authenticatedFetch('/api/content-engine/brief', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic,
        projectSettings,
        customAngle,
        sourceArticle,
        researchDraft: researchDraft && {
          mainKeyword: researchDraft.mainKeyword,
          longTailKeywords: researchDraft.longTailKeywords,
          searchConsoleReport: researchDraft.searchConsoleReport,
          keywordPlannerReport: researchDraft.keywordPlannerReport,
          competitorResearch: researchDraft.competitorResearch,
        },
        targetUrl: resolvePinterestTargetUrl(targetUrl, projectSettings.defaultTargetUrl),
        cta: cta || projectSettings.defaultCta,
      }),
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({ error: 'Netzwerkfehler' }));
      throw new Error(err.error || `HTTP ${response.status}: Fehler beim Erstellen des Content Briefs.`);
    }

    const data = await response.json();
    if (!data.brief) {
      throw new Error('Ungültiges Antwortformat vom Server erhalten.');
    }

    return { brief: {
      ...data.brief,
      ...(researchDraft ? {
        needsResearchReview: false,
        mainKeyword: researchDraft.mainKeyword.trim(),
        ...(researchDraft.searchConsoleReport ? { searchConsoleReport: researchDraft.searchConsoleReport } : {}),
        ...(researchDraft.keywordPlannerReport ? { keywordPlannerReport: researchDraft.keywordPlannerReport } : {}),
        ...(researchDraft.researchAngle ? { researchAngle: researchDraft.researchAngle } : {}),
      } : {}),
      longTailKeywords: normalizeLongTailKeywords(researchDraft?.longTailKeywords ?? (researchDraft ? [] : data.brief.longTailKeywords)),
    }, rawText: data.raw };
  }

  /**
   * 2. Generate Full Blog Article from Content Brief
   */
  static async generateBlogArticle(
    topic: string,
    brief: ContentBrief,
    projectSettings: ProjectSettings,
    affiliateLink: string | null
  ): Promise<BlogArticle> {
    const response = await authenticatedFetch('/api/content-engine/blog', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic,
        brief,
        projectSettings,
        affiliateLink,
      }),
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({ error: 'Netzwerkfehler' }));
      throw new Error(err.error || `HTTP ${response.status}: Fehler beim Erstellen des Blogartikels.`);
    }

    const data = await response.json();
    if (!data.article) {
      throw new Error('Ungültige Artikeldaten empfangen.');
    }

    return {
      wordpressSlug: data.article.wordpressSlug,
      wordpressCategorySlug: data.article.wordpressCategorySlug,
      referenceIds: data.article.referenceIds,
      referenceCheck: data.article.referenceCheck,
      seoTitle: data.article.seoTitle,
      focusKeyword: data.article.focusKeyword,
      longTailKeywords: normalizeLongTailKeywords(data.article.longTailKeywords ?? brief.longTailKeywords),
      answerSummary: data.article.answerSummary,
      internalLinking: data.article.internalLinking,
      title: data.article.title || brief.suggestedTitle || brief.h1,
      metaDescription: data.article.metaDescription || brief.metaDescription,
      contentMarkdown: data.article.contentMarkdown || '',
      readingTimeMinutes: data.article.readingTimeMinutes || 5,
      wordCount: data.article.wordCount || 1000,
      status: 'ai_generated',
    };
  }

  static async prepareSeoGeo(article: BlogArticle, brief: ContentBrief, projectSettings: ProjectSettings): Promise<Pick<BlogArticle, 'seoTitle' | 'metaDescription' | 'focusKeyword' | 'answerSummary' | 'longTailKeywords'>> {
    const response = await authenticatedFetch('/api/content-engine/seo-geo', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ article, brief, projectSettings }),
    });
    const data = await response.json();
    if (!response.ok || !data.fields) throw new Error(data.error || 'SEO- und GEO-Daten konnten nicht vorbereitet werden.');
    return data.fields;
  }

  static async suggestLongTailKeywords(topic: string, content: string, projectSettings: ProjectSettings): Promise<string[]> {
    const response = await authenticatedFetch('/api/content-engine/long-tail-keywords', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ topic, content, projectSettings }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Long-Tail-Keywords konnten nicht erstellt werden.');
    const keywords = normalizeLongTailKeywords(data.longTailKeywords);
    if (!keywords.length) throw new Error('Long-Tail-Keywords konnten nicht erstellt werden.');
    return keywords;
  }

  static async addInternalLinks(topic: string, brief: ContentBrief, projectSettings: ProjectSettings, article: BlogArticle): Promise<BlogArticle> {
    const response = await authenticatedFetch('/api/content-engine/internal-links', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic, brief, projectSettings, article }),
    });
    const data = await response.json();
    if (!response.ok || !data.article) throw new Error(data.error || 'Die internen Links konnten nicht ergänzt werden.');
    return data.article;
  }

  /**
   * 3. Generate a Pinterest week, an individual replacement or an Instagram batch
   */
  static async generatePinterestPins(
    topic: string,
    brief: ContentBrief,
    projectSettings: ProjectSettings,
    selectedTargetUrl?: string | null,
    options?: { previousTitles?: string[]; channel?: 'pinterest' | 'instagram'; newIdea?: boolean }
  ): Promise<PinterestPin[]> {
    const targetUrl = resolvePinterestTargetUrl(selectedTargetUrl, projectSettings.defaultTargetUrl);
    const response = await authenticatedFetch('/api/content-engine/pins', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic,
        brief,
        projectSettings,
        targetUrl,
        previousTitles: options?.previousTitles,
        channel: options?.channel,
        newIdea: options?.newIdea,
      }),
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({ error: 'Netzwerkfehler' }));
      throw new Error(err.error || `HTTP ${response.status}: Fehler beim Erstellen der Pinterest Pins.`);
    }

    const data = await response.json();
    const rawPins = data.pins || [];
    const designProfile = options?.channel === 'instagram' ? null : normalizePinDesignProfile(projectSettings.pinterestDesignProfile);

    return rawPins.map((p: any, idx: number) => ({
      id: `pin_${Date.now()}_${idx + 1}`,
      angle: options?.channel === 'instagram' || options?.newIdea ? p.angle || 'solution' : ['problem', 'solution', 'mistake', 'list', 'curiosity', 'example'][idx],
      ...(options?.channel !== 'instagram' ? { weeklyLayout: idx } : {}),
      angleLabel: p.angleLabel || `Pin ${idx + 1}`,
      longTailKeywords: normalizeLongTailKeywords(p.longTailKeywords),
      title: p.title || `${topic} - Tipp ${idx + 1}`,
      subHook: typeof p.subHook === 'string' ? p.subHook.slice(0, 160) : '',
      bulletPoints: Array.isArray(p.bulletPoints) ? p.bulletPoints.filter((v: unknown) => typeof v === 'string').slice(0, 4).map((v: string) => v.slice(0, 100)) : [],
      ctaButtonText: typeof p.ctaButtonText === 'string' ? p.ctaButtonText.slice(0, 70) : projectSettings.defaultCta,
      ...(designProfile ? { design: designProfile.variants[idx % designProfile.variants.length], designAnalysisAt: designProfile.analyzedAt } : {}),
      ...splitSocialCaption(p.description || '', Array.isArray(p.keywords) ? p.keywords : []),
      targetUrl,
      board: p.board || projectSettings.pinterestBoardDefault || projectSettings.name,
      imagePrompt: p.imagePrompt || `Fotorealistisches 1080x1620 Pinterest-Bild zum Thema ${topic}`,
      templateStyle: p.templateStyle || 'vital50_clean',
      status: 'ai_generated',
    }));
  }

  /**
   * 4. Generate YouTube Faceless Video Script & Metadata
   */
  static async generateYouTubeScript(
    topic: string,
    brief: ContentBrief,
    projectSettings: ProjectSettings,
    selectedTargetUrl?: string | null,
    previousTitles?: string[]
  ): Promise<YouTubeVideoData> {
    const response = await authenticatedFetch('/api/content-engine/youtube', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic,
        brief,
        projectSettings,
        previousTitles,
        targetUrl: resolvePinterestTargetUrl(selectedTargetUrl, projectSettings.defaultTargetUrl),
      }),
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({ error: 'Netzwerkfehler' }));
      throw new Error(err.error || `HTTP ${response.status}: Fehler beim Erstellen des YouTube Skripts.`);
    }

    const data = await response.json();
    if (!data.video) {
      throw new Error('Ungültige YouTube-Skriptdaten empfangen.');
    }

    return {
      longTailKeywords: normalizeLongTailKeywords(data.video.longTailKeywords),
      title: data.video.title || topic,
      description: data.video.description || '',
      keywords: Array.isArray(data.video.keywords) ? data.video.keywords : [],
      script: data.video.script || {
        hook: '',
        intro: '',
        mainBody: [],
        cta: '',
        outro: '',
      },
      chapters: Array.isArray(data.video.chapters) ? data.video.chapters : [],
      thumbnailConcept: data.video.thumbnailConcept || {
        headline: '',
        visualDescription: '',
        imagePrompt: '',
      },
      status: 'ai_generated',
    };
  }

  /**
   * 5. Generate 3 YouTube Shorts
   */
  static async generateYouTubeShorts(
    topic: string,
    brief: ContentBrief,
    projectSettings: ProjectSettings,
    selectedTargetUrl?: string | null,
    previousTitles?: string[]
  ): Promise<YouTubeShort[]> {
    const response = await authenticatedFetch('/api/content-engine/shorts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic,
        brief,
        projectSettings,
        previousTitles,
        targetUrl: resolvePinterestTargetUrl(selectedTargetUrl, projectSettings.defaultTargetUrl),
      }),
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({ error: 'Netzwerkfehler' }));
      throw new Error(err.error || `HTTP ${response.status}: Fehler beim Erstellen der YouTube Shorts.`);
    }

    const data = await response.json();
    const rawShorts = data.shorts || [];

    return rawShorts.map((s: any, idx: number) => ({
      id: `short_${Date.now()}_${idx + 1}`,
      shortNumber: s.shortNumber || idx + 1,
      longTailKeywords: normalizeLongTailKeywords(s.longTailKeywords),
      title: s.title || `Short #${idx + 1}: ${topic}`,
      hook: s.hook || '',
      scriptText: s.scriptText || '',
      description: s.description || '',
      cta: s.cta || projectSettings.defaultCta,
      status: 'ai_generated',
    }));
  }
}
