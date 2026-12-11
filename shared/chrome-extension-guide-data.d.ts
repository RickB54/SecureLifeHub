export interface GuideSubBlock {
  heading: string
  ordered: boolean
  items: string[]
}

export interface GuideSection {
  id: string
  shortLabel: string
  title: string
  accent: "blue" | "amber" | "emerald" | "purple" | "rose" | "cyan"
  paragraphs?: string[]
  bullets?: string[]
  subBlocks?: GuideSubBlock[]
  warning?: string
  whatYoullSee?: string
}

export const GUIDE_VERSION: string
export const GUIDE_TITLE: string
export const GUIDE_INTRO: string
export const GUIDE_SECTIONS: GuideSection[]
