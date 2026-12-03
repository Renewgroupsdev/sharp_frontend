import { HttpClient } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/auth/auth.service';
import { apiErrorMessage } from '../../core/http/api.interceptor';
import { NavLayoutService, PrimaryColor, ThemeMode } from '../../services/nav-layout.service';
import { PushService } from '../../shared/common-services/push.service';
import { ToastService } from '../../shared/common-services/toast.service';

/** How live updates (notifications, chat) travel; the API never sends the secrets back, only whether they are saved. */
interface LiveSettings {
  provider: 'reverb' | 'firebase';
  reverb_key: string | null;
  has_reverb_secret: boolean;
  firebase_api_key: string | null;
  firebase_project_id: string | null;
  firebase_database_url: string | null;
  firebase_app_id: string | null;
  firebase_auth_domain: string | null;
  has_database_secret: boolean;
}

type LiveTextField = 'reverb_key' | 'firebase_api_key' | 'firebase_project_id' | 'firebase_database_url' | 'firebase_app_id' | 'firebase_auth_domain';

@Component({
  selector: 'app-settings',
  standalone: true,
  templateUrl: './settings.html',
  styleUrls: ['../../shared/styles/erp-page.scss', './settings.scss'],
})
export class Settings implements OnInit {
  private readonly toast = inject(ToastService);
  private readonly http = inject(HttpClient);
  private readonly liveUrl = `${environment.apiBaseUrl}/realtime/settings`;
  readonly nav = inject(NavLayoutService);
  readonly push = inject(PushService);
  readonly auth = inject(AuthService);

  readonly live = signal<LiveSettings | null>(null);
  readonly saving = signal(false);
  /** A production build offers Firebase only; Reverb is for local development. */
  readonly reverbAvailable = !environment.production;
  readonly tab = signal<'appearance' | 'live' | 'data'>('appearance');
  readonly testResult = signal<{ works: boolean; message: string } | null>(null);
  /** Secrets are write-only: left blank they keep the saved value. */
  reverbSecret = '';
  databaseSecret = '';

  readonly themes: { value: ThemeMode; label: string }[] = [{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }];
  readonly colors: { value: Exclude<PrimaryColor, 'custom'>; hex: string }[] = [
    { value: 'renew', hex: '#0369a1' }, { value: 'green', hex: '#18b875' }, { value: 'blue', hex: '#2d7ff9' },
    { value: 'purple', hex: '#8b5cf6' }, { value: 'teal', hex: '#0f9f91' },
  ];

  ngOnInit(): void {
    if (this.auth.role() === 'Super Admin') void this.loadLive();
    void this.push.refreshEnabled();
  }

  private async loadLive(): Promise<void> {
    try {
      const settings = (await firstValueFrom(this.http.get<{ settings: LiveSettings }>(this.liveUrl))).settings;
      // Only Firebase is offered in production, so the form starts on it (it applies when saved).
      this.live.set(this.reverbAvailable ? settings : { ...settings, provider: 'firebase' });
    } catch (e) {
      this.toast.error('Could not load live update settings', apiErrorMessage(e));
    }
  }

  setField(field: LiveTextField, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.live.update(s => (s ? { ...s, [field]: value } : s));
  }

  openTab(tab: 'appearance' | 'live' | 'data'): void {
    this.tab.set(tab);
    this.testResult.set(null);
  }

  setProvider(provider: 'reverb' | 'firebase'): void {
    this.testResult.set(null);
    this.live.update(s => (s ? { ...s, provider } : s));
  }

  setReverbSecret(event: Event): void { this.reverbSecret = (event.target as HTMLInputElement).value; }

  setDatabaseSecret(event: Event): void { this.databaseSecret = (event.target as HTMLInputElement).value; }

  async saveLive(): Promise<void> {
    const s = this.live();
    if (!s) return;
    this.saving.set(true);
    this.testResult.set(null);
    try {
      const res = await firstValueFrom(this.http.put<{ settings: LiveSettings }>(this.liveUrl, {
        provider: s.provider, reverb_key: s.reverb_key, reverb_secret: this.reverbSecret,
        firebase_api_key: s.firebase_api_key, firebase_project_id: s.firebase_project_id, firebase_database_url: s.firebase_database_url,
        firebase_app_id: s.firebase_app_id, firebase_auth_domain: s.firebase_auth_domain, firebase_database_secret: this.databaseSecret,
      }));
      this.live.set(res.settings);
      this.reverbSecret = '';
      this.databaseSecret = '';
      this.toast.success('Live updates saved', `Notifications and chat now use ${res.settings.provider === 'firebase' ? 'Firebase' : 'Reverb'}. Open screens switch on their next reload.`);
    } catch (e) {
      this.toast.error('Could not save', apiErrorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }

  async testProvider(provider: 'reverb' | 'firebase'): Promise<void> {
    this.testResult.set(null);
    try {
      this.testResult.set(await firstValueFrom(this.http.post<{ works: boolean; message: string }>(`${this.liveUrl}/test`, { provider })));
    } catch (e) {
      this.testResult.set({ works: false, message: apiErrorMessage(e) });
    }
  }

  async togglePushForAll(): Promise<void> {
    const on = !this.push.enabled();
    const error = await this.push.setEnabledForAll(on);
    if (error) this.toast.error('Desktop notifications', error);
    else this.toast.success(on ? 'Turned on for everyone' : 'Turned off for everyone', on ? 'Every login is asked to allow desktop notifications when SHARP loads.' : 'No desktop notifications will be sent.');
  }

  async togglePush(): Promise<void> {
    if (this.push.subscribed()) {
      await this.push.disable();
      this.toast.success('Desktop notifications off', 'This browser will no longer get them.');
      return;
    }
    const error = await this.push.enable();
    if (error) this.toast.error('Desktop notifications', error);
    else this.toast.success('Desktop notifications on', 'You will get chat and notification alerts here even when SHARP is closed.');
  }

  customColor(event: Event): void {
    this.nav.setCustomPrimaryColor((event.target as HTMLInputElement).value);
  }

  /** Clears this browser's cached copies only; records, permissions and logs on the server are untouched. */
  async clearLocalData(): Promise<void> {
    if (!(await this.toast.confirm('Clear local data?', 'Locally cached data and preferences in this browser are cleared and the page reloads. Records, permissions and logs saved on the server are not changed.', 'Yes, clear'))) return;
    try {
      Object.keys(localStorage).filter(k => k.startsWith(environment.storagePrefix) && !['token', 'user'].includes(k.slice(environment.storagePrefix.length))).forEach(k => localStorage.removeItem(k));
    } catch { /* storage blocked */ }
    location.reload();
  }
}
