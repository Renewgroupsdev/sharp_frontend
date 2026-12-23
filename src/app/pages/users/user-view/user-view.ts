import { CertificateActionsService } from '../../../shared/common-services/certificate-actions.service';
import { AttendanceSummary } from '../../../shared/components/attendance-summary/attendance-summary';
import { AuthService } from '../../../core/auth/auth.service';
import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { ROLE_ACCESS } from '../../../core/data/models';
import { apiErrorMessage } from '../../../core/http/api.interceptor';
import { AttendanceService } from '../../../shared/common-services/attendance.service';
import { AuditEntry, AuditLogsApi } from '../../../shared/common-services/audit-logs-api.service';
import { BatchesService } from '../../../shared/common-services/batches.service';
import { CertificatesApi } from '../../../shared/common-services/certificates-api.service';
import { LearningApi, LearningApiResource } from '../../../shared/common-services/learning-api.service';
import { ToastService } from '../../../shared/common-services/toast.service';
import { UserActionsService } from '../../../shared/common-services/user-actions.service';
import { StudentCourses, UsersApi } from '../../../shared/common-services/users-api.service';
import { UsersService } from '../../../shared/common-services/users.service';
import { CanActionDirective } from '../../../shared/directives/can-action.directive';
import { AttendanceRecord } from '../../../shared/models/attendance.model';
import { Certificate } from '../../../shared/models/certificate.model';
import { CertQrCard, qrStatusLabel, withQrImages } from '../../../shared/utils/certificate-qr.util';
import { learningStatusOf } from '../../../shared/common-services/learning.service';
import { ModuleProgress } from '../../../shared/models/learning.model';
import { BATCH_ROLES } from '../../../shared/models/user.model';

type TabKey = 'details' | 'biography' | 'learning' | 'attendance' | 'certificates' | 'logs' | 'account';

interface Course extends LearningApiResource { status: string }

/**
 * Profile of a user in a wide side panel. Tabs: Details (with the biography for everyone but students), and for students
 * their learning progress per course, attendance and certificates; then the activity log and the account actions.
 * Each tab loads its data the first time it is opened. Closes with `'edit'` when the Edit button is used.
 */
@Component({
  selector: 'app-user-view',
  standalone: true,
  imports: [CommonModule, MatDialogModule, CanActionDirective, AttendanceSummary],
  templateUrl: './user-view.html',
  styleUrls: ['./user-view.scss'],
})
export class UserView {
  private readonly dialogRef = inject(MatDialogRef<UserView, 'edit'>);
  private readonly data = inject<{ userId: string; focus?: string }>(MAT_DIALOG_DATA);
  private readonly users = inject(UsersService);
  private readonly batches = inject(BatchesService);
  private readonly actions = inject(UserActionsService);
  private readonly learningApi = inject(LearningApi);
  private readonly attendanceStore = inject(AttendanceService);
  private readonly certificatesApi = inject(CertificatesApi);
  private readonly auditApi = inject(AuditLogsApi);
  private readonly toast = inject(ToastService);
  protected readonly auth = inject(AuthService);
  private readonly usersApi = inject(UsersApi);

  /** Courses this student could be enrolled in, and which of their courses were given to them directly. */
  readonly enrollable = signal<StudentCourses>({ enrolled: [], available: [] });
  readonly pickCourse = signal<number | null>(null);
  readonly enrolling = signal(false);
  protected readonly canEnroll = computed(() => this.isStudent() && this.auth.can('a_users', 'u') && this.auth.hasActionAccess('a_users_learning.enroll'));
  protected isDirect(courseId: number): boolean { return this.enrollable().enrolled.some(c => c.id === courseId && c.direct); }

  async enrollNow(): Promise<void> {
    const id = this.pickCourse();
    if (!id || this.enrolling()) return;
    this.enrolling.set(true);
    try {
      this.enrollable.set(await this.usersApi.enrollInCourse(this.data.userId, id));
      this.pickCourse.set(null);
      this.toast.success('Student enrolled in the course');
      await this.reloadLearning();
    } catch (e) {
      this.toast.error('Could not enroll', apiErrorMessage(e));
    } finally {
      this.enrolling.set(false);
    }
  }

  async unenroll(courseId: number): Promise<void> {
    try {
      this.enrollable.set(await this.usersApi.unenrollFromCourse(this.data.userId, courseId));
      this.toast.success('Course removed from the student');
      await this.reloadLearning();
    } catch (e) {
      this.toast.error('Could not remove the course', apiErrorMessage(e));
    }
  }

  private async reloadLearning(): Promise<void> {
    const sid = this.data.userId;
    this.courses.set((await this.learningApi.list({ q: sid })).filter(r => r.student_id === sid).map(r => ({ ...r, status: learningStatusOf(r.progress) })));
    this.loaded.delete('certificates');
  }

  readonly tab = signal<TabKey>((this.data.focus as TabKey | undefined) ?? 'details');
  readonly user = computed(() => this.users.get(this.data.userId));
  readonly isStudent = computed(() => this.user()?.r === 'Student');
  readonly access = computed(() => ROLE_ACCESS[this.user()?.r as keyof typeof ROLE_ACCESS] ?? '');
  readonly canChangeBatch = computed(() => BATCH_ROLES.includes(this.user()?.r ?? ''));
  readonly batchNames = computed(() => this.batches.names());

  /** The ribbon: students get learning, attendance and certificates; the activity log shows only for roles that may view Logs Management. */
  /** Opened from another module (`focus`): Details plus that module's tab only. From User Management: every tab. */
  private readonly allTabs = computed<{ key: TabKey; label: string; icon: string }[]>(() => [
    ...(this.auth.hasPart('a_users_profile') ? [{ key: 'details' as const, label: 'Details', icon: 'bi-person-vcard' }] : []),
    ...(this.isStudent() || !this.auth.hasPart('a_users_profile') ? [] : [{ key: 'biography' as const, label: 'Biography', icon: 'bi-journal-text' }]),
    // A student's learning, attendance and certificates show only to roles that hold those modules.
    ...(this.isStudent() && this.auth.can('a_learn', 'v') && this.auth.hasPart('a_users_learning') ? [{ key: 'learning' as const, label: 'Learning', icon: 'bi-play-circle' }] : []),
    ...(this.isStudent() && this.auth.can('a_attend', 'v') && this.auth.hasPart('a_users_attend') ? [{ key: 'attendance' as const, label: 'Attendance', icon: 'bi-calendar-check' }] : []),
    ...(this.isStudent() && this.auth.can('a_certs', 'v') && this.auth.hasPart('a_users_certs') ? [{ key: 'certificates' as const, label: 'Certificates', icon: 'bi-award' }] : []),
    // The log is read from the server, which only gives it to roles that hold Logs Management.
    ...(this.auth.can('a_logs', 'v') && this.auth.hasPart('a_users_logs') ? [{ key: 'logs' as const, label: 'Activity logs', icon: 'bi-list-check' }] : []),
  ]);
  readonly tabs = computed(() => (this.data.focus ? this.allTabs().filter(t => t.key === 'details' || t.key === this.data.focus) : this.allTabs()));

  /** A role without the Profile part would open on a tab it does not hold: move to the first tab it does. */
  private readonly keepTabAllowed = effect(() => {
    const keys = this.tabs().map(t => t.key);
    if (keys.length && !keys.includes(this.tab())) this.tab.set(keys[0]);
  });

  readonly courses = signal<Course[]>([]);
  readonly records = signal<AttendanceRecord[]>([]);
  readonly certs = signal<Certificate[]>([]);
  private readonly certActions = inject(CertificateActionsService);
  /** The student's certificate QR codes, one per enrolled course. */
  readonly qrCards = signal<CertQrCard[]>([]);
  protected readonly qrLabel = qrStatusLabel;

  /** One card per course: the certificate (if any) and the course QR together, as on the student's own page. */
  readonly certRows = computed(() => {
    const certs = this.certs();
    const pick = (courseId: number) => certs.find(c => c.course_id === courseId && c.status === 'Issued') ?? certs.find(c => c.course_id === courseId);
    const rows = this.qrCards().map(q => ({ key: 'q' + q.course_id, course: q.course, courseId: q.course_id, cert: pick(q.course_id), qr: q as CertQrCard | undefined, progress: q.progress, done: q.status !== 'in_progress' }));
    const seen = new Set(rows.map(x => x.courseId));
    const extra = certs.filter(c => !seen.has(c.course_id) && pick(c.course_id) === c)
      .map(c => ({ key: 'c' + c.id, course: c.course, courseId: c.course_id, cert: c as Certificate | undefined, qr: undefined as CertQrCard | undefined, progress: 100, done: true }));
    return [...rows, ...extra];
  });
  protected certStatus(c?: Certificate): { text: string; tone: string } {
    return c ? { text: c.status, tone: c.status === 'Issued' ? 'g' : c.status === 'Pending' ? 'w' : 'd' } : { text: 'Not issued', tone: '' };
  }
  protected viewCert(c: Certificate): void { this.certActions.preview(c); }
  protected day(iso: string | null | undefined): string {
    return iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
  }
  protected qrTone(c: CertQrCard): string { return c.status === 'issued' ? 'g' : c.status === 'in_progress' ? 'w' : c.status === 'completed' ? 'b' : 'd'; }
  readonly shownQr = signal<number | null>(null);
  protected async copyQr(url: string): Promise<void> {
    try { await navigator.clipboard.writeText(url); this.toast.success('QR link copied'); } catch { /* clipboard blocked */ }
  }
  readonly logs = signal<AuditEntry[]>([]);
  readonly busy = signal<Partial<Record<TabKey, boolean>>>({});
  private readonly loaded = new Set<TabKey>();

  readonly attendanceStats = computed(() => {
    const rows = this.records();
    const present = rows.filter(r => r.status === 'Present').length;
    return { total: rows.length, present, absent: rows.length - present, rate: rows.length ? Math.round((present / rows.length) * 100) : 0 };
  });
  readonly courseDone = computed(() => this.courses().filter(c => c.progress >= 100).length);
  readonly learningAvg = computed(() => {
    const c = this.courses();
    return c.length ? Math.round(c.reduce((s, x) => s + x.progress, 0) / c.length) : 0;
  });

  /** Course rows opened to show their modules, and the modules once loaded. */
  readonly openCourse = signal<number | null>(null);
  readonly modules = signal<Record<number, ModuleProgress[] | 'loading'>>({});

  constructor() {
    effect(() => {
      const tab = this.tab();
      if (this.user()) untracked(() => void this.ensure(tab));
    });
  }

  private async ensure(tab: TabKey): Promise<void> {
    if (this.loaded.has(tab) || !['learning', 'attendance', 'certificates', 'logs'].includes(tab)) return;
    this.loaded.add(tab);
    const sid = this.data.userId;
    this.busy.update(b => ({ ...b, [tab]: true }));
    try {
      if (tab === 'learning') {
        if (this.canEnroll()) this.usersApi.studentCourses(sid).then(r => this.enrollable.set(r)).catch(() => undefined);
        this.courses.set((await this.learningApi.list({ q: sid })).filter(r => r.student_id === sid).map(r => ({ ...r, status: learningStatusOf(r.progress) })));
      } else if (tab === 'attendance') {
        const from = new Date(Date.now() - 180 * 86_400_000).toLocaleDateString('en-CA');
        this.records.set((await this.attendanceStore.fetch({ student_id: sid, date_from: from })).sort((a, b) => b.iso.localeCompare(a.iso)));
      } else if (tab === 'certificates') {
        const [certs, codes] = await Promise.all([this.certificatesApi.list({ q: sid }), this.certificatesApi.studentQrCodes(sid)]);
        this.certs.set(certs.filter(c => c.student_id === sid));
        this.qrCards.set(await withQrImages(codes));
      } else {
        this.logs.set(await this.auditApi.forUser(sid));
      }
    } catch (e) {
      this.loaded.delete(tab);
      this.toast.error('Could not load this tab', apiErrorMessage(e));
    } finally {
      this.busy.update(b => ({ ...b, [tab]: false }));
    }
  }

  async toggleModules(course: Course): Promise<void> {
    if (this.openCourse() === course.course_id) return void this.openCourse.set(null);
    this.openCourse.set(course.course_id);
    if (this.modules()[course.course_id]) return;
    this.modules.update(m => ({ ...m, [course.course_id]: 'loading' }));
    try {
      const rows = await this.learningApi.moduleReport(course.student_id, course.course_id);
      this.modules.update(m => ({ ...m, [course.course_id]: rows.map(r => ({ ...r, status: learningStatusOf(r.pct) })) }));
    } catch (e) {
      this.modules.update(m => ({ ...m, [course.course_id]: [] }));
      this.toast.error('Could not load the modules', apiErrorMessage(e));
    }
  }

  modulesOf(courseId: number): ModuleProgress[] | 'loading' | undefined { return this.modules()[courseId]; }

  ago(iso: string | null): string {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  }

  edit(): void { this.dialogRef.close('edit'); }
  close(): void { this.dialogRef.close(); }

  resendInvite(): void { this.actions.resendInvite(this.data.userId); }
  resetPassword(): void { void this.actions.resetPassword(this.data.userId); }
  toggleStatus(): void { void this.actions.toggleStatus(this.data.userId); }
  async changeBatch(batch: string, select: HTMLSelectElement): Promise<void> {
    // On failure the dropdown goes back to the saved batch.
    if (!(await this.actions.changeBatch(this.data.userId, batch))) select.value = this.users.get(this.data.userId)?.b ?? '';
  }

  async remove(): Promise<void> {
    if (await this.actions.remove(this.data.userId)) this.close();
  }
}
