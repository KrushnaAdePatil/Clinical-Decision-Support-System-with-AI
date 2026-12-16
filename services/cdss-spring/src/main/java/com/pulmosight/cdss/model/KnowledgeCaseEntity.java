package com.pulmosight.cdss.model;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/** Validated prior case — evidence base for cosine-similarity retrieval. */
@Entity
@Table(name = "knowledge_cases")
public class KnowledgeCaseEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "ref", nullable = false)
    private String ref;

    @Column(name = "diagnosis", nullable = false)
    private String diagnosis;

    @Column(name = "patient_age", nullable = false)
    private Integer patientAge;

    @Column(name = "patient_sex", nullable = false)
    private String patientSex;

    @Column(name = "modality", nullable = false)
    private String modality = "CXR PA";

    @Column(name = "findings", nullable = false, columnDefinition = "text")
    private String findings;

    @Column(name = "outcome", nullable = false, columnDefinition = "text")
    private String outcome;

    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(name = "symptoms", nullable = false, columnDefinition = "text[]")
    private List<String> symptoms;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "embedding", columnDefinition = "jsonb", nullable = false)
    private List<Double> embedding;

    // Match the shared Drizzle/PostgreSQL contract: this is the selected
    // study key (for example "v2"), not a JSON metadata object.
    @Column(name = "image_key", nullable = false)
    private String imageKey;

    @Column(name = "review_stage", nullable = false)
    private String reviewStage = "Validated";

    @Column(name = "added_at", nullable = false)
    private Instant addedAt = Instant.now();

    public KnowledgeCaseEntity() {}

    public Integer getId() { return id; }
    public String getRef() { return ref; }
    public String getDiagnosis() { return diagnosis; }
    public Integer getPatientAge() { return patientAge; }
    public String getPatientSex() { return patientSex; }
    public String getModality() { return modality; }
    public String getFindings() { return findings; }
    public String getOutcome() { return outcome; }
    public List<String> getSymptoms() { return symptoms; }
    public List<Double> getEmbedding() { return embedding; }
    public String getImageKey() { return imageKey; }
    public String getReviewStage() { return reviewStage; }
    public Instant getAddedAt() { return addedAt; }
}
