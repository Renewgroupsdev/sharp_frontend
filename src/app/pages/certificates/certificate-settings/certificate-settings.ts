import { Component, OnInit, inject, output, signal } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { SectionStage, SectionTab } from '../../../shared/components/section-stage/section-stage';
import { CertLogosEditor } from '../../../shared/components/cert-logos-editor/cert-logos-editor';
import { CertPhotoPosition } from '../../../shared/components/cert-photo-position/cert-photo-position';
import { FormsModule } from '@angular/forms';
import { apiErrorMessage } from '../../../core/http/api.interceptor';
import { CertificatesService } from '../../../shared/common-services/certificates.service';
import { UsersService } from '../../../shared/common-services/users.service';
import { CoursesService } from '../../../shared/common-services/courses.service';
import { ToastService } from '../../../shared/common-services/toast.service';
import { CertificateView } from '../../../shared/components/certificate-view/certificate-view';
import { CanActionDirective } from '../../../shared/directives/can-action.directive';
import { CertificatesApi } from '../../../shared/common-services/certificates-api.service';
import { CERT_ACCENTS, CERT_TEMPLATES, CERT_TYPES, CertSettings, CertTemplate, defaultCertSettings, withDesignDefaults } from '../../../shared/models/certificate.model';
import { CertificateArt } from '../../../shared/utils/certificate-render.util';

const MAX_SIGNATURE_BYTES = 150 * 1024;

/** The template, wording, numbering and minimum attendance / score used for every certificate. */
@Component({
  selector: 'app-certificate-settings',
  standalone: true,
  imports: [FormsModule, CertificateView, CanActionDirective, CertLogosEditor, CertPhotoPosition, SectionStage],
  templateUrl: './certificate-settings.html',
  styleUrls: ['../../../shared/styles/erp-dialog.scss', '../../../shared/styles/erp-page.scss', './certificate-settings.scss'],
})
export class CertificateSettings implements OnInit {
  private readonly store = inject(CertificatesService);
  private readonly courses = inject(CoursesService);
  private readonly toast = inject(ToastService);
  private readonly api = inject(CertificatesApi);
  private readonly users = inject(UsersService);
  protected readonly auth = inject(AuthService);

  /** A section is shown when its part is held; its controls are locked unless the role holds the change action. */
  protected get canDesign(): boolean { return this.auth.hasActionAccess('a_certs_design.edit'); }
  protected get canWording(): boolean { return this.auth.hasActionAccess('a_certs_wording.edit'); }
  protected get canLogos(): boolean { return this.auth.hasActionAccess('a_certs_logos.edit'); }
  protected get canSign(): boolean { return this.auth.hasActionAccess('a_certs_sign.edit'); }
  protected get canExtras(): boolean { return this.auth.hasActionAccess('a_certs_extras.edit'); }
  protected get canPrefix(): boolean { return this.auth.hasActionAccess('a_certs_numbering.prefix'); }
  protected get canEligibility(): boolean { return this.auth.hasActionAccess('a_certs_numbering.eligibility'); }
  protected get canSave(): boolean { return this.canDesign || this.canWording || this.canLogos || this.canSign || this.canExtras || this.canPrefix || this.canEligibility; }

  /** Asks the page to switch to the Templates tab. */
  readonly openTemplates = output<void>();
  protected readonly saved = signal<CertTemplate[]>([]);
  protected readonly accents = CERT_ACCENTS;
  protected readonly layouts = CERT_TEMPLATES;
  protected readonly types = CERT_TYPES;
  /** The sections shown on the ribbon, in order. */
  protected readonly tabs: readonly SectionTab[] = [
    { key: 'design', label: 'Design', icon: 'bi-palette2', part: 'a_certs_design' },
    { key: 'wording', label: 'Wording', icon: 'bi-fonts', part: 'a_certs_wording' },
    { key: 'logos', label: 'Logos', icon: 'bi-images', part: 'a_certs_logos' },
    { key: 'signature', label: 'Signature', icon: 'bi-pen', part: 'a_certs_sign' },
    { key: 'extras', label: 'Photo & QR', icon: 'bi-person-badge', part: 'a_certs_extras' },
    { key: 'numbering', label: 'Numbering', icon: 'bi-hash', part: 'a_certs_numbering' },
  ].filter(t => this.auth.hasPart(t.part)).map(({ part: _p, ...t }) => t);
  protected readonly tab = signal(this.tabs[0]?.key ?? 'design');
  protected readonly saving = signal(false);
  protected readonly removeSignature = signal(false);
  protected readonly loading = signal(true);

  protected model: CertSettings = defaultCertSettings();

  /** A made-up certificate drawn with the settings being edited, so a change can be seen before saving. Rebuilt on every edit. */
  protected readonly preview = signal<CertificateArt>(this.sample());

  /** A real student with a profile picture, so the preview shows how a photo looks. */
  private demo() { const all = this.users.students(); return all.find(s => s.pic) ?? all[0]; }

  private sample(): CertificateArt {
    return {
      name: this.demo()?.n ?? 'Priya R',
      photo: this.demo()?.pic ?? null,
      course: this.courses.live()[0]?.title ?? 'Communication Skills',
      score: 86,
      number: `${(this.model.prefix || 'SHARP').toUpperCase()}-${new Date().getFullYear()}-00001`,
      issued_at: new Date().toISOString(),
      live: true,
      design: { ...this.model, signature_image: this.removeSignature() ? null : this.model.signature_image },
    };
  }

  async ngOnInit(): Promise<void> {
    try {
      this.api.templates().then(list => this.saved.set(list)).catch(() => undefined);
      await this.store.loadSettings();
      this.model = { ...this.store.settings() };
      this.touch();
    } catch (e) {
      this.toast.error('Could not load settings', apiErrorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  protected pick(field: 'template' | 'accent', value: string): void {
    this.model[field] = value;
    this.touch();
  }

  /** Copies a saved template's design into the form; nothing is saved until Save settings. */
  protected applyTemplate(id: number): void {
    const t = this.saved().find(x => x.id === id);
    if (!t) return;
    const d = withDesignDefaults(t.design);
    this.model = { ...this.model, ...d };
    this.removeSignature.set(!d.signature_image);
    this.touch();
    this.toast.success('Template copied', 'Review it, then press Save settings.');
  }

  protected touch(): void {
    this.preview.set(this.sample());
  }

  protected onSignature(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      this.toast.error('Use a PNG or JPEG image');
      input.value = '';
      return;
    }
    if (file.size > MAX_SIGNATURE_BYTES) {
      this.toast.error('The signature image must be 150 KB or smaller');
      input.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      this.model.signature_image = String(reader.result);
      this.removeSignature.set(false);
      this.touch();
    };
    reader.readAsDataURL(file);
  }

  protected clearSignature(): void {
    this.model.signature_image = null;
    this.removeSignature.set(true);
    this.touch();
  }

  protected async save(): Promise<void> {
    if (this.saving()) return;
    if (!this.model.title?.trim()) return void this.toast.error('Title is required', 'Add a title on the Wording tab.');
    if (!this.model.prefix?.trim()) return void this.toast.error('Number prefix is required', 'Add a prefix on the Numbering tab.');
    this.saving.set(true);
    try {
      await this.store.saveSettings({ ...this.model, prefix: this.model.prefix.trim().toUpperCase() }, this.removeSignature());
      this.model = { ...this.store.settings() };
      this.removeSignature.set(false);
      this.touch();
      this.toast.success('Certificate settings saved');
    } catch (e) {
      this.toast.error('Could not save settings', apiErrorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }
}
