import { type PinterestEnvironment } from '../utils/pinterestEnvironment';
import { PinterestAccountConfig, PinterestBoard, PinterestPin, ProjectSettings } from '../types/contentEngine';
import { authenticatedFetch } from './authenticatedFetch';

const PINTEREST_STORAGE_KEY = 'gommar_pinterest_account_config';

export const pinterestService = {
  /**
   * Load stored Pinterest Account settings
   */
  loadAccountConfig(): PinterestAccountConfig {
    try {
      const stored = localStorage.getItem(PINTEREST_STORAGE_KEY);
      if (stored) {
        return JSON.parse(stored);
      }
    } catch (e) {
      console.error('Failed to parse pinterest account config:', e);
    }
    return {
      accessToken: '',
      isConnected: false,
    };
  },

  /**
   * Save Pinterest Account settings
   */
  saveAccountConfig(config: PinterestAccountConfig): void {
    try {
      localStorage.setItem(PINTEREST_STORAGE_KEY, JSON.stringify({ ...config, accessToken: '' }));
    } catch (e) {
      console.error('Failed to save pinterest account config:', e);
    }
  },

  async startOAuth(environment: PinterestEnvironment = 'production'): Promise<void> {
    const res = await authenticatedFetch('/api/pinterest/oauth/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ environment }) });
    const data = await res.json();
    if (!res.ok || !data.authorizationUrl) throw new Error(data.error || 'Pinterest-Verbindung konnte nicht gestartet werden.');
    window.location.assign(data.authorizationUrl);
  },

  async getConnectionStatus(environment: PinterestEnvironment = 'production'): Promise<{ connected: boolean; connectedAt?: string | null }> {
    const res = await authenticatedFetch(`/api/pinterest/connection/status?environment=${environment}`);
    if (!res.ok) return { connected: false };
    return res.json();
  },

  async disconnect(environment: PinterestEnvironment = 'production'): Promise<boolean> {
    const res = await authenticatedFetch(`/api/pinterest/connection?environment=${environment}`, { method: 'DELETE' });
    return res.ok;
  },

  /**
   * Get user's Pinterest boards
   */
  async getBoards(environment: PinterestEnvironment = 'production'): Promise<{ success: boolean; boards: PinterestBoard[]; pinterestStatus?: number; reason?: string; error?: string }> {
    try {
      const res = await authenticatedFetch('/api/pinterest/boards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ environment }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { success: false, boards: [], pinterestStatus: data.pinterestStatus, reason: data.reason, error: data.error || 'Boards konnten nicht geladen werden.' };
      }
      return { success: true, boards: data.boards || [] };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Fehler beim Laden der Boards.';
      return { success: false, boards: [], error: msg };
    }
  },

  /**
   * Create new Pinterest Board
   */
  async createBoard(name: string, description?: string, environment: PinterestEnvironment = 'production'): Promise<{ success: boolean; board?: PinterestBoard; error?: string }> {
    try {
      const res = await authenticatedFetch('/api/pinterest/create-board', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description, environment }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data.error || 'Board konnte nicht erstellt werden.' };
      }
      return { success: true, board: data.board };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Fehler beim Erstellen des Boards.';
      return { success: false, error: msg };
    }
  },

  /**
   * Publish Pin to Pinterest
   */
  async publishPin(
    pinData: PinterestPin,
    boardId: string,
    imageBase64?: string,
    environment: PinterestEnvironment = 'production'
  ): Promise<{ success: boolean; phase?: string; publishedPin?: { id: string; pin_url: string; title: string; created_at?: string }; environment?: PinterestEnvironment; error?: string }> {
    try {
      const res = await authenticatedFetch('/api/pinterest/publish-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          boardId,
          environment,
          pinData: pinData.video ? { id: pinData.id, title: pinData.title, description: pinData.description,
            targetUrl: pinData.targetUrl, video: pinData.video } : {
            ...pinData,
            imageBase64,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        return { success: false, phase: data.phase, error: data.error || 'Veröffentlichung fehlgeschlagen.' };
      }
      return { success: true, publishedPin: data.publishedPin, environment: data.environment || 'production' };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Fehler beim Veröffentlichen.';
      return { success: false, error: msg };
    }
  },

  /**
   * Optimize Image Prompt with AI
   */
  async optimizeImagePrompt(topic: string, prompt: string, angle?: string, projectSettings?: ProjectSettings): Promise<{ success: boolean; optimizedPrompt?: string; stockKeywords?: string[] }> {
    try {
      const res = await authenticatedFetch('/api/pinterest/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic, prompt, angle, projectSettings }),
      });
      const data = await res.json();
      if (res.ok && data.data) {
        return {
          success: true,
          optimizedPrompt: data.data.optimizedPrompt,
          stockKeywords: data.data.stockSearchKeywords,
        };
      }
      return { success: false };
    } catch {
      return { success: false };
    }
  }
};
