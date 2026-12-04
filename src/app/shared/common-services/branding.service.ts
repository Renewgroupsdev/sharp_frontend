import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { certSystemLogo } from '../utils/certificate-render.util';

interface Branding { logo_url: string | null; favicon_url: string | null; version: number | null }

/** What to do with one image when saving: keep it, replace it with a data URL, or go back to the built-in one. */
export type BrandChange = { kind: 'keep' } | { kind: 'set'; dataUrl: string } | { kind: 'reset' };

/** The built-in images, used until an admin uploads their own. Relative to <base href>, so they work in a sub-folder too. */
export const DEFAULT_LOGO = 'assets/sharp_logo.png';
export const DEFAULT_FAVICON = 'assets/favicon.png';

/** Image limits, the same as the server's. */
export const BRAND_LIMITS = { logo: 500 * 1024, favicon: 100 * 1024 } as const;

/**
 * The system logo and favicon. Loaded once at start (it is public, so the login page gets it too); the top bar and the
 * browser tab follow it. A version on every link means a replaced image is never shown from an old cache.
 */
@Injectable({ providedIn: 'root' })
export class BrandingService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiBaseUrl}/branding`;
  private readonly data = signal<Branding>({ logo_url: null, favicon_url: null, version: null });

  /** The logo to draw: the uploaded one, or the built-in. */
  readonly logo = computed(() => this.withVersion(this.data().logo_url) ?? DEFAULT_LOGO);
  readonly favicon = computed(() => this.withVersion(this.data().favicon_url) ?? DEFAULT_FAVICON);
  /** The uploaded logo, or null: the login page and the certificates keep their own built-in logo until one is uploaded. */
  readonly customLogo = computed(() => this.withVersion(this.data().logo_url));
  readonly hasCustomLogo = computed(() => !!this.data().logo_url);
  readonly hasCustomFavicon = computed(() => !!this.data().favicon_url);

  async load(): Promise<void> {
    try {
      this.set((await firstValueFrom(this.http.get<{ branding: Branding }>(this.url))).branding);
    } catch { /* keep the built-in images */ }
  }

  async save(logo: BrandChange, favicon: BrandChange): Promise<void> {
    const body: Record<string, unknown> = {};
    for (const [key, change] of [['logo', logo], ['favicon', favicon]] as const) {
      if (change.kind === 'set') body[key] = change.dataUrl;
      else if (change.kind === 'reset') body['remove_' + key] = true;
    }
    this.set((await firstValueFrom(this.http.put<{ branding: Branding }>(this.url, body))).branding);
  }

  private set(b: Branding): void {
    this.data.set(b);
    this.applyFavicon(this.favicon());
    certSystemLogo.set(this.customLogo());
  }

  private withVersion(url: string | null): string | null {
    return url ? `${url}${url.includes('?') ? '&' : '?'}v=${this.data().version ?? 0}` : null;
  }

  /** Points every <link rel="icon"> (and the Apple touch icon) of the page at the favicon. */
  private applyFavicon(href: string): void {
    const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"], link[rel="apple-touch-icon"]'));
    if (!links.length) {
      const link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
      links.push(link);
    }
    for (const link of links) { link.removeAttribute('sizes'); link.removeAttribute('type'); link.href = href; }
  }
}
