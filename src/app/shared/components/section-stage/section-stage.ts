import { Component, ElementRef, computed, inject, input, model } from '@angular/core';

export interface SectionTab { key: string; label: string; icon: string }

/**
 * A ribbon of section tabs (the same chevron strip as the user view) with carousel-style previous / next arrows on the
 * left and right edge of the content. Put each section inside as `<section [hidden]="stage.active() !== 'key'">`, or use
 * `@if`; the component only owns the ribbon and the arrows.
 */
@Component({
  selector: 'app-section-stage',
  standalone: true,
  template: `
    <nav class="pp-ribbon ss-ribbon" role="tablist" [attr.aria-label]="label()">
      @for (t of tabs(); track t.key) {
        <button type="button" role="tab" class="ribbon-tab" [class.on]="active() === t.key" [attr.aria-selected]="active() === t.key" (click)="show(t.key)"><i class="bi" [class]="t.icon"></i>{{ t.label }}</button>
      }
    </nav>
    <div class="ss-stage" [class.inset]="inset()">
      <button type="button" class="ss-arrow prev" aria-label="Previous section" [disabled]="index() === 0" (click)="step(-1)"><i class="bi bi-chevron-left"></i></button>
      <button type="button" class="ss-arrow next" aria-label="Next section" [disabled]="index() === tabs().length - 1" (click)="step(1)"><i class="bi bi-chevron-right"></i></button>
      <ng-content />
    </div>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    :host ::ng-deep [hidden] { display: none !important; }
    .ss-ribbon { margin-bottom: 14px; border: 1px solid #E4E7EC; border-radius: 12px; padding: 12px 14px; scrollbar-width: none; -ms-overflow-style: none; scroll-behavior: smooth; &::-webkit-scrollbar { display: none; } }
    .ss-stage { position: relative; min-width: 0; &.inset { padding-inline: 20px; } }
    /* Centred on the content's left and right edge: half outside it, so they never cover a label or field. */
    .ss-arrow { position: absolute; top: 50%; z-index: 2; display: grid; place-items: center; width: 30px; height: 30px; padding: 0; transform: translateY(-50%); border: 1px solid #D0D5DD; border-radius: 50%; background: #fff; color: #080536; font-size: 13px; box-shadow: 0 1px 3px rgba(16, 24, 40, .15); cursor: pointer; transition: background .15s, opacity .15s;
      &.prev { left: -15px; } &.next { right: -15px; }
      &:hover:not(:disabled) { background: #080536; color: #fff; }
      &:disabled { opacity: .35; cursor: default; }
      &:focus-visible { outline: 2px solid #080536; outline-offset: 2px; } }
  `,
})
export class SectionStage {
  readonly tabs = input.required<readonly SectionTab[]>();
  readonly label = input('Sections');
  /** Keeps the content 20px in from the arrows when the sections are not cards with their own padding (the dialogs). */
  readonly inset = input(false);
  /** The key of the open section. */
  readonly active = model<string>('');

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly index = computed(() => Math.max(0, this.tabs().findIndex(t => t.key === (this.active() || this.tabs()[0]?.key))));

  /** Opens a section and slides its tab into the middle of the ribbon. */
  show(key: string): void {
    this.active.set(key);
    queueMicrotask(() => this.host.nativeElement.querySelector('.ss-ribbon .ribbon-tab.on')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }));
  }

  step(by: number): void {
    const tabs = this.tabs();
    this.show(tabs[Math.min(tabs.length - 1, Math.max(0, this.index() + by))].key);
  }
}
