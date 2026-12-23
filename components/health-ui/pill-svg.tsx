"use client"

import React, { useId } from "react"
import {
  PILLBOX_COLOR_PALETTE,
  PILLBOX_SHAPES,
  normalizePillShapeId,
  type PillShapeId,
} from "@/lib/pillbox"
import { PRODUCT_DRAWING_GROUPS } from "@/lib/med-product-types"

export interface PillSvgProps {
  shape?: string | null
  primaryColor?: string | null
  secondaryColor?: string | null
  labelColor?: string | null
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
  labelColor,
  imprint,
  size = 32,
  className = "",
  showImprint = false,
}: PillSvgProps) {
  const uid = useId().replace(/:/g, "")
  const normShape: PillShapeId = normalizePillShapeId(shape)
  const c1 = (primaryColor || "#FFFFFF").trim() || "#FFFFFF"
  const c2 = secondaryColor && secondaryColor.trim() ? secondaryColor.trim() : null
  const capColor = c2 || "#94A3B8"
  const lblColor = labelColor && labelColor.trim() ? labelColor.trim() : "#F8FAFC"
  const stroke = isDarkHex(c1) ? "rgba(255,255,255,0.52)" : "rgba(15,23,42,0.52)"
  const capStroke = isDarkHex(capColor) ? "rgba(255,255,255,0.48)" : "rgba(15,23,42,0.52)"
  const scoreStroke = isDarkHex(c1) ? "rgba(255,255,255,0.42)" : "rgba(15,23,42,0.38)"
  const imprintFill = isDarkHex(c1) ? "rgba(255,255,255,0.82)" : "rgba(15,23,42,0.75)"
  const gradId = `pill-grad-${uid}`
  const clipId = `pill-clip-${uid}`
  const shineId = `pill-shine-${uid}`

  const fillRef = c2 ? `url(#${gradId})` : c1

  const isNonOralProductDrawing = new Set<PillShapeId>([
    "jar",
    "tube",
    "tin",
    "pump-bottle",
    "foam-can",
    "spray-bottle",
    "nasal-spray",
    "dropper-bottle",
    "liquid-bottle",
    "patch",
    "pen-injector",
    "syringe",
    "suppository",
    "powder-packet",
  ]).has(normShape)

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
      case "jar":
        return (
          <g>
            {/* Covered cream jar body + lid + optional label */}
            <rect x="8" y="19" width="32" height="21" rx="6" fill={c1} stroke={stroke} strokeWidth="1.8" />
            <rect x="7" y="11" width="34" height="9" rx="3.5" fill={capColor} stroke={capStroke} strokeWidth="1.8" />
            <line x1="12" y1="15.5" x2="36" y2="15.5" stroke="rgba(255,255,255,0.35)" strokeWidth="1.2" />
            <rect x="13" y="25" width="22" height="9" rx="2" fill={lblColor} stroke="rgba(15,23,42,0.28)" strokeWidth="1" />
          </g>
        )
      case "tube":
        return (
          <g>
            {/* Squeezable cream tube with crimped end & cap */}
            <path d="M12 7 H36 L30 33 H18 Z" fill={c1} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
            <rect x="11" y="6" width="26" height="4" rx="1.5" fill={capColor} stroke={capStroke} strokeWidth="1.4" />
            <rect x="18.5" y="33" width="11" height="8" rx="2" fill={capColor} stroke={capStroke} strokeWidth="1.8" />
            <rect x="16.5" y="16" width="15" height="10" rx="1.8" fill={lblColor} stroke="rgba(15,23,42,0.28)" strokeWidth="1" />
          </g>
        )
      case "tin":
        return (
          <g>
            {/* Ointment tin / flat wide jar */}
            <ellipse cx="24" cy="31" rx="17" ry="8" fill={c1} stroke={stroke} strokeWidth="1.8" />
            <rect x="7" y="21" width="34" height="10" fill={c1} stroke={stroke} strokeWidth="1.8" />
            <ellipse cx="24" cy="21" rx="17" ry="7.5" fill={capColor} stroke={capStroke} strokeWidth="1.8" />
            <ellipse cx="24" cy="21" rx="10" ry="4" fill={lblColor} stroke="rgba(15,23,42,0.3)" strokeWidth="1" />
          </g>
        )
      case "pump-bottle":
        return (
          <g>
            {/* Lotion / cream pump bottle */}
            <rect x="13" y="18" width="22" height="24" rx="5" fill={c1} stroke={stroke} strokeWidth="1.8" />
            <rect x="20" y="12" width="8" height="6" rx="1" fill={capColor} stroke={capStroke} strokeWidth="1.5" />
            <path d="M17 9 H31 L34 11 H26 V12 H22 V9 Z" fill={capColor} stroke={capStroke} strokeWidth="1.4" strokeLinejoin="round" />
            <rect x="17" y="24" width="14" height="11" rx="2" fill={lblColor} stroke="rgba(15,23,42,0.28)" strokeWidth="1" />
          </g>
        )
      case "foam-can":
        return (
          <g>
            {/* Pressurized foam canister */}
            <rect x="14" y="14" width="20" height="28" rx="4" fill={c1} stroke={stroke} strokeWidth="1.8" />
            <path d="M15 14 Q24 7 33 14 Z" fill={capColor} stroke={capStroke} strokeWidth="1.6" />
            <rect x="21" y="5" width="6" height="5" rx="1.5" fill={capColor} stroke={capStroke} strokeWidth="1.4" />
            <rect x="17" y="21" width="14" height="13" rx="2" fill={lblColor} stroke="rgba(15,23,42,0.28)" strokeWidth="1" />
          </g>
        )
      case "spray-bottle":
        return (
          <g>
            {/* Pump / trigger spray bottle */}
            <rect x="13" y="20" width="22" height="22" rx="5" fill={c1} stroke={stroke} strokeWidth="1.8" />
            <path d="M19 20 V13 H29 V20 Z" fill={capColor} stroke={capStroke} strokeWidth="1.5" />
            <path d="M17 13 V9 H31 L36 11.5 L31 14 H17 Z" fill={capColor} stroke={capStroke} strokeWidth="1.5" strokeLinejoin="round" />
            <rect x="17" y="26" width="14" height="10" rx="2" fill={lblColor} stroke="rgba(15,23,42,0.28)" strokeWidth="1" />
          </g>
        )
      case "nasal-spray":
        return (
          <g>
            {/* Tapered nasal spray bottle */}
            <path d="M15 22 L19 15 H29 L33 22 V39 A3 3 0 0 1 30 42 H18 A3 3 0 0 1 15 39 Z" fill={c1} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
            <rect x="16" y="15" width="16" height="3.5" rx="1.5" fill={capColor} stroke={capStroke} strokeWidth="1.4" />
            <path d="M21 15 L22.5 5 H25.5 L27 15 Z" fill={capColor} stroke={capStroke} strokeWidth="1.5" strokeLinejoin="round" />
            <rect x="18" y="26" width="12" height="10" rx="1.8" fill={lblColor} stroke="rgba(15,23,42,0.28)" strokeWidth="1" />
          </g>
        )
      case "dropper-bottle":
        return (
          <g>
            {/* Eye / ear dropper bottle */}
            <path d="M14 22 Q14 17 19 16 H29 Q34 17 34 22 V38 A4 4 0 0 1 30 42 H18 A4 4 0 0 1 14 38 Z" fill={c1} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
            <rect x="18.5" y="11" width="11" height="5.5" rx="1.5" fill={capColor} stroke={capStroke} strokeWidth="1.5" />
            <path d="M21.5 11 L24 4.5 L26.5 11 Z" fill={capColor} stroke={capStroke} strokeWidth="1.4" strokeLinejoin="round" />
            <rect x="17" y="25" width="14" height="11" rx="2" fill={lblColor} stroke="rgba(15,23,42,0.28)" strokeWidth="1" />
          </g>
        )
      case "liquid-bottle":
        return (
          <g>
            {/* Medicine bottle with cap & label */}
            <rect x="13" y="15" width="22" height="27" rx="4.5" fill={c1} stroke={stroke} strokeWidth="1.8" />
            <rect x="16" y="7" width="16" height="8" rx="2" fill={capColor} stroke={capStroke} strokeWidth="1.8" />
            <rect x="16" y="22" width="16" height="13" rx="2" fill={lblColor} stroke="rgba(15,23,42,0.28)" strokeWidth="1" />
            <line x1="19" y1="26.5" x2="29" y2="26.5" stroke="rgba(15,23,42,0.4)" strokeWidth="1.3" />
            <line x1="19" y1="30.5" x2="26" y2="30.5" stroke="rgba(15,23,42,0.3)" strokeWidth="1.3" />
          </g>
        )
      case "patch":
        return (
          <g>
            {/* Rounded adhesive patch with center med pad */}
            <rect x="6" y="13" width="36" height="22" rx="6" fill={c1} stroke={stroke} strokeWidth="1.8" />
            <rect x="14" y="17" width="20" height="14" rx="3" fill={lblColor} stroke={capColor} strokeWidth="1.6" />
          </g>
        )
      case "pen-injector":
        return (
          <g>
            {/* Diagonal injector pen */}
            <g transform="rotate(-38 24 24)">
              <rect x="6" y="19" width="32" height="10" rx="3" fill={c1} stroke={stroke} strokeWidth="1.7" />
              <rect x="6" y="18.5" width="11" height="11" rx="2.5" fill={capColor} stroke={capStroke} strokeWidth="1.7" />
              <rect x="21" y="21" width="9" height="6" rx="1" fill={lblColor} stroke="rgba(15,23,42,0.3)" strokeWidth="1" />
              <line x1="38" y1="24" x2="43" y2="24" stroke="#E2E8F0" strokeWidth="1.8" strokeLinecap="round" />
            </g>
          </g>
        )
      case "syringe":
        return (
          <g>
            <g transform="rotate(-38 24 24)">
              <rect x="12" y="19" width="21" height="10" rx="1.5" fill={c1} stroke={stroke} strokeWidth="1.7" />
              <line x1="6" y1="24" x2="12" y2="24" stroke={capColor} strokeWidth="2.6" />
              <line x1="6" y1="18.5" x2="6" y2="29.5" stroke={capColor} strokeWidth="2.6" strokeLinecap="round" />
              <rect x="19" y="21" width="11" height="6" fill={lblColor} opacity="0.7" />
              <line x1="33" y1="24" x2="44" y2="24" stroke="#E2E8F0" strokeWidth="1.7" strokeLinecap="round" />
              <line x1="16" y1="19" x2="16" y2="23" stroke="rgba(15,23,42,0.5)" strokeWidth="1.2" />
              <line x1="21" y1="19" x2="21" y2="23" stroke="rgba(15,23,42,0.5)" strokeWidth="1.2" />
              <line x1="26" y1="19" x2="26" y2="23" stroke="rgba(15,23,42,0.5)" strokeWidth="1.2" />
            </g>
          </g>
        )
      case "suppository":
        return (
          <path
            d="M24 7 C32 14 34 26 32 39 A2 2 0 0 1 30 41 H18 A2 2 0 0 1 16 39 C14 26 16 14 24 7 Z"
            fill={fillRef}
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        )
      case "powder-packet":
        return (
          <g>
            {/* Tear-top powder packet */}
            <rect x="11" y="9" width="26" height="31" rx="2.5" fill={c1} stroke={stroke} strokeWidth="1.8" />
            <line x1="11" y1="15" x2="37" y2="15" stroke={capColor} strokeWidth="2" strokeDasharray="3 2" />
            <rect x="15" y="21" width="18" height="12" rx="1.5" fill={lblColor} stroke="rgba(15,23,42,0.28)" strokeWidth="1" />
          </g>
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

      {/* Subtle 3D glossy sheen (oral pill shapes only so product labels stay crisp) */}
      {!isNonOralProductDrawing && (
        <rect x="0" y="0" width="48" height="48" fill={`url(#${shineId})`} clipPath={`url(#${clipId})`} />
      )}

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
  labelColor?: string | null
  imprint: string
  onChange: (next: {
    shape: PillShapeId
    primaryColor: string
    secondaryColor: string | null
    labelColor?: string | null
    imprint: string
  }) => void
  compact?: boolean
}

/**
 * Reusable pill & non-oral product appearance editor used in both MedicationModal
 * and the isolated "Another Person" pill form.
 */
export function PillDesignPicker({
  shape,
  primaryColor,
  secondaryColor,
  labelColor = null,
  imprint,
  onChange,
  compact = false,
}: PillDesignPickerProps) {
  const normShape = normalizePillShapeId(shape)
  const pColor = primaryColor || "#FFFFFF"
  const sColor = secondaryColor || null
  const lColor = labelColor || "#F8FAFC"

  const update = (
    partial: Partial<{
      shape: PillShapeId
      primaryColor: string
      secondaryColor: string | null
      labelColor: string | null
      imprint: string
    }>
  ) => {
    onChange({
      shape: partial.shape ?? normShape,
      primaryColor: partial.primaryColor ?? pColor,
      secondaryColor: partial.secondaryColor !== undefined ? partial.secondaryColor : sColor,
      labelColor: partial.labelColor !== undefined ? partial.labelColor : lColor,
      imprint: partial.imprint !== undefined ? partial.imprint : imprint,
    })
  }

  const allGroupedShapes = PRODUCT_DRAWING_GROUPS.flatMap((g) => g.shapes)
  const primaryLabel =
    PILLBOX_COLOR_PALETTE.find((c) => c.hex.toLowerCase() === pColor.toLowerCase())?.label || pColor
  const secondaryLabel = sColor
    ? PILLBOX_COLOR_PALETTE.find((c) => c.hex.toLowerCase() === sColor.toLowerCase())?.label || sColor
    : null
  const shapeLabel =
    allGroupedShapes.find((s) => s.id === normShape)?.label ||
    PILLBOX_SHAPES.find((s) => s.id === normShape)?.label ||
    normShape

  return (
    <div className="space-y-4">
      {/* Live Preview */}
      <div className="flex items-center gap-4 p-3 rounded-xl bg-black/30 border border-white/10">
        <div className="h-14 w-14 rounded-xl bg-slate-900/90 border border-white/10 flex items-center justify-center shrink-0">
          <PillSvg
            shape={normShape}
            primaryColor={pColor}
            secondaryColor={sColor}
            labelColor={lColor}
            imprint={imprint}
            size={46}
            showImprint
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-purple-300">Live Preview</div>
          <div className="text-sm font-semibold text-white truncate">
            {primaryLabel}
            {secondaryLabel ? ` / ${secondaryLabel}` : ""} {shapeLabel}
          </div>
          {imprint.trim() ? (
            <div className="text-xs text-slate-400 truncate">Imprint / notes: {imprint.trim()}</div>
          ) : (
            <div className="text-xs text-slate-500">Body, cap/lid, and optional label colors below</div>
          )}
        </div>
      </div>

      {/* Grouped Shape & Product Drawing Picker */}
      <div className="space-y-3">
        {PRODUCT_DRAWING_GROUPS.map((group) => (
          <div key={group.id}>
            <label className="text-[10px] font-black text-purple-400 uppercase mb-1.5 block tracking-widest">
              {group.label}
            </label>
            <div className={`grid gap-2 ${compact ? "grid-cols-4" : "grid-cols-3 sm:grid-cols-6"}`}>
              {group.shapes.map((s) => {
                const active = normShape === s.id
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-label={`Drawing: ${s.label}`}
                    onClick={() => update({ shape: s.id as PillShapeId })}
                    className={`p-2 rounded-xl border-2 transition-all flex flex-col items-center gap-1 cursor-pointer ${
                      active
                        ? "border-purple-500 bg-purple-500/20 text-white"
                        : "border-gray-700 bg-white/[0.02] text-gray-300 hover:border-gray-500"
                    }`}
                  >
                    <PillSvg
                      shape={s.id}
                      primaryColor={pColor}
                      secondaryColor={sColor}
                      labelColor={lColor}
                      size={28}
                    />
                    <span className="text-[10px] font-semibold text-center leading-tight">{s.label}</span>
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Body / Primary Color */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-[10px] font-black text-purple-400 uppercase tracking-widest">
            Body / Primary Color
          </label>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
            <span>Custom:</span>
            <input
              type="color"
              value={pColor.startsWith("#") && pColor.length === 7 ? pColor : "#FFFFFF"}
              onChange={(e) => update({ primaryColor: e.target.value })}
              className="h-6 w-8 rounded border border-gray-600 bg-transparent cursor-pointer"
              aria-label="Custom body color"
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

      {/* Lid / Cap / Secondary Color (optional two-tone) */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-[10px] font-black text-purple-400 uppercase tracking-widest">
            Lid / Cap / Secondary Color
          </label>
          <div className="flex items-center gap-2">
            {sColor && (
              <button
                type="button"
                onClick={() => update({ secondaryColor: null })}
                className="text-[11px] text-rose-300 hover:text-rose-200 underline cursor-pointer"
              >
                Clear
              </button>
            )}
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
              <span>Custom:</span>
              <input
                type="color"
                value={sColor && sColor.startsWith("#") && sColor.length === 7 ? sColor : "#2563EB"}
                onChange={(e) => update({ secondaryColor: e.target.value })}
                className="h-6 w-8 rounded border border-gray-600 bg-transparent cursor-pointer"
                aria-label="Custom lid or cap color"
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

      {/* Optional Label Color (for jars, tubes, bottles, cans, patches) */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-[10px] font-black text-purple-400 uppercase tracking-widest">
            Label Color (Optional for bottles/jars/tubes)
          </label>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
            <span>Pick:</span>
            <input
              type="color"
              value={lColor.startsWith("#") && lColor.length === 7 ? lColor : "#F8FAFC"}
              onChange={(e) => update({ labelColor: e.target.value })}
              className="h-6 w-8 rounded border border-gray-600 bg-transparent cursor-pointer"
              aria-label="Custom label color"
            />
          </label>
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
