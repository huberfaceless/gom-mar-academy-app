/**
 * Server Background Scheduler Worker
 * Runs autonomously on the Express backend independently of user browser tabs.
 * Periodically polls Firestore for due PublishingJobs, enforces atomic claiming via Firestore transactions,
 * guarantees idempotency, executes genuine platform publishing via PublishingService,
 * records audit execution logs, and manages retry backoffs with crash recovery.
 */
import { PublishingJob } from '../types/contentEngine';
import { PublishingService } from './publishingService';
import {
  claimServerPublishingJob,
  listServerPublishingJobs,
  saveServerPublishingJob,
  syncServerPublishingOutcome,
} from '../../server/publishingQueueAdmin.js';
import { publishExistingYouTubeVideo } from '../../server/youtubeConnectionAdmin.js';
import { loadPinterestAccessToken } from '../../server/pinterestConnectionAdmin.js';
import { InstagramPublicationUncertainError } from '../../server/instagramPublishingGuard.js';
import { publishInstagramImage } from '../../server/instagramConnectionAdmin.js';
import { runEmailCampaignDeliveries } from '../../server/emailCampaignDeliveryAdmin.js';
import { PublishingAccessDeniedError, requirePublishingMember } from '../../server/publishingMemberAccess.js';
import { logPublishingSweepFailure } from '../../server/publishingMonitoring.js';


export interface SchedulerExecutionResult {
  sweepFailed?: boolean;
  emailSweepFailed?: boolean;
  jobsChecked: number;
  jobsProcessed: number;
  publishedCount: number;
  failedCount: number;
  skippedCount: number;
  details: Array<{
    jobId: string;
    platform: string;
    status: string;
    attempts: number;
    error?: string;
    publishedUrl?: string;
  }>;
  executedAt: string;
  emailDelivery?: { reserved: number; accepted: number; failed: number };
}

let isSchedulerRunning = false;
let schedulerIntervalTimer: NodeJS.Timeout | null = null;
let lastExecutionResult: SchedulerExecutionResult | null = null;

export class ServerSchedulerWorker {

  /**
   * Starts the background scheduler loop.
   * Default check interval: 60 seconds (1 minute).
   */
  static start(intervalMs: number = 60000) {
    if (schedulerIntervalTimer) {
      console.log('[ServerSchedulerWorker] Scheduler already running.');
      return;
    }

    console.log(`[ServerSchedulerWorker] 🕒 Starting background scheduler worker (Interval: ${intervalMs / 1000}s)`);
    
    // Run an immediate check on startup
    this.runTick('SCHEDULER_CRON').catch(err => {
      console.error('[ServerSchedulerWorker] Initial tick error:', err);
    });

    // Setup periodic interval
    schedulerIntervalTimer = setInterval(() => {
      this.runTick('SCHEDULER_CRON').catch(err => {
        console.error('[ServerSchedulerWorker] Cron tick error:', err);
      });
    }, intervalMs);
  }

  /**
   * Stops the background scheduler loop.
   */
  static stop() {
    if (schedulerIntervalTimer) {
      clearInterval(schedulerIntervalTimer);
      schedulerIntervalTimer = null;
      console.log('[ServerSchedulerWorker] ⏹️ Scheduler worker stopped.');
    }
  }

  /**
   * Returns current scheduler health status and stats
   */
  static getStatus() {
    return {
      active: !!schedulerIntervalTimer,
      isCurrentlyProcessing: isSchedulerRunning,
      lastExecution: lastExecutionResult,
      systemTime: new Date().toISOString(),
    };
  }

  /**
   * Executes a single scheduler sweep across all due jobs in Firestore.
   * Uses atomic transactions for job claiming and crash recovery.
   * Can be triggered by cron, Cloud Scheduler, or manually via protected API.
   */
  static async runTick(
    triggeredBy: 'SCHEDULER_CRON' | 'MANUAL_RUN' | 'API_TRIGGER' = 'SCHEDULER_CRON'
  ): Promise<SchedulerExecutionResult> {
    if (isSchedulerRunning) {
      console.log('[ServerSchedulerWorker] Sweep already in progress. Skipping tick.');
      return lastExecutionResult || {
        jobsChecked: 0,
        jobsProcessed: 0,
        publishedCount: 0,
        failedCount: 0,
        skippedCount: 0,
        details: [],
        executedAt: new Date().toISOString(),
      };
    }

    isSchedulerRunning = true;
    const nowIso = new Date().toISOString();
    const workerInstanceId = `worker_${typeof process !== 'undefined' && process.pid ? process.pid : 'srv'}_${Math.random().toString(36).substring(2, 7)}`;
    
    const result: SchedulerExecutionResult = {
      jobsChecked: 0,
      jobsProcessed: 0,
      publishedCount: 0,
      failedCount: 0,
      skippedCount: 0,
      details: [],
      executedAt: nowIso,
    };

    try {
      const candidateJobs: PublishingJob[] = (await listServerPublishingJobs())
        .filter(job => job.status === 'SCHEDULED' || job.status === 'PUBLISHING');

      result.jobsChecked = candidateJobs.length;

      for (const job of candidateJobs) {
        const jobId = job.id;

        // 🔒 1. Idempotency Check
        if (job.status === 'PUBLISHED' || job.publishedAt || (job.externalId && job.externalId.length > 0)) {
          result.skippedCount++;
          continue;
        }


        // 🔒 2. Scheduling & Timing Checks
        if (job.status === 'SCHEDULED') {
          const isTimeDue = Date.parse(job.scheduledAt) <= Date.parse(nowIso);
          // Check retry backoff time
          const isBackoffPassed = !job.nextAttemptAt || job.nextAttemptAt <= nowIso;

          if (!isTimeDue || !isBackoffPassed) {
            result.skippedCount++;
            continue;
          }
        } else if (job.status === 'PUBLISHING') {
          // Crash recovery check: Has lock expired (> 10 min)?
          const lockExpires = job.lockExpiresAt ? new Date(job.lockExpiresAt).getTime() : (job.lockedAt ? new Date(job.lockedAt).getTime() + 10 * 60 * 1000 : 0);
          const isLockExpired = lockExpires <= Date.now();

          if (!isLockExpired) {
            // Still actively processed by another worker
            result.skippedCount++;
            continue;
          }
          console.info('[ServerSchedulerWorker] Abgelaufene Veröffentlichungssperre wird auf unklaren Ausgang geprüft.');
        }

        // 🔒 3. Atomic Claiming via Firestore Transaction
        const claimResult = await claimServerPublishingJob(jobId, workerInstanceId);

        if (!claimResult.success || !claimResult.job) {
          if (claimResult.reason === 'publication_uncertain') {
            result.failedCount++;
            result.details.push({ jobId, platform: job.platform, status: 'FAILED', attempts: job.attempts || 0,
              error: claimResult.job?.lastError || 'Unklares Veröffentlichungsergebnis: Bitte Plattformprofil prüfen.' });
          } else if (claimResult.reason === 'already_published') {
            result.skippedCount++;
          } else if (claimResult.reason === 'locked_by_other') {
            result.skippedCount++;
          } else if (claimResult.reason === 'max_attempts_exceeded') {
            result.failedCount++;
            result.details.push({
              jobId,
              platform: job.platform,
              status: 'FAILED',
              attempts: job.attempts || 3,
              error: 'Maximale Anzahl an Versuchen (3) überschritten.',
            });
          } else {
            result.skippedCount++;
          }
          continue;
        }

        // 🔒 4. Execute Job through Central Publishing Service
        const claimedJob = claimResult.job;
        result.jobsProcessed++;

        // Check the current account after claiming, before loading platform credentials or publishing.
        try {
          await requirePublishingMember(process.env.VITE_FIREBASE_PROJECT_ID || 'gom-mar-akademie', claimedJob.userId, undefined, { id: claimedJob.projectId, targetUrl: claimedJob.payload?.targetUrl },
            claimedJob.platform === 'PINTEREST' && claimedJob.payload?.video != null);
        } catch (error: unknown) {
          const denied = error instanceof PublishingAccessDeniedError;
          const blockedJob: PublishingJob = {
            ...claimedJob,
            status: denied ? 'FAILED' : 'SCHEDULED',
            attempts: Math.max(0, claimedJob.attempts - 1),
            lastError: denied ? error.message : 'Die Mitgliedsrechte konnten nicht geprüft werden. Die Veröffentlichung wartet auf eine erneute Prüfung.',
            nextAttemptAt: denied ? undefined : new Date(Date.now() + 60_000).toISOString(),
            lockedAt: undefined,
            lockedBy: undefined,
            lockExpiresAt: undefined,
            updatedAt: new Date().toISOString(),
          };
          await saveServerPublishingJob(blockedJob, claimResult.updateTime);
          await syncServerPublishingOutcome(blockedJob);
          if (denied) result.failedCount++;
          else result.skippedCount++;
          result.details.push({ jobId, platform: blockedJob.platform, status: blockedJob.status, attempts: blockedJob.attempts, error: blockedJob.lastError });
          continue;
        }

        let pinterestToken: string | undefined;
        if (claimedJob.platform === 'PINTEREST') {
          try {
            pinterestToken = await loadPinterestAccessToken(
              process.env.FIREBASE_PROJECT_ID || 'gom-mar-akademie',
              claimedJob.userId,
            );
          } catch (error: unknown) {
            pinterestToken = undefined;
            console.warn(`[ServerSchedulerWorker] Pinterest connection unavailable for job ${jobId}:`, error instanceof Error ? error.message : 'unknown');
          }
        }
        const { job: finalizedJob, result: pubResult } = await PublishingService.processJob(
          claimedJob.userId,
          claimedJob,
          pinterestToken,
          triggeredBy,
          false,
          async (youtubeJob) => {
            const videoId = youtubeJob.payload?.metadata?.videoId;
            if (typeof videoId !== 'string' || !videoId) {
              return {
                success: false,
                status: 'FAILED',
                error: 'Die YouTube-Video-ID fehlt.',
              };
            }
            try {
              const published = await publishExistingYouTubeVideo(
                process.env.FIREBASE_PROJECT_ID || 'gom-mar-akademie',
                youtubeJob.userId,
                videoId,
              );
              return {
                success: true,
                status: 'PUBLISHED',
                externalId: published.videoId,
                publishedUrl: published.videoUrl,
              };
            } catch (error) {
              return {
                success: false,
                status: 'FAILED',
                error: error instanceof Error ? error.message : 'Die YouTube-Veröffentlichung ist fehlgeschlagen.',
              };
            }
          },
          async (instagramJob) => {
            const imageBase64 = instagramJob.payload?.imageBase64;
            if (typeof imageBase64 !== 'string' || !imageBase64) {
              return {
                success: false,
                status: 'FAILED',
                error: 'Die Instagram-Grafik fehlt.',
              };
            }
            try {
              const published = await publishInstagramImage(
                process.env.FIREBASE_PROJECT_ID || 'gom-mar-akademie',
                instagramJob.userId,
                {
                  caption: instagramJob.payload?.description || instagramJob.payload?.title || '',
                  imageBase64,
                  publishingJobId: instagramJob.id,
                },
              );
              return {
                success: true,
                status: 'PUBLISHED',
                externalId: published.id,
                publishedUrl: published.url,
              };
            } catch (error) {
              return {
                success: false,
                status: 'FAILED',
                error: error instanceof Error ? error.message : 'Die Instagram-Veröffentlichung ist fehlgeschlagen.',
                publicationUncertain: error instanceof InstagramPublicationUncertainError,
              };
            }
          },
          async videoJob => {
            const { publishVideo } = await import('../../server/pinVideo.js');
            return publishVideo(process.env.VITE_FIREBASE_PROJECT_ID || 'gom-mar-akademie', videoJob.userId,
              pinterestToken, 'production', videoJob.contentId, videoJob.payload!);
          },
        );
        await saveServerPublishingJob(finalizedJob, claimResult.updateTime);
        await syncServerPublishingOutcome(finalizedJob);

        if (pubResult.success) {
          result.publishedCount++;
          result.details.push({
            jobId,
            platform: finalizedJob.platform,
            status: 'PUBLISHED',
            attempts: finalizedJob.attempts,
            publishedUrl: finalizedJob.publishedUrl,
          });
        } else {
          result.failedCount++;
          result.details.push({
            jobId,
            platform: finalizedJob.platform,
            status: finalizedJob.status,
            attempts: finalizedJob.attempts,
            error: pubResult.error,
          });
        }
      }
    } catch (err: unknown) {
      result.sweepFailed = true;
      logPublishingSweepFailure();
    } finally {
      try {
        result.emailDelivery = await runEmailCampaignDeliveries(process.env.VITE_FIREBASE_PROJECT_ID || 'gom-mar-akademie');
      } catch (err: unknown) {
        result.emailSweepFailed = true;
        console.error('[ServerSchedulerWorker] E-Mail-Kampagnenlauf fehlgeschlagen:', err instanceof Error ? err.message : String(err));
      }
      isSchedulerRunning = false;
      lastExecutionResult = result;
    }

    return result;
  }
}
