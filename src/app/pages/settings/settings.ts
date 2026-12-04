import { HttpClient } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/auth/auth.service';
import { apiErrorMessage } from '../../core/http/api.interceptor';
import { NavLayoutService, PrimaryColor, ThemeMode } from '../../services/nav-layout.service';
import { BRAND_LIMITS, BrandChange, BrandingService, DEFAULT_FAVICON, DEFAULT_LOGO } from '../../shared/common-services/branding.service';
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

type SettingsTab = 'appearance' | 'notifications' | 'live' | 'data';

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
  readonly tab = signal<SettingsTab>('appearance');

  // ---- Logo and favicon (Super Admin / Admin) ----
  readonly branding = inject(BrandingService);
  readonly logoChange = signal<BrandChange>({ kind: 'keep' });
  readonly faviconChange = signal<BrandChange>({ kind: 'keep' });
  readonly brandSaving = signal(false);
  /** What each image will look like once saved: the picked file, the built-in one, or what is live now. */
  readonly previewLogo = computed(() => this.preview(this.logoChange(), DEFAULT_LOGO, this.branding.logo()));
  readonly previewFavicon = computed(() => this.preview(this.faviconChange(), DEFAULT_FAVICON, this.branding.favicon()));
  readonly brandDirty = computed(() => this.logoChange().kind !== 'keep' || this.faviconChange().kind !== 'keep');

  // ---- What this role may see and change. A part of the page shows when the role holds its sub-module on Roles &
  // Permissions; each action inside it is a separate grant (a part can be visible but read-only).
  sees(part: 'a_settings_theme' | 'a_settings_brand' | 'a_settings_popup'): boolean { return this.auth.can(part, 'v'); }
  get canMode(): boolean { return this.auth.hasAction('a_settings_theme.mode'); }
  get canColor(): boolean { return this.auth.hasAction('a_settings_theme.color'); }
  get canBrand(): boolean { return this.sees('a_settings_brand'); }
  get canLogo(): boolean { return this.auth.hasAction('a_settings_brand.logo'); }
  get canFavicon(): boolean { return this.auth.hasAction('a_settings_brand.favicon'); }
  get canPopupBrowser(): boolean { return this.auth.hasAction('a_settings_popup.browser'); }
  get canPopupAll(): boolean { return this.auth.hasAction('a_settings_popup.everyone'); }

  /** A tab with nothing the role may see in it is left out of the menu. */
  private hasParts(tab: SettingsTab): boolean {
    if (tab === 'appearance') return this.sees('a_settings_theme') || this.sees('a_settings_brand');
    if (tab === 'notifications') return this.sees('a_settings_popup');
    return true;
  }

  /** True when the role holds the tab on Roles & Permissions (`a_settings.tab.<key>`). */
  can(tab: SettingsTab): boolean { return this.auth.hasTab('a_settings.tab.' + tab); }

  private preview(change: BrandChange, builtIn: string, live: string): string {
    return change.kind === 'set' ? change.dataUrl : change.kind === 'reset' ? builtIn : live;
  }

  private change(kind: 'logo' | 'favicon'): typeof this.logoChange { return kind === 'logo' ? this.logoChange : this.faviconChange; }

  pickFile(kind: 'logo' | 'favicon', event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !(kind === 'logo' ? this.canLogo : this.canFavicon)) return;
    const okType = kind === 'logo' ? /^image\/(png|jpeg|webp)$/.test(file.type) : /^image\/(png|webp|x-icon|vnd\.microsoft\.icon)$/.test(file.type) || /\.ico$/i.test(file.name);
    if (!okType) return void this.toast.error(`Could not use that ${kind}`, kind === 'logo' ? 'Use a PNG, JPG or WebP image.' : 'Use a PNG, ICO or WebP image.');
    if (file.size > BRAND_LIMITS[kind]) return void this.toast.error(`The ${kind} is too large`, `It must be ${BRAND_LIMITS[kind] / 1024} KB or smaller.`);
    const reader = new FileReader();
    reader.onload = () => {
      // An .ico may be read as a generic type; the server checks the real file either way.
      const dataUrl = String(reader.result).replace(/^data:(application\/octet-stream)?;/, 'data:image/x-icon;');
      this.change(kind).set({ kind: 'set', dataUrl });
    };
    reader.readAsDataURL(file);
  }

  resetBrand(kind: 'logo' | 'favicon'): void { this.change(kind).set({ kind: 'reset' }); }

  discardBrand(): void {
    this.logoChange.set({ kind: 'keep' });
    this.faviconChange.set({ kind: 'keep' });
  }

  async saveBrand(): Promise<void> {
    this.brandSaving.set(true);
    try {
      await this.branding.save(this.logoChange(), this.faviconChange());
      this.discardBrand();
      this.toast.success('Logo & favicon saved', 'The top bar and the browser tab now use them for everyone.');
    } catch (e) {
      this.toast.error('Could not save logo & favicon', apiErrorMessage(e));
    } finally {
      this.brandSaving.set(false);
    }
  }

  /** The sections on the left, in order; "Live updates" is for the Super Admin only. */
  readonly navItems = computed(() => {
    const items: { key: SettingsTab; label: string; desc: string; icon: string }[] = [
      { key: 'appearance', label: 'Appearance', desc: 'Theme and colours', icon: 'bi-palette' },
      { key: 'notifications', label: 'Desktop popup settings', desc: 'Browser alerts', icon: 'bi-bell' },
      { key: 'live', label: 'Live updates', desc: 'Chat and alerts delivery', icon: 'bi-broadcast' },
      { key: 'data', label: 'Data & about', desc: 'Local data, version', icon: 'bi-hdd' },
    ];
    return items.filter(i => this.can(i.key) && this.hasParts(i.key));
  });

  /** What to tell the person about desktop notifications on this browser: a short label, its colour and one line of help. */
  readonly browser = computed<{ label: string; tone: 'ok' | 'off' | 'warn'; help: string; canToggle: boolean }>(() => {
    if (!this.push.enabled()) return { label: 'Not offered', tone: 'off', help: 'An administrator has to turn on desktop notifications first.', canToggle: false };
    if (!this.push.supported) return { label: 'Not supported', tone: 'warn', help: 'On iPhone and iPad, add SHARP to the Home Screen first.', canToggle: false };
    if (this.push.permission() === 'denied') return { label: 'Blocked', tone: 'warn', help: 'Allow notifications for this site in the browser address bar, then reload.', canToggle: false };
    if (this.push.subscribed()) return { label: 'On', tone: 'ok', help: 'Clicking a notification opens that chat or page.', canToggle: true };
    return { label: 'Off', tone: 'off', help: 'Turn on to get alerts on this device.', canToggle: true };
  });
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
    // Open the first tab this role holds (a role may have lost Appearance, for instance).
    const first = this.navItems()[0]?.key;
    if (first && !this.navItems().some(i => i.key === this.tab())) this.tab.set(first);
    if (this.can('live')) void this.loadLive();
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

  openTab(tab: SettingsTab): void {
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
    if (!this.canPopupBrowser) return;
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
