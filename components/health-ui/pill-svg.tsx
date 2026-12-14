"use client"

import React, { useId } from "react"
import {
  PILLBOX_COLOR_PALETTE,
  PILLBOX_SHAPES,
  normalizePillShapeId,
  type PillShapeId,
} from "@/lib/pillbox"

export interface PillSvgProps {
  shape?: string | null
  primaryColor?: string | null
  secondaryColor?: string | null
  imprint?: string | null
  size?: number
  className?: string
  showImprint?: boolean
}

function isDarkHex(hex: string): boolean {
  const clean = hex.replace("#", "").trim()
  if (clean.length !== 6) return false
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return luminance < 0.45
}

/**
 * Renders any medication pill in its exact shape, primary color, optional
 * two-tone secondary color, score line, and optional imprint text.
 */
export function PillSvg({
  shape,
  primaryColor,
  secondaryColor,
  imprint,
  size = 32,
  className = "",
  showImprint = false,
}: PillSvgProps) {
  const uid = useId().replace(/:/g, "")
  const normShape: PillShapeId = normalizePillShapeId(shape)
  const c1 = (primaryColor || "#FFFFFF").trim() || "#FFFFFF"
  const c2 = secondaryColor && secondaryColor.trim() ? secondaryColor.trim() : null
  const stroke = isDarkHex(c1) ? "rgba(255,255,255,0.45)" : "rgba(15,23,42,0.48)"
  const scoreStroke = isDarkHex(c1) ? "rgba(255,255,255,0.42)" : "rgba(15,23,42,0.38)"
  const imprintFill = isDarkHex(c1) ? "rgba(255,255,255,0.82)" : "rgba(15,23,42,0.75)"
  const gradId = `pill-grad-${uid}`
  const clipId = `pill-clip-${uid}`
  const shineId = `pill-shine-${uid}`

  const fillRef = c2 ? `url(#${gradId})` : c1

  const renderShapePath = () => {
    switch (normShape) {
      case "round":
        return <circle cx="24" cy="24" r="16" fill={fillRef} stroke={stroke} strokeWidth="1.8" />
      case "scored":
        return (
          <g>
            <circle cx="24" cy="24" r="16" fill={fillRef} stroke={stroke} strokeWidth="1.8" />
            <line
              x1="9.5"
              y1="24"
              x2="38.5"
              y2="24"
              stroke={scoreStroke}
              strokeWidth="2.1"
              strokeLinecap="round"
            />
          </g>
        )
      case "oval":
        return <ellipse cx="24" cy="24" rx="19" ry="12" fill={fillRef} stroke={stroke} strokeWidth="1.8" />
      case "oblong":
        return (
          <g>
            <rect
              x="4"
              y="13"
              width="40"
              height="22"
              rx="11"
              ry="11"
              fill={fillRef}
              stroke={stroke}
              strokeWidth="1.8"
            />
            <line
              x1="24"
              y1="14.5"
              x2="24"
              y2="33.5"
              stroke={scoreStroke}
              strokeWidth="1.3"
              strokeDasharray="2 2"
            />
          </g>
        )
      case "capsule":
        return (
          <g>
            <rect
              x="4"
              y="13"
              width="40"
              height="22"
              rx="11"
              ry="11"
              fill={fillRef}
              stroke={stroke}
              strokeWidth="1.8"
            />
            <line
              x1="24"
              y1="13"
              x2="24"
              y2="35"
              stroke={stroke}
              strokeWidth="1.6"
            />
          </g>
        )
      case "square":
        return (
          <rect
            x="9"
            y="9"
            width="30"
            height="30"
            rx="5"
            ry="5"
            fill={fillRef}
            stroke={stroke}
            strokeWidth="1.8"
          />
        )
      case "diamond":
        return (
          <polygon
            points="24,5 42,24 24,43 6,24"
            fill={fillRef}
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        )
      case "triangle":
        return (
          <polygon
            points="24,6 42,39 6,39"
            fill={fillRef}
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        )
      case "half-moon":
        return (
          <path
            d="M 8 30 A 16 16 0 0 1 40 30 L 8 30 Z"
            fill={fillRef}
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        )
      case "hexagon":
        return (
          <polygon
            points="14,8 34,8 43,24 34,40 14,40 5,24"
            fill={fillRef}
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        )
      case "star":
        return (
          <polygon
            points="24,5 29.5,17.5 43,19 32.5,28 35.5,41.5 24,34.5 12.5,41.5 15.5,28 5,19 18.5,17.5"
            fill={fillRef}
            stroke={stroke}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        )
      case "liquid":
      case "spray":
        return (
          <path
            d="M24 6 C24 6 37 21 37 30 A13 13 0 0 1 11 30 C11 21 24 6 24 6 Z"
            fill={fillRef}
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        )
      case "inhaler":
        return (
          <path
            d="M17 8 H31 V26 H38 V37 H17 Z"
            fill={fillRef}
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        )
      case "other":
      default:
        return (
          <rect
            x="7"
            y="10"
            width="34"
            height="28"
            rx="9"
            ry="9"
            fill={fillRef}
            stroke={stroke}
            strokeWidth="1.8"
          />
        )
    }
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      className={`shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)] ${className}`}
      aria-hidden="true"
    >
      <defs>
        {c2 && (
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="50%" stopColor={c1} />
            <stop offset="50%" stopColor={c2} />
          </linearGradient>
        )}
        <linearGradient id={shineId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.45" />
          <stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.14" />
        </linearGradient>
        <clipPath id={clipId}>{renderShapePath()}</clipPath>
      </defs>

      {renderShapePath()}

      {/* Subtle 3D glossy sheen */}
      <rect x="0" y="0" width="48" height="48" fill={`url(#${shineId})`} clipPath={`url(#${clipId})`} />

      {/* Optional Imprint label */}
      {showImprint && imprint && imprint.trim() && (
        <text
          x="24"
          y={normShape === "half-moon" ? "26" : normShape === "triangle" ? "31" : "26.5"}
          textAnchor="middle"
          fill={imprintFill}
          fontSize="8.5"
          fontWeight="800"
          fontFamily="ui-sans-serif, system-ui, sans-serif"
          style={{ pointerEvents: "none" }}
        >
          {imprint.trim().slice(0, 7)}
        </text>
      )}
    </svg>
  )
}

export interface PillDesignPickerProps {
  shape: string
  primaryColor: string
  secondaryColor: string | null
  imprint: string
  onChange: (next: {
    shape: PillShapeId
    primaryColor: string
    secondaryColor: string | null
    imprint: string
  }) => void
  compact?: boolean
}

/**
 * Reusable pill appearance editor used in both MedicationModal and the
 * isolated "Another Person" pill form.
 */
export function PillDesignPicker({
  shape,
  primaryColor,
  secondaryColor,
  imprint,
  onChange,
  compact = false,
}: PillDesignPickerProps) {
  const normShape = normalizePillShapeId(shape)
  const pColor = primaryColor || "#FFFFFF"
  const sColor = secondaryColor || null

  const update = (
    partial: Partial<{
      shape: PillShapeId
      primaryColor: string
      secondaryColor: string | null
      imprint: string
    }>
  ) => {
    onChange({
      shape: partial.shape ?? normShape,
      primaryColor: partial.primaryColor ?? pColor,
      secondaryColor: partial.secondaryColor !== undefined ? partial.secondaryColor : sColor,
      imprint: partial.imprint !== undefined ? partial.imprint : imprint,
    })
  }

  const primaryLabel =
    PILLBOX_COLOR_PALETTE.find((c) => c.hex.toLowerCase() === pColor.toLowerCase())?.label || pColor
  const secondaryLabel = sColor
    ? PILLBOX_COLOR_PALETTE.find((c) => c.hex.toLowerCase() === sColor.toLowerCase())?.label || sColor
    : null
  const shapeLabel = PILLBOX_SHAPES.find((s) => s.id === normShape)?.label || normShape

  return (
    <div className="space-y-4">
      {/* Live Preview */}
      <div className="flex items-center gap-4 p-3 rounded-xl bg-black/30 border border-white/10">
        <div className="h-14 w-14 rounded-xl bg-slate-900/90 border border-white/10 flex items-center justify-center shrink-0">
          <PillSvg
            shape={normShape}
            primaryColor={pColor}
            secondaryColor={sColor}
            imprint={imprint}
            size={46}
            showImprint
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-purple-300">Live Pill Preview</div>
          <div className="text-sm font-semibold text-white truncate">
            {primaryLabel}
            {secondaryLabel ? ` / ${secondaryLabel}` : ""} {shapeLabel}
          </div>
          {imprint.trim() ? (
            <div className="text-xs text-slate-400 truncate">Imprint / notes: {imprint.trim()}</div>
          ) : (
            <div className="text-xs text-slate-500">Optional imprint or visual notes below</div>
          )}
        </div>
      </div>

      {/* Shape grid */}
      <div>
        <label className="text-[10px] font-black text-purple-400 uppercase mb-2 block tracking-widest">
          Pill Shape
        </label>
        <div className={`grid gap-2 ${compact ? "grid-cols-5" : "grid-cols-2 sm:grid-cols-5"}`}>
          {PILLBOX_SHAPES.map((s) => {
            const active = normShape === s.id
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => update({ shape: s.id })}
                className={`p-2 rounded-xl border-2 transition-all flex flex-col items-center gap-1 cursor-pointer ${
                  active
                    ? "border-purple-500 bg-purple-500/20 text-white"
                    : "border-gray-700 bg-white/[0.02] text-gray-300 hover:border-gray-500"
                }`}
              >
                <PillSvg shape={s.id} primaryColor={pColor} secondaryColor={sColor} size={26} />
                <span className="text-[10px] font-semibold text-center leading-tight">{s.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Primary Color */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-[10px] font-black text-purple-400 uppercase tracking-widest">
            Primary Color
          </label>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
            <span>Custom:</span>
            <input
              type="color"
              value={pColor.startsWith("#") && pColor.length === 7 ? pColor : "#FFFFFF"}
              onChange={(e) => update({ primaryColor: e.target.value })}
              className="h-6 w-8 rounded border border-gray-600 bg-transparent cursor-pointer"
              aria-label="Custom primary pill color"
            />
          </label>
        </div>
        <div className="grid grid-cols-5 sm:grid-cols-7 gap-1.5">
          {PILLBOX_COLOR_PALETTE.map((c) => {
            const active = pColor.toLowerCase() === c.hex.toLowerCase()
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => update({ primaryColor: c.hex })}
                className={`p-1.5 rounded-lg border-2 transition-all flex flex-col items-center gap-1 cursor-pointer ${
                  active
                    ? "border-purple-500 bg-purple-500/15"
                    : "border-gray-700/80 hover:border-gray-500"
                }`}
              >
                <span
                  className="w-5 h-5 rounded-full border border-slate-500/70 shadow-inner"
                  style={{ backgroundColor: c.hex }}
                />
                <span className="text-[9px] font-semibold text-slate-300 truncate max-w-full">
                  {c.label}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Secondary Color (optional two-tone) */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-[10px] font-black text-purple-400 uppercase tracking-widest">
            Secondary Color (Optional Two-Tone)
          </label>
          <div className="flex items-center gap-2">
            {sColor && (
              <button
                type="button"
                onClick={() => update({ secondaryColor: null })}
                className="text-[11px] text-rose-300 hover:text-rose-200 underline cursor-pointer"
              >
                Clear second color
              </button>
            )}
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
              <span>Custom:</span>
              <input
                type="color"
                value={sColor && sColor.startsWith("#") && sColor.length === 7 ? sColor : "#2563EB"}
                onChange={(e) => update({ secondaryColor: e.target.value })}
                className="h-6 w-8 rounded border border-gray-600 bg-transparent cursor-pointer"
                aria-label="Custom secondary pill color"
              />
            </label>
          </div>
        </div>
        <div className="grid grid-cols-5 sm:grid-cols-7 gap-1.5">
          {PILLBOX_COLOR_PALETTE.map((c) => {
            const active = Boolean(sColor && sColor.toLowerCase() === c.hex.toLowerCase())
            return (
              <button
                key={`sec-${c.id}`}
                type="button"
                onClick={() => update({ secondaryColor: active ? null : c.hex })}
                className={`p-1.5 rounded-lg border-2 transition-all flex flex-col items-center gap-1 cursor-pointer ${
                  active
                    ? "border-purple-500 bg-purple-500/15"
                    : "border-gray-700/80 hover:border-gray-500"
                }`}
              >
                <span
                  className="w-5 h-5 rounded-full border border-slate-500/70 shadow-inner"
                  style={{ backgroundColor: c.hex }}
                />
                <span className="text-[9px] font-semibold text-slate-300 truncate max-w-full">
                  {c.label}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Imprint / visual notes */}
      <div>
        <label className="text-[10px] font-black text-purple-400 uppercase mb-1.5 block tracking-widest">
          Imprint / Visual Notes (Optional)
        </label>
        <input
          type="text"
          maxLength={80}
          value={imprint}
          onChange={(e) => update({ imprint: e.target.value })}
          placeholder="e.g., L484, M365, tiny blue film-coated..."
          className="w-full px-3.5 py-2.5 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm text-white"
        />
      </div>
    </div>
  )
}
