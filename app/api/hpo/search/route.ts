import { NextRequest, NextResponse } from "next/server"

/**
 * Server proxy to NLM Clinical Tables HPO API for plain-language symptom lookup.
 * Returns normalized { items: Array<{ hpo_id: string; name: string }> }.
 */
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") || "").trim()
  if (q.length < 2) {
    return NextResponse.json({ items: [] })
  }

  try {
    const url = `https://clinicaltables.nlm.nih.gov/api/hpo/v3/search?terms=${encodeURIComponent(q)}&maxList=15&ef=id,name`
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      next: { revalidate: 86400 },
    })
    if (!res.ok) {
      return NextResponse.json({ items: [], error: `HPO API returned ${res.status}` }, { status: 200 })
    }

    // Clinical Tables v3 response shape: [totalCount, codes[], extraFieldsObj, displayStrings[][]]
    const data = await res.json()
    const codes: string[] = Array.isArray(data?.[1]) ? data[1] : []
    const displayRows: any[][] = Array.isArray(data?.[3]) ? data[3] : []

    const items = codes
      .map((code, idx) => {
        const row = displayRows[idx]
        const name = Array.isArray(row) ? String(row[1] || row[0] || code) : String(code)
        return {
          hpo_id: String(code),
          name: name.trim(),
        }
      })
      .filter((item) => item.name.length > 0)

    return NextResponse.json({ items })
  } catch (err: any) {
    return NextResponse.json({ items: [], error: err?.message || "HPO lookup failed" }, { status: 200 })
  }
}
