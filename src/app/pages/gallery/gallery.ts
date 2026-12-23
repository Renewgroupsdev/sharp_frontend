import { Component, OnInit, OnDestroy, computed, inject, signal } from '@angular/core';
import {
  DomSanitizer,
  SafeUrl
} from '@angular/platform-browser';
import { FormsModule } from '@angular/forms';
import { apiErrorMessage } from '../../core/http/api.interceptor';
import { GalleryApi, GalleryInput, GalleryItem } from '../../shared/common-services/gallery-api.service';
import { ToastService } from '../../shared/common-services/toast.service';
import { CanActionDirective } from '../../shared/directives/can-action.directive';

const blank = (): GalleryInput => ({ title: '', description: '', event: '', event_date: '' });

interface GalleryEventGroup {
  key: string;
  event: string | null;
  event_date: string | null;
  items: GalleryItem[];
  photoCount: number;
  videoCount: number;
  /** The signed-in person may add to or delete this event: every file in it is theirs (or they are Admin / Super Admin). */
  canManage: boolean;
}

/** Gallery: event photos and videos. Everyone browses; roles with Create / Edit / Delete on the module manage them. */
@Component({
  selector: 'app-gallery',
  standalone: true,
  imports: [FormsModule, CanActionDirective],
  templateUrl: './gallery.html',
  styleUrls: ['../../shared/styles/erp-page.scss', '../../shared/styles/erp-dialog.scss', './gallery.scss'],
})
export class Gallery implements OnInit, OnDestroy {
  private readonly api = inject(GalleryApi);
  private readonly toast = inject(ToastService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly previews = new Map<
    File,
    { raw: string; safe: SafeUrl }
  >();

  protected readonly items = signal<GalleryItem[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly search = signal('');
  protected readonly type = signal('');
  protected readonly event = signal('');  

  protected readonly events = computed(() => [...new Set(this.items().map(i => i.event).filter((e): e is string => !!e))].sort());
  protected readonly eventGroups = computed(() => {
    const groups = new Map<string, GalleryEventGroup>();

    for (const item of this.shown()) {
      const key = JSON.stringify([
        item.event ?? null,
        item.event_date ?? null
      ]);

      let group = groups.get(key);

      if (!group) {
        group = {
          key,
          event: item.event,
          event_date: item.event_date,
          items: [],
          photoCount: 0,
          videoCount: 0,
          canManage: true
        };

        groups.set(key, group);
      }

      group.items.push(item);
      // A named event is managed only when every file is the person's own; the "unassigned" bucket when any of them is.
      group.canManage = item.event ? group.canManage && item.can_manage : (group.items.length === 1 ? item.can_manage : group.canManage || item.can_manage);

      if (item.type === 'image') {
        group.photoCount++;
      } else {
        group.videoCount++;
      }
    }

    return Array.from(groups.values());
  });
  protected readonly deletingEvent = signal<string | null>(null);
  protected readonly shown = computed(() => {
    const q = this.search().trim().toLowerCase();
    return this.items().filter(i => (!this.type() || i.type === this.type()) && (!this.event() || i.event === this.event())
      && (!q || [i.title, i.description, i.event].some(x => (x ?? '').toLowerCase().includes(q))));
  });

  /** The open picture / video, and the add-or-edit form. */
  protected readonly viewing = signal<GalleryItem | null>(null);
  protected readonly form = signal<{ id: number | null } | null>(null);
  protected model: GalleryInput = blank();
  protected files: File[] = [];
  protected readonly saving = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly selectedItem = signal<GalleryItem | null>(null);

  async ngOnInit(): Promise<void> { await this.load(); }

  private async load(): Promise<void> {
    try {
      this.items.set(await this.api.list());
    } catch (e) {
      this.error.set(apiErrorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  protected openAddToEvent(group: GalleryEventGroup): void {
    this.model = {
      title: group.event || '',
      description: '',
      event: group.event || '',
      event_date: group.event_date || ''
    };

    this.files = [];
    this.formError.set(null);
    this.form.set({ id: null });
  }

  // protected openAdd(): void { this.model = blank(); this.files = []; this.formError.set(null); this.form.set({ id: null }); }

  // protected openEdit(i: GalleryItem): void {
  //   this.model = { title: i.title, description: i.description ?? '', event: i.event ?? '', event_date: i.event_date ?? '' };
  //   this.formError.set(null);
  //   this.form.set({ id: i.id });
  // }

  // protected onFiles(event: Event): void {
  //   const input = event.target as HTMLInputElement;
  //   this.files = Array.from(input.files ?? []);
  // }
  protected openAdd(): void {
    this.clearPreviews();

    this.model = blank();
    this.files = [];
    this.selectedItem.set(null);
    this.formError.set(null);
    this.form.set({ id: null });
  }

  protected openEdit(i: GalleryItem): void {
    this.clearPreviews();

    this.files = [];

    this.model = {
      title: i.title,
      description: i.description ?? '',
      event: i.event ?? '',
      event_date: i.event_date ?? ''
    };

    this.selectedItem.set(i);
    this.formError.set(null);
    this.form.set({ id: i.id });
  }

  protected closeForm(): void {
    this.clearPreviews();
    this.files = [];
    this.formError.set(null);
    this.form.set(null);
  }
  
  protected clearFilters(): void {
    this.search.set('');
    this.type.set('');
    this.event.set('');
  }

  /** Add selected files while retaining previously selected files. */
  protected onFiles(event: Event): void {
    const input = event.target as HTMLInputElement;
    const picked = Array.from(input.files ?? []);

    input.value = '';

    if (!picked.length) return;

    const invalid = picked.find(file => {
      const type = this.fileType(file);

      if (!type) return true;

      return type === 'image'
        ? file.size > 8 * 1024 * 1024
        : file.size > 100 * 1024 * 1024;
    });

    if (invalid) {
      const type = this.fileType(invalid);

      this.formError.set(
        !type
          ? `${invalid.name}: Unsupported file type.`
          : `${invalid.name}: Maximum allowed size is ${type === 'image' ? '8 MB' : '100 MB'}.`
      );

      return;
    }

    const unique = picked.filter(file =>
      !this.files.some(existing =>
        existing.name === file.name &&
        existing.size === file.size &&
        existing.lastModified === file.lastModified
      )
    );

    if (this.files.length + unique.length > 20) {
      this.formError.set('You can upload a maximum of 20 files.');
      return;
    }

    this.files = [...this.files, ...unique];
    this.formError.set(null);
  }
  /** Determine whether a selected file is an image or video. */
  protected fileType(file: File): 'image' | 'video' | null {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';

    if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext)) {
      return 'image';
    }

    if (['mp4', 'webm', 'mov'].includes(ext)) {
      return 'video';
    }

    return null;
  }

  /** Generate a local preview URL for each selected file. */
  protected previewOf(file: File): SafeUrl {
    let preview = this.previews.get(file);

    if (!preview) {
      const raw = URL.createObjectURL(file);

      preview = {
        raw,
        safe: this.sanitizer.bypassSecurityTrustUrl(raw)
      };

      this.previews.set(file, preview);
    }

    return preview.safe;
  }

  protected async removeEvent(group: GalleryEventGroup): Promise<void> {
    if (this.deletingEvent()) return;

    const eventName = group.event || 'Unassigned event';
    const count = group.items.length;

    const confirmed = await this.toast.confirm(
      `Delete ${eventName}?`,
      `This will permanently delete ${count} photo/video file(s), including their stored files. This action cannot be undone.`,
      'Yes, delete event'
    );

    if (!confirmed) return;

    this.deletingEvent.set(group.key);

    try {
      await this.api.deleteEvent(group.event, group.event_date);

      const deletedIds = new Set(group.items.map(item => item.id));

      this.items.update(items =>
        items.filter(item => !deletedIds.has(item.id))
      );

      if (this.viewing() && deletedIds.has(this.viewing()!.id)) {
        this.viewing.set(null);
      }

      this.toast.success(
        'Event deleted',
        `${count} gallery file(s) deleted successfully.`
      );
    } catch (e) {
      this.toast.error(
        'Could not delete event',
        apiErrorMessage(e)
      );
    } finally {
      this.deletingEvent.set(null);
    }
  }

  /** Remove an individual selected file and release its preview URL. */
  protected removeFile(index: number): void {
    const file = this.files[index];

    if (!file) return;

    this.dropPreview(file);

    this.files = this.files.filter((_, i) => i !== index);
    this.formError.set(null);
  }

  /** Release preview URLs to avoid memory leaks. */
  private dropPreview(file: File): void {
    const preview = this.previews.get(file);

    if (preview) {
      URL.revokeObjectURL(preview.raw);
      this.previews.delete(file);
    }
  }

  private clearPreviews(): void {
    for (const file of [...this.previews.keys()]) {
      this.dropPreview(file);
    }
  }

  ngOnDestroy(): void {
    this.clearPreviews();
  }

  protected async save(): Promise<void> {
    const f = this.form();
    if (!f || this.saving()) return;
    if (!this.model.title.trim()) return void this.formError.set('Enter a title.');
    if (f.id === null && !this.files.length) return void this.formError.set('Choose at least one photo or video.');
    this.saving.set(true);
    this.formError.set(null);
    try {
      const input = { ...this.model, title: this.model.title.trim() };
      if (f.id === null) {
        await this.api.add(input, this.files);
        this.toast.success('Added to the gallery');
      } else {
        await this.api.update(f.id, input);
        this.toast.success('Gallery item updated');
      }
      // this.form.set(null);
      this.closeForm();
      await this.load();
    } catch (e) {
      this.formError.set(apiErrorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }

  protected async remove(i: GalleryItem): Promise<void> {

    const confirmed = await this.toast.confirm(
      'Delete gallery item?',
      `"${i.title}" will be permanently removed from the gallery. This cannot be undone.`,
      'Yes, delete'
    );

    if (!confirmed) return;

    try {
      await this.api.remove(i.id);

      this.items.update(list =>
        list.filter(x => x.id !== i.id)
      );

      if (this.viewing()?.id === i.id) {
        this.viewing.set(null);
      }

      this.toast.success('Gallery item deleted');

    } catch (e) {
      this.toast.error(
        'Could not remove',
        apiErrorMessage(e)
      );
    }
  }
  // protected async remove(i: GalleryItem): Promise<void> {
  //   if (!confirm(`Remove "${i.title}" from the gallery?`)) return;
  //   try {
  //     await this.api.remove(i.id);
  //     this.items.update(list => list.filter(x => x.id !== i.id));
  //     if (this.viewing()?.id === i.id) this.viewing.set(null);
  //     this.toast.success('Removed');
  //   } catch (e) {
  //     this.toast.error('Could not remove', apiErrorMessage(e));
  //   }
  // }

  protected day(iso: string | null): string {
    return iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
  }

  protected size(n: number): string { return n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1) + ' MB'; }
}
