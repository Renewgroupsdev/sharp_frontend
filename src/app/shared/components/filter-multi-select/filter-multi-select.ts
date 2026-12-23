import { Component, ElementRef, HostListener, computed, inject, input, output, signal } from '@angular/core';

export interface MultiOption { value: string; label: string; sub?: string }

/**
 * A dropdown that picks several values: tick boxes, a search box, and Select all / Clear (both act on what the search shows).
 * `selected` is the list of chosen values; every change is sent through `changed`. Empty selection means "nothing chosen".
 */
@Component({
  selector: 'app-filter-multi-select',
  standalone: true,
  templateUrl: './filter-multi-select.html',
  styleUrl: './filter-multi-select.scss',
})
export class FilterMultiSelect {
  readonly label = input.required<string>();
  readonly icon = input('bi-funnel');
  readonly options = input<MultiOption[]>([]);
  readonly selected = input<string[]>([]);
  readonly placeholder = input('');
  readonly changed = output<string[]>();

  private readonly host = inject(ElementRef<HTMLElement>);
  protected readonly open = signal(false);
  protected readonly query = signal('');

  protected readonly shown = computed(() => {
    const q = this.query().trim().toLowerCase();
    return q ? this.options().filter(o => `${o.label} ${o.sub ?? ''}`.toLowerCase().includes(q)) : this.options();
  });
  protected readonly picked = computed(() => new Set(this.selected()));
  protected readonly allShownPicked = computed(() => this.shown().length > 0 && this.shown().every(o => this.picked().has(o.value)));

  protected readonly summary = computed(() => {
    const sel = this.selected();
    if (!sel.length) return this.placeholder() || `All ${this.label().toLowerCase()}`;
    if (sel.length === 1) return this.options().find(o => o.value === sel[0])?.label ?? sel[0];
    return `${sel.length} selected`;
  });

  protected toggle(value: string): void {
    this.changed.emit(this.picked().has(value) ? this.selected().filter(v => v !== value) : [...this.selected(), value]);
  }

  /** Ticks every option the search shows (or unticks them when they are all ticked). */
  protected selectAll(): void {
    const shown = this.shown().map(o => o.value);
    this.changed.emit(this.allShownPicked() ? this.selected().filter(v => !shown.includes(v)) : [...new Set([...this.selected(), ...shown])]);
  }

  protected clear(): void { this.changed.emit([]); }

  protected toggleOpen(): void {
    this.open.update(v => !v);
    this.query.set('');
  }

  @HostListener('document:click', ['$event'])
  protected outside(e: MouseEvent): void {
    if (this.open() && !this.host.nativeElement.contains(e.target)) this.open.set(false);
  }

  @HostListener('keydown.escape')
  protected esc(): void { this.open.set(false); }
}
