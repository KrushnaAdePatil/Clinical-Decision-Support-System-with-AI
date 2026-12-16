package com.pulmosight.cdss.api;

import com.pulmosight.cdss.model.AssessmentEntity;
import com.pulmosight.cdss.model.CaseEntity;
import com.pulmosight.cdss.repo.AssessmentRepository;
import com.pulmosight.cdss.repo.CaseRepository;
import com.pulmosight.cdss.service.InferenceService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/** Assessments — runs the six-stage pipeline and persists the artifacts. */
@RestController
@RequestMapping("/api/assessments")
@CrossOrigin(origins = "${cors.allowed-origins:*}")
public class AssessmentController {

    private final InferenceService inference;
    private final CaseRepository cases;
    private final AssessmentRepository assessments;

    public AssessmentController(InferenceService inference, CaseRepository cases, AssessmentRepository assessments) {
        this.inference = inference;
        this.cases = cases;
        this.assessments = assessments;
    }

    public record AssessmentRequest(
            @Min(1) @Max(100) int age,
            @Pattern(regexp = "M|F") String sex,
            List<@NotBlank String> symptoms,
            String history,
            @NotBlank String imageKey) {}

    @PostMapping
    public ResponseEntity<Map<String, Object>> analyze(@Valid @RequestBody AssessmentRequest req) {
        var input = new InferenceService.Input(
                req.age(), req.sex(), req.symptoms() == null ? List.of() : req.symptoms(),
                req.history() == null ? "" : req.history(), req.imageKey());

        CaseEntity c = new CaseEntity();
        c.setCaseRef("CX-" + (1400 + cases.count() + 1));
        c.setPatientAge(input.age());
        c.setPatientSex(input.sex());
        c.setSymptoms(input.symptoms());
        c.setClinicalHistory(input.history());
        c.setImageKey(input.imageKey());
        c = cases.save(c);

        var result = inference.run(input);

        AssessmentEntity a = new AssessmentEntity();
        a.setCaseId(c.getId());
        a.setTopLabel(result.topLabel());
        a.setTopProbability((float) result.topFused());
        a.setVisionTopProbability((float) result.visionTop());
        a.setAttentionAlignment(((Number) result.fusion().getOrDefault("alignment", 0.0)).floatValue());
        a.setPredictions(Map.of("items", result.predictions()));
        a.setXai(result.xai());
        a.setFusion(result.fusion());
        a.setRetrieval(Map.of("items", result.retrieval()));
        a.setRecommendations(Map.of("items", result.recommendations()));
        a.setReport(result.report());
        a = assessments.save(a);

        return ResponseEntity.ok(Map.of(
                "ok", true,
                "caseRef", c.getCaseRef(),
                "assessmentId", a.getId(),
                "reviewStatus", a.getReviewStatus(),
                "result", Map.of(
                        "topLabel", result.topLabel(),
                        "topFused", result.topFused(),
                        "visionTop", result.visionTop(),
                        "report", result.report())));
    }

    @GetMapping
    public List<AssessmentEntity> recent() {
        return assessments.findTop40ByOrderByCreatedAtDesc();
    }
}
