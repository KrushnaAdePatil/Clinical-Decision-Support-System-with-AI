package com.pulmosight.cdss.model;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.List;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/** Intake case — one patient encounter submitted to the CDSS pipeline. */
@Entity
@Table(name = "cases")
public class CaseEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "case_ref", nullable = false)
    private String caseRef;

    @Column(name = "patient_age", nullable = false)
    private Integer patientAge;

    @Column(name = "patient_sex", nullable = false)
    private String patientSex;

    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(name = "symptoms", nullable = false, columnDefinition = "text[]")
    private List<String> symptoms;

    @Column(name = "clinical_history", nullable = false)
    private String clinicalHistory = "";

    @Column(name = "image_key", nullable = false)
    private String imageKey;

    @Column(name = "status", nullable = false)
    private String status = "analyzed";

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    public CaseEntity() {}

    public Integer getId() { return id; }
    public String getCaseRef() { return caseRef; }
    public void setCaseRef(String caseRef) { this.caseRef = caseRef; }
    public Integer getPatientAge() { return patientAge; }
    public void setPatientAge(Integer patientAge) { this.patientAge = patientAge; }
    public String getPatientSex() { return patientSex; }
    public void setPatientSex(String patientSex) { this.patientSex = patientSex; }
    public List<String> getSymptoms() { return symptoms; }
    public void setSymptoms(List<String> symptoms) { this.symptoms = symptoms; }
    public String getClinicalHistory() { return clinicalHistory; }
    public void setClinicalHistory(String clinicalHistory) { this.clinicalHistory = clinicalHistory; }
    public String getImageKey() { return imageKey; }
    public void setImageKey(String imageKey) { this.imageKey = imageKey; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
