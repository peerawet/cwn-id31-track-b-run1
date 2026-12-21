# DATA-CARD · hw-31b-e0ucnl

- Source: katanaml-org/invoices-donut-data-v1 (Hugging Face, only the train/validation parquet files) · MIT
- seed: 130275924 (nonce `e0ucnl7yn7wj`)
- Train: **425** images (split `train`) · Validation: **50** images (split `validation`)
- Split `test` (26 images): not downloaded and not used in prepare, training, checkpoint selection or prompt tuning
- Images shared between train and val (sha256): 0
- `id` = `train_NNNN` / `val_NNNN` in dataset order · `sha256` = sha256 of the original image file
- Amounts converted to cents with the problem's rule (strip `$` and whitespace → `,` becomes the decimal point → ×100)

| Item | train | val |
|---|---|---|
| images | 425 | 50 |
| gross_c parsed | 411 | 48 |
| gross_c null | 14 | 2 |
| gross_c min (cents) | 171 | 2152 |
| gross_c median (cents) | 69490 | 58899 |
| gross_c max (cents) | 19452170 | 4691041 |
| gross_c ≥ 1,000,000 (R2) | 69 | 7 |
| D = |net+vat−gross| > 1 (R1) | 0 | 0 |
| `invoice_no` null | 9 | 2 |
| `invoice_date` null | 8 | 2 |
| `seller` null | 10 | 2 |
| `client` null | 9 | 2 |

All numbers are computed from the ground truth actually used
