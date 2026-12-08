"use client"

import { useState, useEffect, useCallback } from "react"

/**
 * Device-remembered UI state (sort, filter, collapse) read strictly in useEffect
 * so SSR and first client render never mismatch.
 */
export function useDevicePref<T>(storageKey: string, defaultValue: T): [T, (next: T | ((prev: T) => T)) => void] {
  const [val, setVal] = useState<T>(defaultValue)

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey)
      if (raw !== null) {
        setVal(JSON.parse(raw) as T)
      }
    } catch {
      // Ignore malformed stored value
    }
  }, [storageKey])

  const update = useCallback(
    (next: T | ((prev: T) => T)) => {
      setVal((prev) => {
        const resolved = typeof next === "function" ? (next as (p: T) => T)(prev) : next
        try {
          localStorage.setItem(storageKey, JSON.stringify(resolved))
        } catch {
          // Ignore storage quota errors
        }
        return resolved
      })
    },
    [storageKey]
  )

  return [val, update]
}
