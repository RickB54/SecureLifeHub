"use client"

import React, { useEffect, useRef } from "react"

export type YTPlayerStatus = "unstarted" | "playing" | "paused" | "buffering" | "ended" | "cued"

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: Record<string, any>
      ) => {
        destroy?: () => void
        getCurrentTime?: () => number
        getDuration?: () => number
        pauseVideo?: () => void
        playVideo?: () => void
        seekTo?: (sec: number, allowSeekAhead?: boolean) => void
      }
      PlayerState?: {
        UNSTARTED: number
        ENDED: number
        PLAYING: number
        PAUSED: number
        BUFFERING: number
        CUED: number
      }
    }
    onYouTubeIframeAPIReady?: () => void
  }
}

let ytApiPromise: Promise<void> | null = null

function loadYouTubeIframeApi(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve()
  if (window.YT && typeof window.YT.Player === "function") return Promise.resolve()
  if (ytApiPromise) return ytApiPromise

  ytApiPromise = new Promise<void>((resolve) => {
    const prev = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      prev?.()
      resolve()
    }
    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const tag = document.createElement("script")
      tag.src = "https://www.youtube.com/iframe_api"
      tag.async = true
      document.head.appendChild(tag)
    }
  })
  return ytApiPromise
}

function mapYtState(code: number): YTPlayerStatus {
  switch (code) {
    case 0:
      return "ended"
    case 1:
      return "playing"
    case 2:
      return "paused"
    case 3:
      return "buffering"
    case 5:
      return "cued"
    default:
      return "unstarted"
  }
}

/**
 * YouTube IFrame Player API wrapper (youtube-nocookie.com, enablejsapi=1).
 * - Reports onStateChange, onError, and onProgress every 5s while playing plus on pause/hide/unmount.
 * - Destroys the old player and stops its timer on slide change or unmount so two players never run.
 */
export function YouTubeApiPlayer({
  videoId,
  title,
  autoplay = true,
  mute = false,
  nocookie = true,
  relatedOff = true,
  startSeconds = 0,
  onStateChange,
  onProgress,
  onEnded,
  onError,
}: {
  videoId: string
  title: string
  autoplay?: boolean
  mute?: boolean
  nocookie?: boolean
  relatedOff?: boolean
  startSeconds?: number
  onStateChange?: (state: YTPlayerStatus, durationSec: number) => void
  onProgress?: (currentSec: number, durationSec: number) => void
  onEnded?: () => void
  onError?: (code: number) => void
}) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const playerRef = useRef<any>(null)
  const intervalRef = useRef<number | null>(null)
  const callbacksRef = useRef({ onStateChange, onProgress, onEnded, onError })
  callbacksRef.current = { onStateChange, onProgress, onEnded, onError }

  useEffect(() => {
    let cancelled = false

    const clearProgressTimer = () => {
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current)
        intervalRef.current = null
      }
    }

    const reportNow = () => {
      try {
        const p = playerRef.current
        if (!p || typeof p.getCurrentTime !== "function") return
        const cur = Number(p.getCurrentTime() || 0)
        const dur = Number(p.getDuration?.() || 0)
        if (cur > 0) callbacksRef.current.onProgress?.(cur, dur)
      } catch {}
    }

    const onVisibilityOrHide = () => {
      if (document.visibilityState === "hidden") reportNow()
    }
    const onPageHide = () => reportNow()

    document.addEventListener("visibilitychange", onVisibilityOrHide)
    window.addEventListener("pagehide", onPageHide)

    void loadYouTubeIframeApi().then(() => {
      if (cancelled || !hostRef.current || !window.YT?.Player) return
      hostRef.current.innerHTML = ""
      const mountEl = document.createElement("div")
      mountEl.className = "w-full h-full"
      hostRef.current.appendChild(mountEl)

      const player = new window.YT.Player(mountEl, {
        host: nocookie ? "https://www.youtube-nocookie.com" : "https://www.youtube.com",
        videoId,
        width: "100%",
        height: "100%",
        playerVars: {
          enablejsapi: 1,
          autoplay: autoplay ? 1 : 0,
          mute: mute ? 1 : 0,
          rel: relatedOff ? 0 : 1,
          start: startSeconds > 0 ? Math.floor(startSeconds) : 0,
          playsinline: 1,
          modestbranding: 1,
          origin: typeof window !== "undefined" ? window.location.origin : undefined,
        },
        events: {
          onReady: (ev: any) => {
            if (cancelled) return
            try {
              const iframe = ev?.target?.getIframe?.() as HTMLIFrameElement | undefined
              if (iframe) {
                iframe.title = title
                iframe.setAttribute("referrerpolicy", "strict-origin-when-cross-origin")
                iframe.className = "w-full h-full border-0 rounded-xl"
              }
              const dur = Number(ev?.target?.getDuration?.() || 0)
              if (autoplay) ev?.target?.playVideo?.()
              callbacksRef.current.onStateChange?.("unstarted", dur)
            } catch {}
          },
          onStateChange: (ev: any) => {
            if (cancelled) return
            const status = mapYtState(Number(ev?.data))
            const dur = Number(ev?.target?.getDuration?.() || 0)
            callbacksRef.current.onStateChange?.(status, dur)

            clearProgressTimer()
            if (status === "playing") {
              // Save playback time every 5 seconds while playing (localStorage only)
              intervalRef.current = window.setInterval(reportNow, 5000)
            } else if (status === "paused") {
              reportNow()
            } else if (status === "ended") {
              callbacksRef.current.onEnded?.()
            }
          },
          onError: (ev: any) => {
            if (cancelled) return
            clearProgressTimer()
            callbacksRef.current.onError?.(Number(ev?.data || 0))
          },
        },
      })

      playerRef.current = player
    })

    return () => {
      cancelled = true
      reportNow()
      clearProgressTimer()
      document.removeEventListener("visibilitychange", onVisibilityOrHide)
      window.removeEventListener("pagehide", onPageHide)
      try {
        playerRef.current?.destroy?.()
      } catch {}
      playerRef.current = null
    }
  }, [videoId, title, autoplay, mute, nocookie, relatedOff, startSeconds])

  return <div ref={hostRef} className="w-full h-full rounded-xl overflow-hidden bg-black" />
}
