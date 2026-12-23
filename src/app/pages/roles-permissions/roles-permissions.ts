import { NgTemplateOutlet } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { apiErrorMessage } from '../../core/http/api.interceptor';
import { ActivityLogService } from '../../shared/common-services/activity-log.service';
import { ASSIGNABLE_ROLES, PermAction, PermNode, PermTab, PermissionsService } from '../../shared/common-services/permissions.service';
import { ToastService } from '../../shared/common-services/toast.service';

/**
 * Assign Permissions, module first: pick a module on the left, then for every part of it, every tab and every action choose
 * which roles hold it. A role chip is on or off. Turning a role off on a module or part also turns it off on everything inside;
 * turning it on for a tab or action opens the module and parts above it, so the menu item shows. A role added to the role list
 * appears as one more chip everywhere, off until it is ticked. Nothing is saved until Save.
 */
@Component({
  selector: 'app-roles-permissions',
  standalone: true,
  imports: [NgTemplateOutlet],
  templateUrl: './roles-permissions.html',
  styleUrls: ['../../shared/styles/erp-page.scss', './roles-permissions.scss'],
})
export class RolesPermissions implements OnInit {
  private readonly perms = inject(PermissionsService);
  private readonly log = inject(ActivityLogService);
  private readonly toast = inject(ToastService);

  /** Super Admin is hidden from every other login; their grants stay as saved. */
  readonly roles = ASSIGNABLE_ROLES.filter(r => r.value !== 'super_admin' || inject(AuthService).isSuperAdmin());
  readonly nodes = signal<PermNode[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly dirty = signal(false);
  readonly search = signal('');
  private readonly chosen = signal<string | null>(null);
  /** Bumped on every change, so counts redraw after the tree is edited in place. */
  private readonly version = signal(0);

  /** The modules on the left, filtered by the search box (a module matches on its own name or anything inside it). */
  readonly list = computed(() => this.nodes().filter(n => this.matches(n)));

  /** The module being edited: the chosen one, or the first in the list when none is chosen or it was filtered out. */
  readonly current = computed(() => this.list().find(n => n.slug === this.chosen()) ?? this.list()[0] ?? null);

  async ngOnInit(): Promise<void> {
    try {
      this.nodes.set(await this.perms.tree());
    } catch (e) {
      this.error.set(apiErrorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  /** Parts the person has opened; every part starts folded. */
  private readonly opened = signal<ReadonlySet<string>>(new Set());

  isOpen = (slug: string): boolean => this.opened().has(slug);

  toggleOpen(slug: string): void {
    this.opened.update(s => { const next = new Set(s); if (!next.delete(slug)) next.add(slug); return next; });
  }

  /** Every part of the open module, however deep. */
  private partSlugs(node: PermNode): string[] { return node.sub_modules.flatMap(p => [p.slug, ...this.partSlugs(p)]); }

  expandAll(): void {
    const m = this.current();
    if (m) this.opened.update(s => new Set([...s, ...this.partSlugs(m)]));
  }

  collapseAll(): void {
    const m = this.current();
    if (m) { const mine = new Set(this.partSlugs(m)); this.opened.update(s => new Set([...s].filter(x => !mine.has(x)))); }
  }

  /** True when the open module has parts to fold. */
  readonly hasParts = computed(() => (this.current()?.sub_modules.length ?? 0) > 0);

  choose(slug: string): void { this.chosen.set(slug); }

  isCurrent(node: PermNode): boolean { return node.slug === this.current()?.slug; }

  /** True when the role holds this node, tab or action. */
  on = (roles: string[], role: string): boolean => { this.version(); return roles.includes(role); };

  /** How many roles hold a module (the number on the left). */
  roleCount = (node: PermNode): number => { this.version(); return node.roles.length; };

  /** The text of a module's summary: its parts, tabs and actions. */
  facts(node: PermNode): string {
    const parts = node.sub_modules.length;
    const tabs = node.tabs.length + node.sub_modules.reduce((n, c) => n + c.tabs.length, 0);
    const actions = node.actions.length + node.sub_modules.reduce((n, c) => n + c.actions.length, 0);
    return [parts ? `${parts} part${parts === 1 ? '' : 's'}` : '', tabs ? `${tabs} tab${tabs === 1 ? '' : 's'}` : '', actions ? `${actions} action${actions === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ') || 'Page access only';
  }

  private matches(node: PermNode): boolean {
    const q = this.search().trim().toLowerCase();
    if (!q) return true;
    return node.name.toLowerCase().includes(q) || node.slug.toLowerCase().includes(q)
      || node.tabs.some(t => t.name.toLowerCase().includes(q)) || node.actions.some(a => a.name.toLowerCase().includes(q))
      || node.sub_modules.some(c => this.matches(c));
  }

  /** Super Admin keeps Roles & Permissions, so nobody can lock themselves out of this page. */
  locked = (slug: string, role: string): boolean => role === 'super_admin' && (slug === 'a_roles' || slug === 'a_roles.edit');

  private add(roles: string[], role: string): string[] { return roles.includes(role) ? roles : [...roles, role]; }
  private drop(roles: string[], role: string): string[] { return roles.filter(r => r !== role); }
  private touch(): void { this.dirty.set(true); this.version.update(v => v + 1); }

  /** The modules above this one, from the top. */
  private ancestors(slug: string, nodes: PermNode[] = this.nodes(), trail: PermNode[] = []): PermNode[] | null {
    for (const n of nodes) {
      if (n.slug === slug) return trail;
      const found = this.ancestors(slug, n.sub_modules, [...trail, n]);
      if (found) return found;
    }
    return null;
  }

  /** The modules from the top down to the one that holds this tab or action. */
  private owners(slug: string, nodes: PermNode[] = this.nodes()): PermNode[] {
    for (const n of nodes) {
      if (n.tabs.some(t => t.slug === slug) || n.actions.some(a => a.slug === slug)) return [n];
      const below = this.owners(slug, n.sub_modules);
      if (below.length) return [n, ...below];
    }
    return [];
  }

  /** A module or part: on opens it (and the modules above it); off also takes the role off everything inside. */
  toggleNode(node: PermNode, role: string): void {
    if (this.locked(node.slug, role) && node.roles.includes(role)) return;
    if (!node.roles.includes(role)) {
      node.roles = this.add(node.roles, role);
      for (const up of this.ancestors(node.slug) ?? []) up.roles = this.add(up.roles, role);
    } else {
      const cascade = (n: PermNode) => {
        if (!this.locked(n.slug, role)) n.roles = this.drop(n.roles, role);
        n.actions.forEach(a => { if (!this.locked(a.slug, role)) a.roles = this.drop(a.roles, role); });
        n.tabs.forEach(t => { t.roles = this.drop(t.roles, role); });
        n.sub_modules.forEach(cascade);
      };
      cascade(node);
    }
    this.touch();
  }

  toggleAction(action: PermAction, role: string): void { this.flip(action, role); }

  toggleTab(tab: PermTab, role: string): void { this.flip(tab, role); }

  private flip(item: PermAction | PermTab, role: string): void {
    if (this.locked(item.slug, role) && item.roles.includes(role)) return;
    if (item.roles.includes(role)) {
      item.roles = this.drop(item.roles, role);
    } else {
      item.roles = this.add(item.roles, role);
      for (const owner of this.owners(item.slug)) owner.roles = this.add(owner.roles, role); // holding it opens the module, so the menu item shows
    }
    this.touch();
  }

  /** Every role on or off for one row (a node, tab or action): the quick "all" / "none" of a row. */
  setAll(node: PermNode | PermAction | PermTab, on: boolean): void {
    for (const r of this.roles) {
      const holds = node.roles.includes(r.value);
      if (holds === on) continue;
      if ('sub_modules' in node) this.toggleNode(node, r.value);
      else this.flip(node, r.value);
    }
  }

  async save(): Promise<void> {
    this.saving.set(true);
    try {
      await this.perms.save(this.nodes());
      this.log.record('Roles & Permissions', 'Permissions saved');
      this.dirty.set(false);
      this.toast.success('Permissions saved', 'Everyone sees the change the next time they sign in or reload.');
    } catch (e) {
      this.toast.error('Could not save the permissions', apiErrorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }

  async reset(): Promise<void> {
    if (!(await this.toast.confirm('Reset permissions?', 'Every role goes back to the default permissions.', 'Yes, reset'))) return;
    try {
      this.nodes.set(await this.perms.reset());
      this.dirty.set(false);
      this.log.record('Roles & Permissions', 'Permissions reset to defaults');
      this.toast.success('Permissions reset');
    } catch (e) {
      this.toast.error('Could not reset', apiErrorMessage(e));
    }
  }
}
