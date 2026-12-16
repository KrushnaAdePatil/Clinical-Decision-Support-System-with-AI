package com.pulmosight.cdss.api;

import com.pulmosight.cdss.model.AssessmentEntity;
import com.pulmosight.cdss.repo.AssessmentRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.time.Instant;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/** Clinician review — human-in-the-loop sign-off is a hard gate. */
@RestController
@RequestMapping("/api/reviews")
@CrossOrigin(origins = "${cors.allowed-origins:*}")
public class ReviewController {

    private final AssessmentRepository assessments;

    public ReviewController(AssessmentRepository assessments) {
        this.assessments = assessments;
    }

    public record ReviewRequest(
            @NotNull Integer assessmentId,
            @NotBlank String reviewer,
            @Pattern(regexp = "confirmed|adjusted|escalated") String verdict,
            String notes) {}

    @PostMapping
    public ResponseEntity<Map<String, Object>> submit(@Valid @RequestBody ReviewRequest req) {
        return assessments.findById(req.assessmentId())
                .map(a -> {
                    a.setReviewStatus("reviewed");
                    a.setReviewedBy(req.reviewer());
                    a.setReviewVerdict(req.verdict());
                    a.setReviewNotes(req.notes());
                    a.setReviewedAt(Instant.now());
                    AssessmentEntity saved = assessments.save(a);
                    return ResponseEntity.ok(Map.of("ok", true, "assessment", saved));
                })
                .orElse(ResponseEntity.status(404).body(Map.of("ok", false, "error", "NOT_FOUND")));
    }
}
