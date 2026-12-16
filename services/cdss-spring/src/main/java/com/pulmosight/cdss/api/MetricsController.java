package com.pulmosight.cdss.api;

import com.pulmosight.cdss.repo.AssessmentRepository;
import com.pulmosight.cdss.repo.CaseRepository;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.web.bind.annotation.*;

/** Metrics — live operational counters plus the frozen validation benchmark. */
@RestController
@RequestMapping("/api/metrics")
@CrossOrigin(origins = "${cors.allowed-origins:*}")
public class MetricsController {

    private final AssessmentRepository assessments;
    private final CaseRepository cases;

    public MetricsController(AssessmentRepository assessments, CaseRepository cases) {
        this.assessments = assessments;
        this.cases = cases;
    }

    @GetMapping
    public Map<String, Object> metrics() {
        long total = assessments.count();
        long pending = assessments.countByReviewStatus("pending");

        Map<String, Object> live = new LinkedHashMap<>();
        live.put("assessmentsRun", total);
        live.put("casesLogged", cases.count());
        live.put("pendingReview", pending);
        live.put("reviewed", total - pending);

        Map<String, Object> benchmark = new LinkedHashMap<>();
        benchmark.put("macroAurocVision", 0.839);
        benchmark.put("macroAurocFused", 0.871);
        benchmark.put("accuracy", 0.927);
        benchmark.put("f1Macro", 0.457);
        benchmark.put("mcc", 0.431);
        benchmark.put("recall", 0.82);
        benchmark.put("mrr", 0.842);
        benchmark.put("validationN", 25596);

        return Map.of("ok", true, "live", live, "benchmark", benchmark);
    }
}
