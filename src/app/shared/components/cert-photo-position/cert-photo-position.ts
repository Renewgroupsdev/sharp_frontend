import { Component, model, output } from '@angular/core';
import { PROFILE_POSITIONS, ProfilePosition } from '../../models/certificate.model';

const LABELS: Record<ProfilePosition, string> = {
  'top-left': 'Top left',
  'top-center': 'Top centre',
  'top-right': 'Top right',
  left: 'Left',
  center: 'Centre',
  right: 'Right',
};

/**
 * Picks where the student's photo sits on a certificate and whether it is round or square. Every choice is a small card
 * that draws the certificate with the photo in that place, grouped as "Top row" and "Above the name", like the layout cards.
 */
@Component({
  selector: 'app-cert-photo-position',
  standalone: true,
  template: `
    <div class="pp">
      @for (g of groups; track g.title) {
        <div class="pp-group" role="radiogroup" [attr.aria-label]="g.title">
          <div class="pp-title">{{ g.title }}<small>{{ g.hint }}</small></div>
          <div class="pp-grid">
            @for (p of g.items; track p) {
              <button type="button" role="radio" class="pp-card" [class.on]="value() === p" [attr.aria-checked]="value() === p" (click)="pick(p)">
                <span class="pp-doc" [attr.data-row]="g.row" [attr.data-at]="at(p)">
                  <i class="ln a"></i>
                  <i class="ph" [class.sq]="shape() === 'square'"></i>
                  <i class="ln b"></i><i class="ln c"></i>
                </span>
                <b>{{ label(p) }}</b>
                @if (value() === p) { <i class="bi bi-check-circle-fill tick"></i> }
              </button>
            }
          </div>
        </div>
      }

      <div class="pp-group">
        <div class="pp-title">Photo shape<small>Outline of the picture</small></div>
        <div class="pp-grid two" role="radiogroup" aria-label="Photo shape">
          <button type="button" role="radio" class="pp-card flat" [class.on]="shape() !== 'square'" [attr.aria-checked]="shape() !== 'square'" (click)="setShape('round')"><span class="sh round"></span><b>Rounded</b>@if (shape() !== 'square') { <i class="bi bi-check-circle-fill tick"></i> }</button>
          <button type="button" role="radio" class="pp-card flat" [class.on]="shape() === 'square'" [attr.aria-checked]="shape() === 'square'" (click)="setShape('square')"><span class="sh square"></span><b>Square</b>@if (shape() === 'square') { <i class="bi bi-check-circle-fill tick"></i> }</button>
        </div>
      </div>
    </div>
  `,
  styles: `
    :host { display: block; }
    .pp { display: flex; flex-direction: column; gap: 16px; }
    .pp-title { display: flex; align-items: baseline; gap: 8px; margin-bottom: 8px; font-size: 12px; font-weight: 700; color: #344054; small { font-weight: 500; font-size: 11.5px; color: #98A2B3; } }
    .pp-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; &.two { grid-template-columns: repeat(2, minmax(0, 1fr)); } }

    .pp-card { position: relative; display: flex; flex-direction: column; align-items: center; gap: 7px; padding: 10px 8px 9px; border: 1.5px solid #E4E7EC; border-radius: 10px; background: #fff; font: inherit; cursor: pointer; transition: border-color .15s, box-shadow .15s, transform .15s;
      b { font-size: 12px; font-weight: 600; color: #344054; }
      .tick { position: absolute; top: 6px; right: 6px; font-size: 14px; color: #080536; }
      &:hover:not(.on) { border-color: #98A2B3; transform: translateY(-1px); }
      &.on { border-color: #080536; background: #F9FAFB; box-shadow: 0 0 0 3px rgba(8, 5, 54, .08); }
      &:focus-visible { outline: 2px solid #1868B0; outline-offset: 2px; }
      &.flat { flex-direction: row; justify-content: center; gap: 9px; padding: 11px 8px; } }

    /* The little certificate: faint text lines, and a photo placed by data-at (and, for the top row, in the header line). */
    .pp-doc { position: relative; width: 100%; aspect-ratio: 1.55; display: flex; flex-direction: column; justify-content: center; gap: 4px; padding: 10% 12%; border: 1px solid #E4E7EC; border-radius: 4px; background: #fff;
      .ln { display: block; height: 3px; border-radius: 2px; background: #D0D5DD; margin-inline: auto; &.a { width: 52%; height: 4px; background: #98A2B3; } &.b { width: 78%; } &.c { width: 62%; } }
      .ph { display: block; width: 15px; height: 15px; border-radius: 50%; background: #080536; flex: 0 0 auto; &.sq { border-radius: 3px; } }
      &[data-at='l'] .ph { align-self: flex-start; }
      &[data-at='c'] .ph { align-self: center; }
      &[data-at='r'] .ph { align-self: flex-end; }
      /* top row: the photo comes first, in line with the heading; above-name: it follows the heading line */
      &[data-row='top'] { .ph { order: -1; } }
      &[data-row='mid'] .ph { order: 0; } }
    .sh { width: 20px; height: 20px; background: #080536; &.round { border-radius: 50%; } &.square { border-radius: 4px; } }

    @media (max-width: 520px) { .pp-grid { gap: 8px; } .pp-card b { font-size: 11px; } }
  `,
})
export class CertPhotoPosition {
  readonly value = model<ProfilePosition | string>('center');
  /** 'round' (default) or 'square'. */
  readonly shape = model<string>('round');
  /** Fires after a pick, so the form can refresh its live preview. */
  readonly changed = output<void>();

  protected readonly groups = [
    { title: 'Top row', hint: 'In line with the logos', row: 'top', items: PROFILE_POSITIONS.filter(p => p.startsWith('top-')) },
    { title: 'Above the name', hint: 'Over the student’s name', row: 'mid', items: PROFILE_POSITIONS.filter(p => !p.startsWith('top-')) },
  ] as const;

  protected label(p: string): string { return LABELS[p as ProfilePosition] ?? LABELS.center; }

  /** l / c / r, the side the photo sits on. */
  protected at(p: string): string { return p.endsWith('left') || p === 'left' ? 'l' : p.endsWith('right') || p === 'right' ? 'r' : 'c'; }

  protected setShape(s: 'round' | 'square'): void {
    this.shape.set(s);
    this.changed.emit();
  }

  protected pick(p: ProfilePosition): void {
    this.value.set(p);
    this.changed.emit();
  }
}
