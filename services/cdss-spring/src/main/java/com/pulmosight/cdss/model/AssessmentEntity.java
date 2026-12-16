package com.pulmosight.cdss.model;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.Map;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/** Full pipeline output for a case, plus clinician review state. */
@Entity
@Table(name = "assessments")
public class AssessmentEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "case_id", nullable = false)
    private Integer caseId;

    @Column(name = "top_label", nullable = false)
    private String topLabel;

    @Column(name = "top_probability", nullable = false)
    private Float topProbability;

    @Column(name = "vision_top_probability", nullable = false)
    private Float visionTopProbability;

    @Column(name = "attention_alignment", nullable = false)
    private Float attentionAlignment;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "predictions", columnDefinition = "jsonb", nullable = false)
    private Map<String, Object> predictions;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "xai", columnDefinition = "jsonb", nullable = false)
    private Map<String, Object> xai;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "fusion", columnDefinition = "jsonb", nullable = false)
    private Map<String, Object> fusion;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "retrieval", columnDefinition = "jsonb", nullable = false)
    private Map<String, Object> retrieval;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "recommendations", columnDefinition = "jsonb", nullable = false)
    private Map<String, Object> recommendations;

    @Column(name = "report", nullable = false, columnDefinition = "text")
    private String report;

    @Column(name = "review_status", nullable = false)
    private String reviewStatus = "pending";

    @Column(name = "reviewed_by")
    private String reviewedBy;

    @Column(name = "review_verdict")
    private String reviewVerdict;

    @Column(name = "review_notes", columnDefinition = "text")
    private String reviewNotes;

    @Column(name = "reviewed_at")
    private Instant reviewedAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    public AssessmentEntity() {}

    public Integer getId() { return id; }
    public Integer getCaseId() { return caseId; }
    public void setCaseId(Integer caseId) { this.caseId = caseId; }
    public String getTopLabel() { return topLabel; }
    public void setTopLabel(String topLabel) { this.topLabel = topLabel; }
    public Float getTopProbability() { return topProbability; }
    public void setTopProbability(Float v) { this.topProbability = v; }
    public Float getVisionTopProbability() { return visionTopProbability; }
    public void setVisionTopProbability(Float v) { this.visionTopProbability = v; }
    public Float getAttentionAlignment() { return attentionAlignment; }
    public void setAttentionAlignment(Float v) { this.attentionAlignment = v; }
    public Map<String, Object> getPredictions() { return predictions; }
    public void setPredictions(Map<String, Object> predictions) { this.predictions = predictions; }
    public Map<String, Object> getXai() { return xai; }
    public void setXai(Map<String, Object> xai) { this.xai = xai; }
    public Map<String, Object> getFusion() { return fusion; }
    public void setFusion(Map<String, Object> fusion) { this.fusion = fusion; }
    public Map<String, Object> getRetrieval() { return retrieval; }
    public void setRetrieval(Map<String, Object> retrieval) { this.retrieval = retrieval; }
    public Map<String, Object> getRecommendations() { return recommendations; }
    public void setRecommendations(Map<String, Object> recommendations) { this.recommendations = recommendations; }
    public String getReport() { return report; }
    public void setReport(String report) { this.report = report; }
    public String getReviewStatus() { return reviewStatus; }
    public void setReviewStatus(String reviewStatus) { this.reviewStatus = reviewStatus; }
    public String getReviewedBy() { return reviewedBy; }
    public void setReviewedBy(String reviewedBy) { this.reviewedBy = reviewedBy; }
    public String getReviewVerdict() { return reviewVerdict; }
    public void setReviewVerdict(String reviewVerdict) { this.reviewVerdict = reviewVerdict; }
    public String getReviewNotes() { return reviewNotes; }
    public void setReviewNotes(String reviewNotes) { this.reviewNotes = reviewNotes; }
    public Instant getReviewedAt() { return reviewedAt; }
    public void setReviewedAt(Instant reviewedAt) { this.reviewedAt = reviewedAt; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
