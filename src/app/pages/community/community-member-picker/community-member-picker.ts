
import { Component, computed, input, model, signal, WritableSignal, ElementRef,
  ViewChildren,
  QueryList,
  HostListener } from '@angular/core';
import { SharpUser } from '../../../core/data/models';

/** Multi-select filters for roles, institutes and batches. */
@Component({
  selector: 'app-community-member-picker',
  standalone: true,
  templateUrl: './community-member-picker.html',
  styleUrls: ['./community-member-picker.scss'],
})
export class CommunityMemberPicker {
  @ViewChildren('filterDropdown')
  filterDropdowns!: QueryList<ElementRef<HTMLDetailsElement>>;

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;

    this.filterDropdowns?.forEach(dropdown => {
      const element = dropdown.nativeElement;

      if (!element.contains(target)) {
        element.open = false;
      }
    });
  }
  readonly users = input.required<SharpUser[]>();

  // Options supplied by the actual master-data services.
  readonly institutes = input<string[]>([]);
  readonly batches = input<string[]>([]);

  readonly selected = model<string[]>([]);
  readonly query = signal('');

  // Multiple filter selections.
  readonly selectedRoles = signal<string[]>([]);
  readonly selectedInstitutes = signal<string[]>([]);
  readonly selectedBatches = signal<string[]>([]);

  private readonly uniq = (
    values: (string | undefined | null)[]
  ): string[] =>
    [...new Set(
      values.filter((v): v is string => !!v?.trim())
    )].sort();

  // Role options from users.
  readonly roles = computed(() =>
    this.uniq(this.users().map(u => u.r))
  );

  // Institute options ONLY from InstitutesService.
  readonly instituteOptions = computed(() =>
    this.uniq(this.institutes())
  );

  // Batch options ONLY from BatchesService.
  readonly batchOptions = computed(() =>
    this.uniq(this.batches())
  );

  readonly shown = computed(() => {
    const q = this.query().trim().toLowerCase();

    const roles = this.selectedRoles();
    const institutes = this.selectedInstitutes();
    const batches = this.selectedBatches();

    return this.users().filter(u => {

      const matchesRole =
        !roles.length || roles.includes(u.r);

      const matchesInstitute =
        !institutes.length || institutes.includes(u.org);

      const matchesBatch =
        !batches.length || batches.includes(u.b);

      const matchesSearch =
        !q ||
        `${u.n} ${u.r} ${u.id} ${u.org ?? ''} ${u.b ?? ''}`
          .toLowerCase()
          .includes(q);

      return (
        matchesRole &&
        matchesInstitute &&
        matchesBatch &&
        matchesSearch
      );
    });
  });

  // Toggle individual filter selections.
  toggleRole(value: string): void {
    this.toggleFilter(this.selectedRoles, value);
  }

  toggleInstitute(value: string): void {
    this.toggleFilter(this.selectedInstitutes, value);
  }

  toggleBatch(value: string): void {
    this.toggleFilter(this.selectedBatches, value);
  }

  private toggleFilter(
    // target: ReturnType<typeof signal<string[]>>,
    target: WritableSignal<string[]>,
    value: string
  ): void {
    target.update(list =>
      list.includes(value)
        ? list.filter(x => x !== value)
        : [...list, value]
    );
  }

  // Hide organizations from the member details.
  isInstitute(name: string | undefined): boolean {
    return !!name && this.instituteOptions().includes(name);
  }

  /** Add all users matching the selected filters. */
  addShown(): void {
    const ids = this.shown().map(u => u.id);

    this.selected.update(list =>
      [...new Set([...list, ...ids])]
    );
  }

  toggle(id: string): void {
    this.selected.update(list =>
      list.includes(id)
        ? list.filter(x => x !== id)
        : [...list, id]
    );
  }

  clear(): void {
    this.selected.set([]);
  }

  clearFilters(): void {
    this.selectedRoles.set([]);
    this.selectedInstitutes.set([]);
    this.selectedBatches.set([]);
    this.query.set('');
  }
}

// import { Component, computed, input, model, signal } from '@angular/core';
// import { SharpUser } from '../../../core/data/models';

// /** Searchable checklist of people with "+ All <role>s" shortcuts; two-way binds the selected user ids. */
// @Component({
//   selector: 'app-community-member-picker',
//   standalone: true,
//   templateUrl: './community-member-picker.html',
//   styleUrls: ['./community-member-picker.scss'],
// })
// export class CommunityMemberPicker {
//   readonly users = input.required<SharpUser[]>();
//   readonly selected = model<string[]>([]);
//   readonly query = signal('');

//   readonly role = signal('');
//   readonly org = signal('');
//   readonly batch = signal('');

//   private readonly uniq = (xs: (string | undefined | null)[]): string[] => [...new Set(xs.filter((x): x is string => !!x))].sort();
//   readonly roles = computed(() => this.uniq(this.users().map(u => u.r)));
//   readonly orgs = computed(() => this.uniq(this.users().map(u => u.org)));
//   readonly batches = computed(() => this.uniq(this.users().map(u => u.b)));

//   readonly shown = computed(() => {
//     const q = this.query().trim().toLowerCase();
//     const role = this.role(), org = this.org(), batch = this.batch();
//     return this.users().filter(u => (!role || u.r === role) && (!org || u.org === org) && (!batch || u.b === batch)
//       && (!q || `${u.n} ${u.r} ${u.id} ${u.org ?? ''}`.toLowerCase().includes(q)));
//   });

//   toggle(id: string): void {
//     this.selected.update(list => (list.includes(id) ? list.filter(x => x !== id) : [...list, id]));
//   }

//   /** Adds everyone the filters currently show. */
//   addShown(): void {
//     const ids = this.shown().map(u => u.id);
//     this.selected.update(list => [...new Set([...list, ...ids])]);
//   }

//   clear(): void {
//     this.selected.set([]);
//   }
// }
