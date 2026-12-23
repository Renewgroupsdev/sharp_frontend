import { Component, DestroyRef, inject } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth/auth.service';
import { BrandingService } from './shared/common-services/branding.service';
import { PermissionsService } from './shared/common-services/permissions.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  constructor() {
    // The system logo and favicon are public, so they load before anyone signs in.
    void inject(BrandingService).load();

    // Keep menus, tabs and buttons in step with Roles & Permissions: re-read the role's permissions on a page change and
    // when the tab is shown again (at most every few seconds), so a change reaches people who are already signed in.
    const perms = inject(PermissionsService);
    const auth = inject(AuthService);
    const refresh = () => { if (auth.isAuthenticated()) void perms.refreshIfStale(); };
    const nav = inject(Router).events.subscribe(e => { if (e instanceof NavigationEnd) refresh(); });
    const onShow = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onShow);
    inject(DestroyRef).onDestroy(() => { nav.unsubscribe(); document.removeEventListener('visibilitychange', onShow); });
  }
}
