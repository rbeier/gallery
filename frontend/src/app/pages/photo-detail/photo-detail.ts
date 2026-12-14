import { isPlatformBrowser, Location } from '@angular/common'
import { Component, computed, effect, inject, input, PLATFORM_ID } from '@angular/core'
import { Router, RouterLink } from '@angular/router'
import { Brand } from '../../components/brand/brand'
import type { AlbumId } from '../../models/album-id'
import type { PhotoView } from '../../models/photo-view'
import { AuthService } from '../../services/auth.service'
import { GalleryService } from '../../services/gallery.service'
import { SeoService } from '../../services/seo.service'
import { formatMonth } from '../../util/format-month'
import { photoIdFromSlug } from '../../util/slug'

const asString = (v?: string): string => v ?? ''

/** Minimum horizontal travel (px) to register a swipe as a photo change. */
const SWIPE_MIN_PX = 45

/** Minimum accumulated horizontal wheel delta (px) to step to another photo. */
const WHEEL_MIN_PX = 45

/** Cooldown (ms) after a wheel step to swallow trackpad/Magic Mouse inertia. */
const WHEEL_COOLDOWN_MS = 400

/** Pause (ms) between wheel events after which accumulated delta resets. */
const WHEEL_GAP_RESET_MS = 180

/** Line/page multipliers to normalize non-pixel WheelEvent deltas to pixels. */
const WHEEL_LINE_PX = 16
const WHEEL_PAGE_PX = 400

/** Maximum number of pagination dots shown in the mobile viewer at once. */
const MAX_DOTS = 7

/** Width (px) allocated to each dot slot in the mobile indicator track. */
const DOT_SLOT_PX = 12

type DotState = 'active' | 'normal' | 'edge' | 'hidden'

interface PhotoDot {
  index: number
  state: DotState
}

@Component({
  selector: 'app-photo-detail',
  imports: [Brand, RouterLink],
  host: {
    class: 'block',
    '(window:keydown)': 'onKey($event)',
  },
  templateUrl: './photo-detail.html',
  styleUrl: './photo-detail.css',
})
export class PhotoDetail {
  readonly id = input.required<string>()
  readonly from = input('all', { transform: (v?: string) => v ?? 'all' })
  readonly q = input('', { transform: asString })
  readonly tag = input('', { transform: asString })
  readonly place = input('', { transform: asString })
  readonly year = input('', { transform: asString })

  protected readonly auth = inject(AuthService)
  private readonly gallery = inject(GalleryService)
  private readonly router = inject(Router)
  private readonly seo = inject(SeoService)
  private readonly platformId = inject(PLATFORM_ID)
  private readonly location = inject(Location)

  /** The ordered list the photo was opened from — prev/next cycle this. */
  protected readonly list = computed<PhotoView[]>(() => {
    const from = this.from()
    if (from.startsWith('album:')) {
      return this.gallery.photosOf(from.slice(6) as AlbumId)
    }
    if (from === 'search') {
      return this.gallery.search({
        q: this.q(),
        tag: this.split(this.tag()),
        place: this.split(this.place()),
        year: this.split(this.year()),
      })
    }
    return this.gallery.allPhotos()
  })

  protected readonly index = computed(() => {
    const param = this.id()
    const parsedId = photoIdFromSlug(param)
    return this.list().findIndex(
      (p) => (parsedId !== null && p.id === parsedId) || p.slug === param,
    )
  })
  protected readonly dotSlotPx = DOT_SLOT_PX
  protected readonly photo = computed(() => this.list()[this.index()])
  protected readonly counter = computed(() => `${this.index() + 1} / ${this.list().length}`)

  /**
   * Keeps all dots mounted in a sliding track so window shifts animate
   * synchronously via GPU transform/opacity instead of DOM add/remove jumps.
   */
  protected readonly dotWindow = computed(() => {
    const total = this.list().length
    const current = this.index()
    if (total <= 1 || current < 0) return { start: 0, count: 0, dots: [] as PhotoDot[] }

    const count = Math.min(total, MAX_DOTS)
    const start = Math.max(0, Math.min(current - Math.floor(count / 2), total - count))
    const end = start + count
    const hasMoreLeft = start > 0
    const hasMoreRight = end < total

    const dots: PhotoDot[] = Array.from({ length: total }, (_, idx) => {
      if (idx === current) return { index: idx, state: 'active' }
      if (idx < start || idx >= end) return { index: idx, state: 'hidden' }
      const isEdge = (hasMoreLeft && idx === start) || (hasMoreRight && idx === end - 1)
      return { index: idx, state: isEdge ? 'edge' : 'normal' }
    })

    return { start, count, dots }
  })

  protected readonly backLabel = computed(() => {
    const from = this.from()
    if (from.startsWith('album:')) {
      const name = this.gallery.albumName(from.slice(6) as AlbumId)
      return name ? `Back to ${name}` : 'Back to album'
    }
    if (from === 'search') return 'Back to search'
    return 'Back to overview'
  })

  protected readonly metaRows = computed<
    { key: string; value: string; link?: (string | AlbumId)[] }[]
  >(() => {
    const p = this.photo()
    if (!p) return []
    return [
      { key: 'Lens', value: p.lens },
      { key: 'Location', value: p.location },
      { key: 'Date', value: p.date ? formatMonth(p.date) : '' },
      {
        key: 'Album',
        value: this.gallery.albumName(p.album),
        link: p.album ? ['/albums', p.album] : undefined,
      },
    ].filter((row) => row.value)
  })

  constructor() {
    effect(() => {
      const p = this.photo()
      if (p) {
        this.seo.set({
          title: `${p.title} — ${this.gallery.photographer}`,
          description: p.description,
          type: 'article',
          image: p.srcFull ?? p.src,
          imageAlt: p.title,
          canonicalPath: `/photo/${p.slug}`,
        })

        if (isPlatformBrowser(this.platformId) && this.id() !== p.slug) {
          const search = window.location.search || ''
          this.location.replaceState(`/photo/${p.slug}${search}`)
        }
      }
    })
  }

  protected step(direction: number): void {
    const list = this.list()
    if (!list.length) return
    const next = (this.index() + direction + list.length) % list.length
    this.router.navigate(['/photo', list[next].slug], { queryParamsHandling: 'preserve' })
  }

  protected close(): void {
    const from = this.from()
    if (from.startsWith('album:')) {
      this.router.navigate(['/albums', from.slice(6)])
    } else if (from === 'search') {
      this.router.navigate(['/search'], {
        queryParams: {
          q: this.q() || null,
          tag: this.tag() || null,
          place: this.place() || null,
          year: this.year() || null,
        },
      })
    } else {
      this.router.navigate(['/'])
    }
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.key === 'ArrowRight') this.step(1)
    else if (event.key === 'ArrowLeft') this.step(-1)
    else if (event.key === 'Escape') this.close()
  }

  private touchStartX = 0
  private touchStartY = 0
  private wheelAccum = 0
  private wheelLockedUntil = 0
  private lastWheelTime = 0

  protected onTouchStart(event: TouchEvent): void {
    const t = event.changedTouches[0]
    this.touchStartX = t.clientX
    this.touchStartY = t.clientY
  }

  /** Horizontal flick cycles photos; vertical motion is left for scrolling. */
  protected onTouchEnd(event: TouchEvent): void {
    const t = event.changedTouches[0]
    const dx = t.clientX - this.touchStartX
    const dy = t.clientY - this.touchStartY
    if (Math.abs(dx) > SWIPE_MIN_PX && Math.abs(dx) > Math.abs(dy) * 1.5) {
      this.step(dx < 0 ? 1 : -1) // swipe left → next, right → previous
    }
  }

  /** Horizontal mouse/trackpad scroll cycles photos while swallowing inertia bursts. */
  protected onWheel(event: WheelEvent): void {
    if (event.ctrlKey || event.metaKey) return

    const scale = event.deltaMode === 1 ? WHEEL_LINE_PX : event.deltaMode === 2 ? WHEEL_PAGE_PX : 1
    const dx = event.deltaX * scale
    const dy = event.deltaY * scale

    if (Math.abs(dx) < 1 || Math.abs(dx) <= Math.abs(dy) * 1.2) return

    event.preventDefault()

    const now = Date.now()
    if (now < this.wheelLockedUntil) {
      this.wheelAccum = 0
      this.lastWheelTime = now
      return
    }

    if (now - this.lastWheelTime > WHEEL_GAP_RESET_MS) {
      this.wheelAccum = 0
    }
    this.lastWheelTime = now
    this.wheelAccum += dx

    if (Math.abs(this.wheelAccum) >= WHEEL_MIN_PX) {
      this.step(this.wheelAccum > 0 ? 1 : -1)
      this.wheelAccum = 0
      this.wheelLockedUntil = now + WHEEL_COOLDOWN_MS
    }
  }

  private split(v: string): string[] {
    return v ? v.split(',').filter(Boolean) : []
  }
}
