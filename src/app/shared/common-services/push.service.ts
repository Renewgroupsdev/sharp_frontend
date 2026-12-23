import { HttpClient } from '@angular/common/http';
import { Injectable, effect, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/auth/auth.service';
import { ChatDockService } from './chat-dock.service';

const urlBase64ToBytes = (b64: string): Uint8Array => {
  const raw = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
};

/**
 * Desktop notifications that arrive with every SHARP tab closed (Web Push through a service worker). A person turns them on
 * once per browser in Settings. The worker (public/push-sw.js) shows the notification; clicking it opens the right chat or page.
 * Nothing here throws: where the browser cannot do it, the rest of the app is unaffected.
 */
@Injectable({ providedIn: 'root' })
export class PushService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly dock = inject(ChatDockService);
  private readonly api = environment.apiBaseUrl;

  readonly supported = typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  readonly permission = signal<NotificationPermission>(this.supported ? Notification.permission : 'denied');
  readonly subscribed = signal(false);
  /** Whether an admin switched desktop notifications on for everyone. */
  readonly enabled = signal(false);
  readonly busy = signal(false);

  constructor() {
    if (!this.supported) return;
    // The worker asks an already open tab to go to a page (no reload).
    navigator.serviceWorker.addEventListener('message', e => {
      const d = e.data as { type?: string; url?: string } | null;
      if (d?.type === 'sharp-open' && d.url) void this.router.navigateByUrl(d.url);
    });
    // A link such as /app/community?chat=12 opens that chat in the chat drawer.
    this.router.events.subscribe(e => {
      if (!(e instanceof NavigationEnd)) return;
      const tree = this.router.parseUrl(e.urlAfterRedirects);
      const chat = Number(tree.queryParams['chat']);
      if (!chat) return;
      this.dock.openChat(chat);
      void this.router.navigate([], { queryParams: { chat: null }, queryParamsHandling: 'merge', replaceUrl: true });
    });
    // After sign-in: ask for permission straight away (or, if already allowed, quietly re-register this browser so it belongs to
    // whoever is signed in now). Skipped for a browser where the person turned notifications off in Settings.
    effect(() => { if (this.auth.isAuthenticated()) void this.auto(); });
  }

  private optedOut(): boolean {
    try { return localStorage.getItem(`${environment.storagePrefix}push_off`) === '1'; } catch { return false; }
  }

  private setOptedOut(off: boolean): void {
    try { off ? localStorage.setItem(`${environment.storagePrefix}push_off`, '1') : localStorage.removeItem(`${environment.storagePrefix}push_off`); } catch { /* storage blocked */ }
  }

  /** Admin / Super Admin: offer desktop notifications to every login (or stop). Returns an error message, or null when it worked. */
  async setEnabledForAll(on: boolean): Promise<string | null> {
    try {
      await firstValueFrom(this.http.put(`${this.api}/push/enabled`, { enabled: on }));
      this.enabled.set(on);
      if (on) void this.auto(); // this click is the person's own permission prompt too
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : 'Could not change the setting.';
    }
  }

  /** Reads whether an admin switched notifications on (the Settings screen shows it). */
  async refreshEnabled(): Promise<void> {
    try { this.enabled.set((await firstValueFrom(this.http.get<{ enabled: boolean }>(`${this.api}/push/key`))).enabled); } catch { /* keep the last value */ }
  }

  private async auto(): Promise<void> {
    this.permission.set(Notification.permission);
    // Only while an admin has switched desktop notifications on for everyone.
    try { this.enabled.set((await firstValueFrom(this.http.get<{ enabled: boolean }>(`${this.api}/push/key`))).enabled); } catch { return; }
    if (!this.enabled() || this.optedOut() || Notification.permission === 'denied') return;
    await this.subscribe();
    // Firefox and Safari only show the prompt after a click or key press: ask again on the first one.
    if (Notification.permission === 'default') {
      const again = () => { window.removeEventListener('pointerdown', again); window.removeEventListener('keydown', again); void this.subscribe(); };
      window.addEventListener('pointerdown', again, { once: true });
      window.addEventListener('keydown', again, { once: true });
    }
  }

  /** Turns desktop notifications on for this browser. Returns an error message, or null when it worked. */
  async enable(): Promise<string | null> {
    // (The automatic prompt after sign-in is not tied to the Settings permission: it only follows the master switch.)
    this.setOptedOut(false);

    return this.subscribe();
  }

  private async subscribe(): Promise<string | null> {
    if (!this.supported) return 'This browser does not support desktop notifications.';
    if (this.busy()) return null;
    this.busy.set(true);
    try {
      const permission = await Notification.requestPermission();
      this.permission.set(permission);
      if (permission !== 'granted') return 'Notifications are blocked. Allow them for this site in the browser address bar, then try again.';
      const reg = await this.register();
      const { enabled, public_key } = await firstValueFrom(this.http.get<{ enabled: boolean; public_key: string | null }>(`${this.api}/push/key`));
      this.enabled.set(enabled);
      if (!enabled) return 'Desktop notifications are turned off by an administrator.';
      if (!public_key) return 'The server could not create its notification keys.';
      const sub = (await reg.pushManager.getSubscription())
        ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToBytes(public_key) as BufferSource });
      await firstValueFrom(this.http.post(`${this.api}/push/subscribe`, sub.toJSON()));
      this.subscribed.set(true);
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : 'Could not turn on desktop notifications.';
    } finally {
      this.busy.set(false);
    }
  }

  async disable(): Promise<void> {
    this.setOptedOut(true);
    this.busy.set(true);
    try {
      const sub = await (await this.register()).pushManager.getSubscription();
      if (sub) {
        await firstValueFrom(this.http.post(`${this.api}/push/unsubscribe`, { endpoint: sub.endpoint })).catch(() => undefined);
        await sub.unsubscribe();
      }
      this.subscribed.set(false);
    } catch { /* nothing to undo */ } finally {
      this.busy.set(false);
    }
  }

  /** The worker file sits next to index.html, so it is found under whatever path the app is served from. */
  private async register(): Promise<ServiceWorkerRegistration> {
    await navigator.serviceWorker.register(new URL('push-sw.js', document.baseURI).href, { scope: new URL('./', document.baseURI).pathname });
    return navigator.serviceWorker.ready;
  }
}
