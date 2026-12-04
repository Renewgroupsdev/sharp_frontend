import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { AssessmentsService } from '../../shared/common-services/assessments.service';
import { AssessType } from '../../shared/models/assessment.model';
import { AssessmentList } from './assessment-list/assessment-list';
import { QuestionBank } from './question-bank/question-bank';
import { QuestionGroups } from './question-groups/question-groups';
import { QuizAttempts } from './quiz-attempts/quiz-attempts';
import { HeaderActions } from '../../shared/directives/header-actions.directive';
import { NgTemplateOutlet } from '@angular/common';
import { QuizReport } from './quiz-report/quiz-report';
import { QuizSetup } from './quiz-setup/quiz-setup';

type Kind = 'all' | AssessType;
type SubKey = 'list' | 'groups' | 'bank' | 'report' | 'attempts' | 'setup';

const QUESTION_SUBS = [
  { key: 'list' as SubKey, label: 'List', icon: 'bi-list-ul' },
  { key: 'groups' as SubKey, label: 'Assessment groups', icon: 'bi-collection' },
  { key: 'bank' as SubKey, label: 'Assessment bank', icon: 'bi-patch-question' },
  { key: 'setup' as SubKey, label: 'Settings', icon: 'bi-sliders' },
] as const;

const LIST_AND_SETTINGS = [
  { key: 'list' as SubKey, label: 'List', icon: 'bi-list-ul' },
  { key: 'setup' as SubKey, label: 'Settings', icon: 'bi-sliders' },
] as const;

/** Top-level tabs: the full library, then one tab per kind with its own sub-tabs. */
const KINDS: { key: Kind; label: string; icon: string; subs: readonly { key: SubKey; label: string; icon: string }[] }[] = [
  { key: 'all', label: 'All', icon: 'bi-collection', subs: [] },
  {
    key: 'Quiz', label: 'Quiz', icon: 'bi-question-circle',
    subs: [
      { key: 'list', label: 'Quizzes', icon: 'bi-list-ul' },
      { key: 'groups', label: 'Question groups', icon: 'bi-collection' },
      { key: 'bank', label: 'Question bank', icon: 'bi-patch-question' },
      { key: 'setup', label: 'Settings', icon: 'bi-sliders' },
    ],
  },
  { key: 'Assessment', label: 'Assessment', icon: 'bi-patch-check', subs: QUESTION_SUBS },
  { key: 'Assignment', label: 'Assignment', icon: 'bi-journal-text', subs: LIST_AND_SETTINGS },
];

/**
 * Assessment Library: quizzes, assessments and assignments are built once here and then used course by course, module by
 * module and topic by topic. "All" lists everything with filters; each kind has its own tab with the tools that belong to it.
 */
@Component({
  selector: 'app-assessments',
  standalone: true,
  imports: [NgTemplateOutlet, AssessmentList, QuestionGroups, QuestionBank, QuizReport, QuizAttempts, QuizSetup],
  templateUrl: './assessments.html',
  styleUrls: ['../../shared/styles/erp-page.scss', './assessments.scss'],
})
export class Assessments {
  protected readonly actions = inject(HeaderActions);
  private readonly store = inject(AssessmentsService);
  private readonly route = inject(ActivatedRoute);
  protected readonly auth = inject(AuthService);

  /** Set by the Course Management sub-menu routes (Assignments / Assessments / Quiz): the page is pinned to that type. */
  readonly pinned = this.route.snapshot.data['kind'] as AssessType | undefined;
  readonly meta = this.pinned ? KINDS.find(k => k.key === this.pinned) : undefined;

  readonly subtitles: Record<string, string> = {
    Assignment: 'Work learners submit by a date, with marks and an optional document.',
    Assessment: 'Question-based assessments: shuffled per student, auto-marked, with long answers marked by a mentor.',
    Quiz: 'Quizzes built from question groups, with banks and settings.',
  };
  /** Each kind is its own part of the page; a role without it does not see that kind's tab. */
  private static readonly KIND_PART: Record<AssessType, string> = { Assignment: 'a_assess_assignment', Assessment: 'a_assess_assessment', Quiz: 'a_assess_quiz' };
  private static readonly SUB_PART: Partial<Record<SubKey, string>> = { groups: 'a_assess_groups', bank: 'a_assess_bank', setup: 'a_assess_setup', report: 'a_assess_report' };
  private holdsKind(k: Kind): boolean {
    return k === 'all' ? this.auth.hasPart('a_assess_assignment') || this.auth.hasPart('a_assess_assessment') || this.auth.hasPart('a_assess_quiz') : this.auth.hasPart(Assessments.KIND_PART[k]);
  }
  /** False when the role holds none of the kind parts this page shows. */
  readonly allowed = this.pinned ? this.auth.hasPart(Assessments.KIND_PART[this.pinned]) : this.holdsKind('all');
  readonly kinds = KINDS.filter(k => this.holdsKind(k.key));
  readonly kind = signal<Kind>(this.pinned ?? 'all');
  readonly sub = signal<SubKey>('list');
  /** The sub-tabs of the current kind. Attempts needs its own permission (a_attempts.view). */
  readonly subs = computed<readonly { key: SubKey; label: string; icon: string }[]>(() =>
    (KINDS.find(k => k.key === this.kind())?.subs ?? []).filter(s => this.auth.hasTab('a_assess.tab.' + s.key) && (s.key === 'list' || this.auth.hasPart(Assessments.SUB_PART[s.key] ?? ''))));
  /** The type a tab is pinned to; undefined on "All". */
  readonly type = computed(() => (this.kind() === 'all' ? undefined : (this.kind() as AssessType)));

  count(k: Kind): number {
    const all = this.store.items();
    return k === 'all' ? all.length : all.filter(a => a.type === k).length;
  }

  pickKind(k: Kind): void {
    this.kind.set(k);
    this.sub.set('list');
  }
}
