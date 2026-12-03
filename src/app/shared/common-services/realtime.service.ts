import { HttpClient } from '@angular/common/http';
import { Injectable, effect, inject } from '@angular/core';
import type { FirebaseApp } from 'firebase/app';
import type { Database } from 'firebase/database';
import Echo from 'laravel-echo';
import Pusher from 'pusher-js';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/auth/auth.service';
import { CommunityMessage } from '../models/community.model';
import { LiveNotification } from '../models/notification.model';

/** Public ids contain characters a channel name cannot (SH2026/THC/0413), so the API names a person's channels by the id in hex. */
const hexOf = (id: string): string => Array.from(new TextEncoder().encode(id), b => b.toString(16).padStart(2, '0')).join('');

/** How this browser should connect, as the API reports it (GET /realtime/config). The Super Admin picks the provider in Settings. */
/** Unguessable path segments the API hands this person: their own channels, and one per group they may read. */
interface FirebaseKeys { n: string; c: string; g: Record<string, string> }

interface RealtimeConfig {
  provider: 'reverb' | 'firebase' | 'none';
  reverb?: { key: string | null };
  firebase?: { apiKey: string; authDomain: string; databaseURL: string; projectId: string; appId: string; keys: FirebaseKeys };
}

type Handlers = {
  posted?: (m: CommunityMessage) => void;
  removed?: (messageId: number) => void;
};

type FirebaseEvent = { ts?: number; [k: string]: unknown };

/**
 * Live updates (chat, notifications), over Laravel Reverb (WebSockets) or Firebase Realtime Database, whichever the Super Admin
 * chose in Settings. One shared connection, opened on first use and closed when the person signs out. Reverb private channels
 * are authorised with the sign-in cookie; Firebase paths end in unguessable keys the API gives only to the person they belong to,
 * so a person can only find their own notifications and the groups they may read.
 *
 * Chat never depends on it: if the server is down, nothing here throws and the screens keep their slow refresh.
 */
@Injectable({ providedIn: 'root' })
export class RealtimeService {
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private echo: Echo<'reverb'> | null = null;
  private fb: { app: FirebaseApp; db: Database } | null = null;
  private config: Promise<RealtimeConfig> | null = null;
  private fbKeys: FirebaseKeys | null = null;
  private startedAt = Date.now();

  constructor() {
    effect(() => {
      if (!this.auth.isAuthenticated()) this.disconnect();
    });
  }

  /** Live messages of one group. Returns the function that stops listening. */
  listenGroup(groupId: number, handlers: Handlers): () => void {
    return this.subscribe({
      reverb: echo => {
        const channel = echo.private(`community.group.${groupId}`);
        const posted = (e: { message: CommunityMessage }) => handlers.posted?.(e.message);
        const removed = (e: { message_id: number }) => handlers.removed?.(e.message_id);
        if (handlers.posted) channel.listen('.message.posted', posted);
        if (handlers.removed) channel.listen('.message.removed', removed);
        return () => {
          if (handlers.posted) channel.stopListening('.message.posted', posted);
          if (handlers.removed) channel.stopListening('.message.removed', removed);
        };
      },
      firebase: (db, watch, keys) => {
        const key = keys.g[groupId];
        if (!key) return () => undefined;
        return watch(db, `rt/g/${key}`, e => {
          if (e['event'] === 'posted' && e['message']) handlers.posted?.(e['message'] as CommunityMessage);
          if (e['event'] === 'removed' && typeof e['message_id'] === 'number') handlers.removed?.(e['message_id']);
        });
      },
    });
  }

  /** A new notification for the signed-in person, pushed the moment it is stored. */
  listenNotifications(userId: string, onNotification: (n: LiveNotification) => void): () => void {
    return this.subscribe({
      reverb: echo => {
        const channel = echo.private(`notifications.${hexOf(userId)}`);
        channel.listen('.notification.created', onNotification);
        return () => channel.stopListening('.notification.created', onNotification);
      },
      firebase: (db, watch, keys) => watch(db, `rt/n/${keys.n}`, n => onNotification(n as unknown as LiveNotification)),
    });
  }

  /** The signed-in person's chat list changed (a personal chat started, added to or removed from a group). */
  listenChats(userId: string, onChange: () => void): () => void {
    return this.subscribe({
      reverb: echo => {
        const channel = echo.private(`community.user.${hexOf(userId)}`);
        channel.listen('.community.changed', onChange);
        return () => channel.stopListening('.community.changed', onChange);
      },
      // The list of groups changed, so fetch the new group keys first; the screens then subscribe to the new groups.
      firebase: (db, watch, keys) => watch(db, `rt/c/${keys.c}`, () => { void this.refreshFirebaseKeys().finally(onChange); }),
    });
  }

  /** Runs the setup for the provider in use once it is known. Nothing here throws; the returned function cancels it all. */
  private subscribe(setup: {
    reverb: (echo: Echo<'reverb'>) => () => void;
    firebase: (db: Database, watch: (db: Database, path: string, handler: (v: FirebaseEvent) => void) => () => void, keys: FirebaseKeys) => () => void;
  }): () => void {
    let cancelled = false;
    let stop: (() => void) | null = null;
    void (async () => {
      try {
        const cfg = await this.loadConfig();
        if (cancelled || !this.auth.hasSession()) return;
        if (cfg.provider === 'firebase') {
          const db = await this.connectFirebase(cfg);
          const { ref, onChildAdded } = await import('firebase/database');
          if (db && cfg.firebase && !cancelled) {
            stop = setup.firebase(db, (d, path, handler) => onChildAdded(ref(d, path), snap => {
              const v = snap.val() as FirebaseEvent | null;
              // Events are removed right after they are written; ignore any leftover older than this session.
              if (v && (typeof v.ts !== 'number' || v.ts >= this.startedAt - 10_000)) handler(v);
            }), this.fbKeys ?? cfg.firebase.keys);
          }
        } else if (cfg.provider === 'reverb' && !environment.production) {
          // Reverb is for local development only; a production build never opens a WebSocket to it.
          const echo = this.connectReverb(cfg.reverb?.key || environment.realtime.key);
          if (echo && !cancelled) stop = setup.reverb(echo);
        }
        if (cancelled) { stop?.(); stop = null; }
      } catch { /* live updates are optional: screens keep their slow refresh */ }
    })();
    return () => { cancelled = true; try { stop?.(); } catch { /* already closed */ } stop = null; };
  }

  private loadConfig(): Promise<RealtimeConfig> {
    this.config ??= firstValueFrom(this.http.get<RealtimeConfig>(`${environment.apiBaseUrl}/realtime/config`))
      .catch((): RealtimeConfig => { this.config = null; return { provider: 'reverb' }; });
    return this.config;
  }

  private async connectFirebase(cfg: RealtimeConfig): Promise<Database | null> {
    if (this.fb) return this.fb.db;
    const f = cfg.firebase;
    if (!f) return null;
    const [{ initializeApp }, { getDatabase }] = await Promise.all([import('firebase/app'), import('firebase/database')]);
    // The first caller wins; callers that arrived meanwhile reuse the connection.
    const existing = (this as RealtimeService).fb;
    if (existing) return existing.db;
    const app = initializeApp({ apiKey: f.apiKey, authDomain: f.authDomain, databaseURL: f.databaseURL, projectId: f.projectId, appId: f.appId }, `sharp-${Date.now()}`);
    this.fbKeys = f.keys;
    this.startedAt = Date.now();
    this.fb = { app, db: getDatabase(app) };
    return this.fb.db;
  }

  /** The group keys list the groups this person may read; fetch them again after the group list changes. */
  private async refreshFirebaseKeys(): Promise<void> {
    if (!this.fb) return;
    try {
      this.config = null;
      const cfg = await this.loadConfig();
      if (cfg.provider === 'firebase' && cfg.firebase) this.fbKeys = cfg.firebase.keys;
    } catch { /* keep the current keys */ }
  }

  private connectReverb(key: string): Echo<'reverb'> | null {
    if (this.echo) return this.echo;
    const cfg = environment.realtime;
    if (!key || !this.auth.hasSession()) return null;
    try {
      (window as unknown as { Pusher: typeof Pusher }).Pusher = Pusher;
      this.echo = new Echo({
        broadcaster: 'reverb',
        key,
        wsHost: cfg.host || window.location.hostname,
        wsPort: cfg.port,
        wssPort: cfg.port,
        forceTLS: cfg.secure,
        enabledTransports: ['ws', 'wss'],
        authEndpoint: cfg.authEndpoint,
        // Private channels are authorised with the HttpOnly sign-in cookie, so the request must carry credentials.
        authorizer: (channel: { name: string }) => ({
          authorize: (socketId: string, callback: (error: Error | null, data?: unknown) => void) => {
            fetch(cfg.authEndpoint, {
              method: 'POST', credentials: 'include',
              headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' },
              body: JSON.stringify({ socket_id: socketId, channel_name: channel.name }),
            })
              .then(r => (r.ok ? r.json() : Promise.reject(new Error(`Channel auth failed (${r.status})`))))
              .then(data => callback(null, data))
              .catch(e => callback(e as Error));
          },
        }),
      });
    } catch {
      this.echo = null;
    }
    return this.echo;
  }

  private disconnect(): void {
    try { this.echo?.disconnect(); } catch { /* already closed */ }
    this.echo = null;
    this.config = null;
    const fb = this.fb;
    this.fb = null;
    this.fbKeys = null;
    if (fb) void import('firebase/app').then(({ deleteApp }) => deleteApp(fb.app)).catch(() => undefined);
  }
}
