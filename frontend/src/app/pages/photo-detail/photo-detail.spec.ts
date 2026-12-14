import { provideHttpClient } from '@angular/common/http'
import { TestBed } from '@angular/core/testing'
import { provideRouter, Router } from '@angular/router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GalleryService } from '../../services/gallery.service'
import { PhotoDetail } from './photo-detail'

describe('PhotoDetail', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PhotoDetail],
      providers: [provideRouter([]), provideHttpClient()],
    }).compileComponents()
  })

  it('renders back button and muted counter in mobile top bar and desktop image canvas', () => {
    const gallery = TestBed.inject(GalleryService)
    const router = TestBed.inject(Router)
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true)
    const photos = gallery.allPhotos()
    const firstPhoto = photos[0]

    const fixture = TestBed.createComponent(PhotoDetail)
    fixture.componentRef.setInput('id', firstPhoto.slug)
    fixture.detectChanges()

    const host: HTMLElement = fixture.nativeElement
    const backButtons = Array.from(
      host.querySelectorAll<HTMLButtonElement>('button[aria-label="Back to overview"]'),
    )
    expect(backButtons.length).toBe(2)
    expect(backButtons[0].textContent?.trim()).toBe('')
    expect(backButtons[0].querySelector('svg')).toBeTruthy()

    const mobileTopBar = backButtons[0].parentElement
    expect(mobileTopBar?.textContent?.trim()).toBe(`1 / ${photos.length}`)
    expect(mobileTopBar?.lastElementChild?.classList.contains('text-muted')).toBe(true)

    const desktopCanvasHeader = backButtons[1].parentElement
    expect(backButtons[1].classList.contains('rounded-full')).toBe(true)
    expect(backButtons[1].classList.contains('bg-surface')).toBe(true)
    expect(desktopCanvasHeader?.classList.contains('justify-between')).toBe(true)
    expect(desktopCanvasHeader?.classList.contains('items-center')).toBe(true)
    expect(desktopCanvasHeader?.lastElementChild?.textContent?.trim()).toBe(`1 / ${photos.length}`)

    const sidebarHeading = host.querySelector('h1')
    expect(
      sidebarHeading?.parentElement?.querySelector('button[aria-label="Back to overview"]'),
    ).toBeNull()

    backButtons[1].click()
    expect(navigateSpy).toHaveBeenCalledWith(['/'])
  })

  it('renders the dot indicator centered with prev/next buttons', () => {
    const gallery = TestBed.inject(GalleryService)
    const photos = gallery.allPhotos()
    const midIndex = Math.floor(photos.length / 2)
    const midPhoto = photos[midIndex]

    const fixture = TestBed.createComponent(PhotoDetail)
    fixture.componentRef.setInput('id', midPhoto.slug)
    fixture.detectChanges()

    const host: HTMLElement = fixture.nativeElement
    const prevBtn = host.querySelector('button[aria-label="Previous photograph"]')
    const nextBtn = host.querySelector('button[aria-label="Next photograph"]')
    expect(prevBtn?.classList.contains('hidden')).toBe(true)
    expect(nextBtn?.classList.contains('hidden')).toBe(true)

    const dotsViewport = host.querySelector<HTMLElement>('[data-testid="photo-dots"]')
    expect(dotsViewport).toBeTruthy()
    expect(dotsViewport?.classList.contains('d:hidden')).toBe(false)
    expect(dotsViewport?.parentElement).toBe(prevBtn?.parentElement)
    expect(dotsViewport?.parentElement).toBe(nextBtn?.parentElement)

    const visibleCount = Math.min(photos.length, 7)
    expect(dotsViewport?.style.width).toBe(`${visibleCount * 12}px`)

    const dots = Array.from(dotsViewport?.querySelectorAll<HTMLElement>('.dot') ?? [])
    expect(dots.length).toBe(photos.length)

    const activeDots = dots.filter((dot) => dot.getAttribute('data-state') === 'active')
    expect(activeDots.length).toBe(1)
    expect(activeDots[0]).toBe(dots[midIndex])
    expect(activeDots[0].classList.contains('bg-accent')).toBe(true)

    const visibleDots = dots.filter((dot) => dot.getAttribute('data-state') !== 'hidden')
    expect(visibleDots.length).toBe(visibleCount)
    expect(visibleDots[0].getAttribute('data-state')).toBe('edge')
    expect(visibleDots[visibleDots.length - 1].getAttribute('data-state')).toBe('edge')
  })

  it('cycles photos on horizontal mouse wheel scroll and ignores inertia or vertical scroll', () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
      const gallery = TestBed.inject(GalleryService)
      const router = TestBed.inject(Router)
      const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true)
      const photos = gallery.allPhotos()

      const fixture = TestBed.createComponent(PhotoDetail)
      fixture.componentRef.setInput('id', photos[1].slug)
      fixture.detectChanges()

      const mat = fixture.nativeElement.querySelector('.bg-viewer-mat') as HTMLElement

      // Vertical scroll is ignored.
      mat.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, deltaX: 5, cancelable: true }))
      expect(navigateSpy).not.toHaveBeenCalled()

      // Pinch-to-zoom (ctrlKey) is ignored.
      mat.dispatchEvent(new WheelEvent('wheel', { deltaX: 80, ctrlKey: true, cancelable: true }))
      expect(navigateSpy).not.toHaveBeenCalled()

      // Horizontal scroll right steps to next photo; momentum events within cooldown are ignored.
      mat.dispatchEvent(new WheelEvent('wheel', { deltaX: 60, cancelable: true }))
      expect(navigateSpy).toHaveBeenCalledTimes(1)
      expect(navigateSpy).toHaveBeenLastCalledWith(['/photo', photos[2].slug], {
        queryParamsHandling: 'preserve',
      })

      vi.advanceTimersByTime(100)
      mat.dispatchEvent(new WheelEvent('wheel', { deltaX: 80, cancelable: true }))
      expect(navigateSpy).toHaveBeenCalledTimes(1)

      // After cooldown, horizontal scroll left steps to previous photo.
      vi.advanceTimersByTime(400)
      mat.dispatchEvent(new WheelEvent('wheel', { deltaX: -60, cancelable: true }))
      expect(navigateSpy).toHaveBeenCalledTimes(2)
      expect(navigateSpy).toHaveBeenLastCalledWith(['/photo', photos[0].slug], {
        queryParamsHandling: 'preserve',
      })
    } finally {
      vi.useRealTimers()
    }
  })
})
