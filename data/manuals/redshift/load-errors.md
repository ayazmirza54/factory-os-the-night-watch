# Redshift: COPY rejected rows (stl_load_errors)

Team note, summarised from the public Amazon Redshift docs. Verify against the docs before changing a load.

Symptom: `ERROR: Load into table '<t>' failed. Check 'stl_load_errors' system table for details.`

See exactly which rows and why:
```sql
select starttime, filename, line_number, colname, type, raw_field_value, err_code, err_reason
from stl_load_errors order by starttime desc limit 20;
```

Fix the data, not the threshold:
1. Bad values in one column (e.g. `Invalid digit, Value 'N'`) mean the upstream file changed. Ask the data owner for a corrected file.
2. Only if the business agrees, adjust COPY for known, harmless differences: `IGNOREHEADER 1`, `DATEFORMAT 'auto'`,
   `TIMEFORMAT 'auto'`, `ACCEPTINVCHARS`, `NULL AS 'N'`.
3. Raising `MAXERROR` hides bad rows instead of fixing them: do not do it for financial data.
4. Reload into the staging table, check row counts against the source, then rerun the merge step.
