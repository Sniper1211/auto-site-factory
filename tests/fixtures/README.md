# Test fixtures

`keywords.csv` is **synthetic sample data** for local demo / integration tests.
It is not real search-volume data and must not be used for market decisions.

- `provider = sample-fixture` and `provider_record_id = sample-00x` label every row.
- The "mortgage calculator" row exists to exercise the `needs_review` risk flag.
- The "unit converter" row has no metrics on purpose to exercise `insufficient_data`.
- Real research must come from a licensed keyword data provider or a CSV the
  operator imported and attested; the record keeps `provider`, `metrics_as_of`
  and `provider_record_id` so provenance is never lost.
