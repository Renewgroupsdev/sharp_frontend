import { Component, computed, inject, signal } from '@angular/core';
import { CertLogosEditor } from '../../../shared/components/cert-logos-editor/cert-logos-editor';
import { CertPhotoPosition } from '../../../shared/components/cert-photo-position/cert-photo-position';
import { CertLogo, ProfilePosition } from '../../../shared/models/certificate.model';
import { SectionStage, SectionTab } from '../../../shared/components/section-stage/section-stage';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { apiErrorMessage } from '../../../core/http/api.interceptor';
import { CertificatesApi } from '../../../shared/common-services/certificates-api.service';
import { ToastService } from '../../../shared/common-services/toast.service';
import { CertificateView } from '../../../shared/components/certificate-view/certificate-view';
import { CERT_ACCENTS, CERT_DEFAULT_ACCENT, CERT_TEMPLATES, CERT_TYPES, CertDesign, CertTemplate, defaultCertSettings } from '../../../shared/models/certificate.model';
import { CertificateArt } from '../../../shared/utils/certificate-render.util';

const MAX_SIGNATURE_BYTES = 150 * 1024;

/** Create or edit a certificate template: layout, colour, wording and signature, with a live preview. */
@Component({
  selector: 'app-certificate-template-form',
  standalone: true,
  imports: [FormsModule, MatDialogModule, CertificateView, CertLogosEditor, CertPhotoPosition, SectionStage],
  templateUrl: './certificate-template-form.html',
  styleUrls: ['../../../shared/styles/erp-dialog.scss', './certificate-template-form.scss'],
})
export class CertificateTemplateForm {
  private readonly ref = inject(MatDialogRef<CertificateTemplateForm, boolean>);
  private readonly api = inject(CertificatesApi);
  private readonly toast = inject(ToastService);
  protected readonly existing = inject<CertTemplate | null>(MAT_DIALOG_DATA);

  protected readonly layouts = CERT_TEMPLATES;
  protected readonly types = CERT_TYPES;
  protected readonly accents = CERT_ACCENTS;
  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  /** The sections shown on the ribbon, in order. */
  protected readonly tabs: readonly SectionTab[] = [
    { key: 'name', label: 'Name', icon: 'bi-bookmark-star' },
    { key: 'layout', label: 'Layout & colour', icon: 'bi-palette2' },
    { key: 'wording', label: 'Wording', icon: 'bi-fonts' },
    { key: 'signature', label: 'Signature', icon: 'bi-pen' },
    { key: 'logos', label: 'Logos', icon: 'bi-images' },
    { key: 'extras', label: 'Photo & QR', icon: 'bi-person-badge' },
  ];
  protected readonly tab = signal('name');

  private readonly base: CertDesign = this.existing?.design ?? (({ prefix, min_attendance, min_score, ...design }) => design)(defaultCertSettings());

  protected model = {
    name: this.existing?.name ?? '',
    description: this.existing?.description ?? '',
    template: this.base.template,
    type: this.base.type,
    title: this.base.title,
    body: this.base.body,
    accent: this.base.accent ?? CERT_DEFAULT_ACCENT,
    signatureName: this.base.signature_name ?? '',
    signatureRole: this.base.signature_role ?? '',
    signatureImage: this.base.signature_image as string | null,
    showProfile: this.base.show_profile,
    profilePosition: (this.base.profile_position ?? 'center') as string,
    profileShape: (this.base.profile_shape ?? 'round') as string,
    showQr: this.base.show_qr,
    showLogo: this.base.show_logo !== false,
    logoPosition: (this.base.logo_position ?? 'center') as string,
    logoImage: (this.base.logo_image ?? null) as string | null,
    logos: [...(this.base.logos ?? [])] as CertLogo[],
  };

  /** Bumped on every edit so the preview is rebuilt from the typed values. */
  private readonly tick = signal(0);
  protected readonly preview = computed<CertificateArt>(() => {
    this.tick();
    return {
      name: 'Student Name', course: 'Course name', score: 92, number: 'SHARP-2026-00001', issued_at: null, issue_date: new Date().toISOString().slice(0, 10), photo: null,
      design: this.design(),
    };
  });

  protected touch(): void { this.tick.update(n => n + 1); }

  protected pick(field: 'template' | 'accent', value: string): void {
    this.model[field] = value;
    this.touch();
  }

  private design(): CertDesign {
    const m = this.model;
    return {
      template: m.template, type: m.type, title: m.title.trim(), body: m.body, accent: m.accent,
      show_profile: m.showProfile, profile_position: m.profilePosition as ProfilePosition, profile_shape: m.profileShape as 'round' | 'square', show_qr: m.showQr, show_logo: m.showLogo, logo_position: m.logoPosition as 'left' | 'center' | 'right', logos: m.logos, logo_image: m.logoImage,
      signature_name: m.signatureName.trim() || null, signature_role: m.signatureRole.trim() || null, signature_image: m.signatureImage,
    };
  }

  protected onSignature(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg)$/.test(file.type) || file.size > MAX_SIGNATURE_BYTES) {
      this.toast.error('The signature must be a PNG or JPEG of 150 KB or less');
      input.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => { this.model.signatureImage = String(reader.result); this.touch(); };
    reader.readAsDataURL(file);
  }

  protected clearSignature(): void { this.model.signatureImage = null; this.touch(); }

  protected async save(): Promise<void> {
    this.submitted.set(true);
    const m = this.model;
    if (this.saving()) return;
    if (!m.name.trim()) return void this.toast.error('Template name is required', 'Give the template a name on the Name tab.');
    if (!m.title.trim()) return void this.toast.error('Title is required', 'Add a title on the Wording tab.');
    if (!m.body.trim()) return void this.toast.error('Wording is required', 'Add the certificate wording on the Wording tab.');
    this.saving.set(true);
    try {
      await this.api.saveTemplate({ name: m.name.trim(), description: m.description.trim() || null, design: this.design() }, this.existing?.id);
      this.toast.success(this.existing ? 'Template updated' : 'Template created');
      this.ref.close(true);
    } catch (e) {
      this.toast.error('Could not save the template', apiErrorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }

  protected close(): void { this.ref.close(false); }
}
