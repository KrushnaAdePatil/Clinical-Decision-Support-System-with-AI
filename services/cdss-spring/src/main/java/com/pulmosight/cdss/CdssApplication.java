package com.pulmosight.cdss;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * PulmoSight CDSS — main enterprise backend.
 *
 * Owns the system of record: intake cases, persisted assessments, clinician
 * reviews and the prior-case knowledge base. The Python FastAPI microservice
 * (chatbot) and the Next.js BFF consume this API; diagnostic inference parity
 * is enforced by the deterministic engine in {@code InferenceService}.
 */
@SpringBootApplication
public class CdssApplication {

    public static void main(String[] args) {
        SpringApplication.run(CdssApplication.class, args);
    }
}
