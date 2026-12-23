# Medication Product Types & Non-Pill Drawings — Notes

- **Zero SQL migrations:** All new medication product fields (`route`, `whereApplied`, `amountPerUse`, `countUnit`, `packageSize`, `expiryDate`, `discardAfterOpeningDate`, `labelDirectionsNote`, `pillLabelColor`) are stored inside the existing `item_metadata` JSONB column on `vault_items`.
- **Backwards compatibility:** Legacy `dosageForm` values (`Cream/Ointment`, `Drops`, `Spray`, `Liquid`, `Inhaler`, etc.) map automatically via `mapLegacyProductType()`, while existing `pillShape`, `pillColor`, `pillSecondaryColor`, and `calculatePillCountEstimate` count math remain unchanged.
- **Pill Box oral-only rule:** `autoFillFromSchedules()` uses `isOralProductMed()` so topical, eye, ear, nose, inhaled, patch, and injected products are never auto-placed and instead appear under `"Not placed: not an oral product"`.
