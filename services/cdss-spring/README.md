# PulmoSight CDSS — Java Spring Boot Main Backend

Enterprise-grade system of record for the clinical decision support platform.
Owns intake cases, persisted assessments, clinician reviews, the prior-case
knowledge base and live operational metrics.

## Stack

- Java 21 · Spring Boot 3.3 (Web, Data-JPA, Validation)
- PostgreSQL 16 (jsonb artifacts, text[] symptom vectors)
- Deterministic inference engine — parity with `src/lib/inference.ts`

## Run

```bash
cd services/cdss-spring
export DB_HOST=localhost DB_PORT=5432 DB_NAME=app_db DB_USER=postgres DB_PASSWORD=postgres
./mvnw spring-boot:run        # or: mvn spring-boot:run
```

Service binds to `:8080`. Point the Next.js BFF at it with
`SPRING_API_URL=http://localhost:8080`.

## API surface (parity with the Next.js BFF)

| Route | Method | Purpose |
|---|---|---|
| `/api/assessments` | POST | Run six-stage pipeline, persist case + assessment |
| `/api/assessments` | GET | Recent assessments (limit 40) |
| `/api/cases` | GET | Session case archive (limit 60) |
| `/api/knowledge` | GET | Validated prior-case knowledge base |
| `/api/reviews` | POST | Clinician sign-off (confirmed / adjusted / escalated) |
| `/api/metrics` | GET | Live counters + frozen validation benchmark |

## Notes

- `ddl-auto: update` is enabled for the sandbox; production should switch to
  Flyway-managed migrations.
- All inference is seeded by the intake payload — identical inputs reproduce
  identical outputs, satisfying the auditability requirement.
