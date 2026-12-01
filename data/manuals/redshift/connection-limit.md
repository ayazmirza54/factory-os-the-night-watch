# Redshift: connection limit / connection timeouts

Team note, summarised from the public Amazon Redshift docs. Verify against the docs for your cluster type.

Symptom: `FATAL: connection limit "500" exceeded for non-bootstrap users`, or clients timing out on port 5439.

Check who holds connections:
```sql
select user_name, db_name, count(*) from stv_sessions group by 1, 2 order by 3 desc;
```

Fix, safest first:
1. Find the job or tool leaking sessions (often a client without connection pooling) and fix it at the source.
2. End idle sessions of a known-bad client: `select pg_terminate_backend(<pid>);` (pid from `stv_sessions`). Needs a superuser or the session owner.
3. Cap a noisy user so one tool cannot take the whole cluster: `alter user <name> connection limit <n>;`
4. Then rerun the failed job from its last committed checkpoint.

The per-cluster maximum depends on node type and is not raised by a setting. Long queues are a WLM question
(`stl_wlm_query`), not a connection-limit one.
