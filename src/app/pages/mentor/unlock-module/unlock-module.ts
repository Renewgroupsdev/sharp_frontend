import { Component, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { SharpUser } from '../../../core/data/models';
import { AuthService } from '../../../core/auth/auth.service';
import { apiErrorMessage } from '../../../core/http/api.interceptor';
import { ActivityLogService } from '../../../shared/common-services/activity-log.service';
import { CoursesService } from '../../../shared/common-services/courses.service';
import { CourseModules, ModuleUnlockRecord, ModuleUnlocksApi } from '../../../shared/common-services/module-unlocks.service';
import { ToastService } from '../../../shared/common-services/toast.service';
import { UsersService } from '../../../shared/common-services/users.service';
import { MultiOption, FilterMultiSelect } from '../../../shared/components/filter-multi-select/filter-multi-select';

/** Most students whose modules are loaded at once, so a broad "select all" stays quick. */
const MAX_STUDENTS = 20;

const unique = (list: string[]): string[] => [...new Set(list.filter(x => !!x && x !== 'All batches'))].sort((a, b) => a.localeCompare(b));
const asOptions = (list: string[]): MultiOption[] => list.map(v => ({ value: v, label: v }));

/**
 * Unlock Module: modules open one after another (lessons done and the module's quizzes passed). Here a mentor opens a
 * locked module early for students of their batches, with a reason that is recorded; the unlock can be taken back.
 * Institute, batch, course and student filters each take several values (with Select all); the module lists of the chosen students show together.
 */
@Component({
  selector: 'app-unlock-module',
  standalone: true,
  imports: [FilterMultiSelect],
  templateUrl: './unlock-module.html',
  styleUrls: ['../mentor.scss', './unlock-module.scss'],
})
export class UnlockModule implements OnInit {
  private readonly api = inject(ModuleUnlocksApi);
  protected readonly auth = inject(AuthService);
  private readonly users = inject(UsersService);
  private readonly courses = inject(CoursesService);
  private readonly toast = inject(ToastService);
  private readonly log = inject(ActivityLogService);

  /** The mentor's assigned students (the API limits the list to them). */
  private readonly everyone = computed(() => this.users.students().filter(u => u.st !== 'Suspended'));

  readonly everyoneCount = computed(() => this.everyone().length);

  readonly institutes = signal<string[]>([]);
  readonly batches = signal<string[]>([]);
  readonly courseTitles = signal<string[]>([]);
  readonly studentIds = signal<string[]>([]);

  /** Students left after the institute and batch filters. */
  readonly matching = computed(() => {
    const inst = this.institutes();
    const batch = this.batches();
    return this.everyone().filter(s => (!inst.length || inst.includes(s.org)) && (!batch.length || batch.includes(s.b)));
  });

  readonly instituteOptions = computed(() => asOptions(unique(this.everyone().map(s => s.org))));
  /** Only the batches of the chosen institutes. */
  readonly batchOptions = computed(() => {
    const inst = this.institutes();
    return asOptions(unique(this.everyone().filter(s => !inst.length || inst.includes(s.org)).map(s => s.b)));
  });
  readonly courseOptions = computed(() => asOptions(unique([...this.courses.live().map(c => c.title), ...Object.values(this.overviews()).flatMap(o => o.map(c => c.course.title))])));
  readonly studentOptions = computed<MultiOption[]>(() => this.matching().map(s => ({ value: s.id, label: s.n, sub: [s.id, s.b].filter(Boolean).join(' · ') })));

  /** The students whose modules are shown: the picked ones that still match the other filters. */
  readonly chosen = computed<SharpUser[]>(() => {
    const ids = new Set(this.studentIds());
    return this.matching().filter(s => ids.has(s.id));
  });
  readonly shownStudents = computed(() => this.chosen().slice(0, MAX_STUDENTS));
  readonly overflow = computed(() => Math.max(0, this.chosen().length - MAX_STUDENTS));

  readonly overviews = signal<Record<string, CourseModules[]>>({});
  readonly history = signal<ModuleUnlockRecord[]>([]);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  /** The module whose "Unlock" is open for a reason (`studentId:chapterId`), and the reason being typed. */
  readonly target = signal<string | null>(null);
  readonly reason = signal('');

  /** An unlock record per student and chapter, so a row can offer to take it back. */
  private readonly unlockByKey = computed(() => new Map(this.history().map(h => [`${h.student_id}:${h.chapter_id}`, h])));

  constructor() {
    // Load the modules of every student that gets shown and has not been loaded yet.
    effect(() => {
      const missing = this.shownStudents().map(s => s.id).filter(id => !(id in untracked(this.overviews)));
      if (missing.length) untracked(() => void this.load(missing));
    });
  }

  ngOnInit(): void {
    void this.users.refresh();
    void this.courses.loadFromApi().catch(() => undefined);
    void this.loadHistory();
  }

  // ---- filters ----

  setInstitutes(v: string[]): void {
    this.institutes.set(v);
    const valid = new Set(this.batchOptions().map(o => o.value));
    this.batches.update(b => b.filter(x => valid.has(x))); // drop batches that belong to a deselected institute
  }
  setBatches(v: string[]): void { this.batches.set(v); }
  setCourses(v: string[]): void { this.courseTitles.set(v); }
  setStudents(v: string[]): void { this.studentIds.set(v); this.target.set(null); }

  /** Picks every student that matches the institute and batch filters. */
  selectMatching(): void { this.setStudents(this.matching().map(s => s.id)); }

  clearAll(): void {
    this.institutes.set([]);
    this.batches.set([]);
    this.courseTitles.set([]);
    this.studentIds.set([]);
    this.target.set(null);
  }

  get hasFilters(): boolean { return !!(this.institutes().length || this.batches().length || this.courseTitles().length || this.studentIds().length); }

  /** One student's course lists, limited to the courses picked in the course filter. */
  coursesOf(studentId: string): CourseModules[] {
    const titles = this.courseTitles();
    return (this.overviews()[studentId] ?? []).filter(c => !titles.length || titles.includes(c.course.title));
  }

  lockedCount(studentId: string): number {
    return this.coursesOf(studentId).reduce((n, c) => n + c.modules.filter(m => m.locked).length, 0);
  }

  // ---- data ----

  private async load(ids: string[]): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const loaded = await Promise.all(ids.map(async id => [id, await this.api.overview(id)] as const));
      this.overviews.update(cur => ({ ...cur, ...Object.fromEntries(loaded) }));
    } catch (e) {
      this.error.set(apiErrorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  private async loadHistory(): Promise<void> {
    try { this.history.set(await this.api.list()); } catch { /* the history is a convenience */ }
  }

  // ---- unlock / lock ----

  keyOf(studentId: string, chapterId: number): string { return `${studentId}:${chapterId}`; }

  openUnlock(studentId: string, chapterId: number): void {
    this.target.set(this.keyOf(studentId, chapterId));
    this.reason.set('');
  }

  recordFor(studentId: string, chapterId: number): ModuleUnlockRecord | undefined { return this.unlockByKey().get(this.keyOf(studentId, chapterId)); }

  async confirm(student: SharpUser, chapterId: number, moduleName: string): Promise<void> {
    const reason = this.reason().trim();
    if (reason.length < 5) return void this.toast.error('Give the reason', 'Write a few words on why this student needs the module early.');
    this.busy.set(true);
    try {
      await this.api.create({ student_id: student.id, chapter_id: chapterId, reason });
      this.log.record('Learning Management', `Unlocked “${moduleName}” early for ${student.n} — ${reason}`);
      this.toast.success('Module unlocked', 'The override is recorded against your name and the student is told.');
      this.target.set(null);
      await Promise.all([this.load([student.id]), this.loadHistory()]);
    } catch (e) {
      this.toast.error('Could not unlock the module', apiErrorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }

  async revoke(record: ModuleUnlockRecord): Promise<void> {
    if (!(await this.toast.confirm('Take the unlock back?', `“${record.module}” locks again for ${record.name} unless they have earned it.`, 'Yes, lock it'))) return;
    try {
      await this.api.remove(record.id);
      this.toast.success('Unlock removed');
      const shown = this.shownStudents().map(s => s.id).filter(id => id === record.student_id);
      await Promise.all([shown.length ? this.load(shown) : Promise.resolve(), this.loadHistory()]);
    } catch (e) {
      this.toast.error('Could not remove the unlock', apiErrorMessage(e));
    }
  }
}
